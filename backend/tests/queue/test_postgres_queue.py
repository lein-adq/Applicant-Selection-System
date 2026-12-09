from datetime import timedelta
from uuid import UUID

import pytest
from sqlalchemy import text

from applicant_selection.db.models import Job
from applicant_selection.queue.postgres import PostgresJobQueue


@pytest.fixture
def queue(session_factory):
    return PostgresJobQueue(session_factory)


def _job(db, jid: str) -> Job:
    job = db.get(Job, UUID(jid))
    db.refresh(job)
    return job


def test_enqueue_is_part_of_the_callers_transaction(db, queue):
    queue.enqueue(db, "score", {"applicant_id": "a"})
    db.rollback()
    assert queue.claim(["score"]) is None


def test_claim_returns_oldest_matching_type_once(db, queue):
    first = queue.enqueue(db, "score", {"n": 1})
    queue.enqueue(db, "score", {"n": 2})
    queue.enqueue(db, "draft", {"n": 3})
    db.commit()
    job = queue.claim(["score"])
    assert (job.id, job.payload, job.attempts) == (first, {"n": 1}, 1)
    assert queue.claim(["score"]).payload == {"n": 2}
    assert queue.claim(["score"]) is None


def test_claim_skips_locked_rows(db, queue, session_factory):
    first = queue.enqueue(db, "score", {"n": 1})
    second = queue.enqueue(db, "score", {"n": 2})
    db.commit()
    with session_factory() as holder:
        holder.execute(text("select 1 from jobs where id = :i for update"), {"i": first})
        assert queue.claim(["score"]).id == second


def test_fail_requeues_with_backoff_then_fails(db, queue):
    jid = queue.enqueue(db, "score", {})
    db.commit()
    for attempt in range(3):
        db.execute(text("update jobs set run_after = now() where id = :i"), {"i": jid})
        db.commit()
        job = queue.claim(["score"])
        assert job.attempts == attempt + 1
        queue.fail(job, "boom")
    row = _job(db, jid)
    assert (row.status, row.last_error) == ("failed", "boom")


def test_failed_job_waits_for_backoff(db, queue):
    queue.enqueue(db, "score", {})
    db.commit()
    queue.fail(queue.claim(["score"]), "boom")
    assert queue.claim(["score"]) is None


def test_crashed_worker_job_is_reclaimed(db, queue):
    jid = queue.enqueue(db, "score", {})
    db.commit()
    queue.claim(["score"])
    db.execute(
        text("update jobs set locked_at = now() - interval '11 minutes' where id = :i"),
        {"i": jid},
    )
    db.commit()
    assert queue.claim(["score"]).attempts == 2


def test_complete_marks_done(db, queue):
    jid = queue.enqueue(db, "score", {})
    db.commit()
    assert queue.complete(queue.claim(["score"])) is True
    assert _job(db, jid).status == "done"


def test_crashed_job_out_of_attempts_is_failed_not_returned(db, queue):
    jid = queue.enqueue(db, "score", {})
    db.commit()
    queue.claim(["score"])
    db.execute(
        text(
            "update jobs set attempts = max_attempts, "
            "locked_at = now() - interval '11 minutes' where id = :i"
        ),
        {"i": jid},
    )
    db.commit()
    assert queue.claim(["score"]) is None
    row = _job(db, jid)
    assert (row.status, row.last_error) == ("failed", "visibility timeout exceeded")


def test_delayed_job_is_not_claimable_yet(db, queue):
    queue.enqueue(db, "score", {}, delay=timedelta(minutes=5))
    db.commit()
    assert queue.claim(["score"]) is None


def _expire_lock(db, jid):
    db.execute(
        text("update jobs set locked_at = now() - interval '11 minutes' where id = :i"),
        {"i": jid},
    )
    db.commit()


def test_stale_worker_cannot_fail_a_reclaimed_job(db, queue):
    jid = queue.enqueue(db, "score", {})
    db.commit()
    stale = queue.claim(["score"])
    _expire_lock(db, jid)
    current = queue.claim(["score"])
    assert queue.fail(stale, "A timed out late") is False
    row = _job(db, jid)
    assert (row.status, row.attempts, row.last_error) == ("running", 2, None)
    assert queue.complete(current) is True
    assert _job(db, jid).status == "done"


def test_fail_after_complete_does_not_requeue(db, queue):
    jid = queue.enqueue(db, "score", {})
    db.commit()
    job = queue.claim(["score"])
    queue.complete(job)
    assert queue.fail(job, "raised after ack") is False
    row = _job(db, jid)
    assert (row.status, row.last_error) == ("done", None)
