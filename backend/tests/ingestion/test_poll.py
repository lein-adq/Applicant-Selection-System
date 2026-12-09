import pytest
from sqlalchemy import select

from applicant_selection.db.models import Applicant
from applicant_selection.ingestion.gmail import GmailNotAuthorizedError
from applicant_selection.ingestion.poll import ingest_once, poll_forever
from tests.factories import make_applicant
from tests.fakes import make_email
from tests.ingestion.conftest import FULL, PDF


class ListSource:
    def __init__(self, emails, broken=()):
        self.emails = {e.message_id: e for e in emails}
        self.broken = list(broken)
        self.fetched = []

    def list_message_ids(self):
        return [*self.emails, *self.broken]

    def fetch(self, message_id):
        self.fetched.append(message_id)
        if message_id in self.broken:
            raise RuntimeError("attachment download failed")
        return self.emails[message_id]


def subject(env):
    return f"DOCUMENTOS APLICANTE – Ana Torres – {env.position.code}"


def test_one_broken_email_does_not_stop_the_batch(db, env, session_factory):  # Review Focus 3
    good = make_email(subject(env), FULL, message_id="good")
    db.commit()
    source = ListSource([good], broken=["bad"])
    report = ingest_once(source, session_factory, storage=env.storage, queue=env.queue)
    assert (report.counts, report.failed) == ({"created": 1}, ["bad"])
    retry = ingest_once(source, session_factory, storage=env.storage, queue=env.queue)
    assert retry.failed == ["bad"]
    assert source.fetched.count("good") == 1


def test_known_messages_are_not_fetched_again(db, env, session_factory):
    email = make_email(subject(env), FULL, message_id="m1")
    db.commit()
    source = ListSource([email])
    ingest_once(source, session_factory, storage=env.storage, queue=env.queue)
    ingest_once(source, session_factory, storage=env.storage, queue=env.queue)
    assert source.fetched == ["m1"]


def test_database_errors_do_not_log_applicant_data(db, env, session_factory, caplog):
    email = make_email(
        f"DOCUMENTOS APLICANTE – Secret Person – {env.position.code}", FULL, message_id="dup"
    )
    # An applicant already holds this message id but it was never recorded as ingested,
    # so inserting the new applicant violates the unique constraint.
    make_applicant(db, env.position, name="Someone Else").gmail_message_id = "dup"
    db.commit()
    report = ingest_once(ListSource([email]), session_factory, storage=env.storage, queue=env.queue)
    assert report.failed == ["dup"]
    assert "Secret Person" not in caplog.text


def test_backlog_is_processed_oldest_first(db, env, session_factory):
    # Gmail lists newest first: the follow-up is listed before the original email.
    original = make_email(subject(env), {"cv.pdf": PDF}, message_id="original")
    follow_up = make_email(
        subject(env), {"tecnico.pdf": PDF, "psicotecnico.pdf": PDF}, message_id="follow-up"
    )
    db.commit()
    report = ingest_once(
        ListSource([follow_up, original]),
        session_factory,
        storage=env.storage,
        queue=env.queue,
    )
    assert report.counts == {"created": 1, "documents_added": 1}
    applicants = db.scalars(select(Applicant)).all()
    assert [(a.gmail_message_id, a.status) for a in applicants] == [("original", "evaluating")]


def test_poll_loop_survives_a_failed_pass():
    calls = []

    def run_pass():
        calls.append(len(calls))
        if len(calls) == 1:
            raise ConnectionError("network blip")

    poll_forever(run_pass, interval_seconds=60, sleep=lambda _: None, passes=2)
    assert calls == [0, 1]


def test_poll_loop_stops_when_gmail_is_not_authorized():
    def run_pass():
        raise GmailNotAuthorizedError("run gmail-auth")

    with pytest.raises(GmailNotAuthorizedError):
        poll_forever(run_pass, interval_seconds=60, sleep=lambda _: None, passes=3)
