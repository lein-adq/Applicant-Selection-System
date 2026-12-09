from sqlalchemy import func, select

from applicant_selection.db.models import Applicant, Document, IngestedMessage
from tests.fakes import make_email
from tests.ingestion.conftest import FULL, PDF, ingest, jobs


def subject(env, name="Ana Torres"):
    return f"DOCUMENTOS APLICANTE – {name} – {env.position.code}"


def test_complete_email_is_evaluated(db, env):
    r = ingest(db, env, make_email(subject(env), FULL))
    a = db.get(Applicant, r.applicant_id)
    assert (r.outcome, a.status, a.flags, a.name) == ("created", "evaluating", [], "Ana Torres")
    assert jobs(db) == [("evaluate_applicant", str(a.id))]
    assert env.storage.get(f"{env.position.code}/{a.id}/cv.pdf") == PDF
    assert {d.type for d in db.scalars(select(Document))} == {"cv", "technical", "psychometric"}


def test_missing_documents_waits_and_requests(db, env):
    r = ingest(db, env, make_email(subject(env), {"cv.pdf": PDF}))
    a = db.get(Applicant, r.applicant_id)
    assert (a.status, a.flags) == ("awaiting_documents", ["missing_documents"])
    assert jobs(db) == [("request_documents", str(a.id))]


def test_unknown_position_is_stored_but_not_processed(db, env):
    r = ingest(db, env, make_email("DOCUMENTOS APLICANTE – Ana Torres – OPS-2026-999", FULL))
    a = db.get(Applicant, r.applicant_id)
    assert (a.status, a.flags, a.position_id, a.raw_position_code) == (
        "received",
        ["unknown_position"],
        None,
        "OPS-2026-999",
    )
    assert jobs(db) == []
    assert env.storage.get(f"_unassigned/{a.id}/cv.pdf") == PDF


def test_missing_name_is_flagged_and_still_evaluated(db, env):
    r = ingest(db, env, make_email(f"DOCUMENTOS APLICANTE – {env.position.code}", FULL))
    a = db.get(Applicant, r.applicant_id)
    assert (a.name, a.status, a.flags) == (None, "evaluating", ["missing_name"])


def test_non_pdf_is_flagged_and_not_stored(db, env):  # Review Focus 5
    files = {"cv.docx": b"PK\x03\x04", "tecnico.pdf": PDF, "psicotecnico.pdf": PDF}
    r = ingest(db, env, make_email(subject(env), files))
    a = db.get(Applicant, r.applicant_id)
    assert (a.status, sorted(a.flags)) == (
        "awaiting_documents",
        ["missing_documents", "non_pdf_attachment"],
    )
    assert a.ingestion_notes == {"non_pdf": ["cv.docx"]}


def test_same_message_twice_is_a_no_op(db, env):  # Review Focus 2
    email = make_email(subject(env), FULL)
    ingest(db, env, email)
    second = ingest(db, env, email)
    assert (second.outcome, second.applicant_id) == ("duplicate", None)
    assert db.scalar(select(func.count()).select_from(Applicant)) == 1
    assert len(jobs(db)) == 1


def test_unrelated_subject_is_recorded_and_ignored(db, env):
    r = ingest(db, env, make_email("Re: hola", FULL))
    assert (r.outcome, r.applicant_id) == ("ignored", None)
    assert db.scalar(select(func.count()).select_from(Applicant)) == 0
    assert db.scalar(select(func.count()).select_from(IngestedMessage)) == 1  # never fetched again
