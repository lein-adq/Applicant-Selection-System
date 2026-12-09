import threading
import time

from sqlalchemy import func, select

from applicant_selection.db.models import Applicant
from applicant_selection.domain.enums import ApplicantStatus
from applicant_selection.ingestion.ingest import ingest_email
from tests.factories import make_applicant
from tests.fakes import make_email
from tests.ingestion.conftest import FULL, PDF, ingest, jobs


def subject(env, name="Ana Torres"):
    return f"DOCUMENTOS APLICANTE – {name} – {env.position.code}"


def test_follow_up_completes_the_applicant(db, env):  # Review Focus 1
    first = ingest(db, env, make_email(subject(env), {"cv.pdf": PDF}))
    second = ingest(
        db,
        env,
        make_email(subject(env, "ana  TORRES"), {"tecnico.pdf": PDF, "psicotecnico.pdf": PDF}),
    )
    a = db.get(Applicant, first.applicant_id)
    assert (second.outcome, second.applicant_id) == ("documents_added", a.id)
    assert (a.status, a.flags) == ("evaluating", [])
    assert sorted(t for t, _ in jobs(db)) == ["evaluate_applicant", "request_documents"]
    assert db.scalar(select(func.count()).select_from(Applicant)) == 1


def test_partial_follow_up_keeps_waiting(db, env):
    first = ingest(db, env, make_email(subject(env), {"cv.pdf": PDF}))
    ingest(db, env, make_email(subject(env), {"tecnico.pdf": PDF}))
    a = db.get(Applicant, first.applicant_id)
    assert (a.status, len(jobs(db))) == ("awaiting_documents", 1)


def test_follow_up_never_replaces_a_document(db, env):
    first = ingest(db, env, make_email(subject(env), {"cv.pdf": PDF}))
    ingest(db, env, make_email(subject(env), {"cv_nuevo.pdf": b"%PDF-new", "tecnico.pdf": PDF}))
    a = db.get(Applicant, first.applicant_id)
    assert env.storage.get(f"{env.position.code}/{a.id}/cv.pdf") == PDF
    assert a.ingestion_notes["ignored_on_follow_up"] == ["cv_nuevo.pdf"]


def test_two_waiting_namesakes_create_a_new_applicant(db, env):
    for _ in range(2):
        make_applicant(
            db, env.position, name="Ana Torres", status=ApplicantStatus.AWAITING_DOCUMENTS
        )
    assert ingest(db, env, make_email(subject(env), {"tecnico.pdf": PDF})).outcome == "created"


def test_evaluated_applicant_is_not_matched(db, env):
    ingest(db, env, make_email(subject(env), FULL))
    assert ingest(db, env, make_email(subject(env), FULL)).outcome == "created"


def test_concurrent_follow_ups_enqueue_one_evaluation(db, env, session_factory):
    ingest(db, env, make_email(subject(env), {"cv.pdf": PDF}))
    db.commit()
    rest = {"tecnico.pdf": PDF, "psicotecnico.pdf": PDF}
    first_session = session_factory()
    ingest_email(
        first_session, make_email(subject(env), rest), storage=env.storage, queue=env.queue
    )

    def second_follow_up():
        with session_factory.begin() as s:
            ingest_email(s, make_email(subject(env), rest), storage=env.storage, queue=env.queue)

    worker = threading.Thread(target=second_follow_up)
    worker.start()
    time.sleep(0.3)  # let the second follow-up block on the applicant row lock
    first_session.commit()
    first_session.close()
    worker.join()
    assert [t for t, _ in jobs(db)].count("evaluate_applicant") == 1


def test_reply_with_missing_documents_completes_the_applicant(db, env):
    first = ingest(db, env, make_email(subject(env), {"cv.pdf": PDF}))
    reply = make_email(f"RE: {subject(env)}", {"tecnico.pdf": PDF, "psicotecnico.pdf": PDF})
    assert ingest(db, env, reply).outcome == "documents_added"
    assert db.get(Applicant, first.applicant_id).status == "evaluating"
