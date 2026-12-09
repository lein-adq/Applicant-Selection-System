"""`jobs` table queue claimed with SELECT ... FOR UPDATE SKIP LOCKED (no broker needed)."""

import uuid
from collections.abc import Callable, Sequence
from datetime import timedelta
from typing import Any

from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker

from applicant_selection.db.models import Job
from applicant_selection.queue.base import QueuedJob

_CANDIDATE_SQL = text(
    """
    SELECT id, status, attempts, max_attempts
    FROM jobs
    WHERE type = ANY(:types)
      AND ((status = 'queued' AND run_after <= now())
           OR (status = 'running' AND locked_at < now() - :timeout))
    ORDER BY run_after, created_at
    FOR UPDATE SKIP LOCKED
    LIMIT 1
    """
)

_TAKE_SQL = text(
    """
    UPDATE jobs SET status = 'running', attempts = attempts + 1, locked_at = now()
    WHERE id = :id
    RETURNING id, type, payload, attempts
    """
)

_EXPIRE_SQL = text(
    """
    UPDATE jobs SET status = 'failed', locked_at = NULL,
                    last_error = 'visibility timeout exceeded'
    WHERE id = :id
    """
)


def exponential_backoff(attempts: int) -> timedelta:
    """30s, 60s, 120s, ... after the 1st, 2nd, 3rd failed attempt."""
    return timedelta(seconds=30 * 2 ** (attempts - 1))


class PostgresJobQueue:
    def __init__(
        self,
        session_factory: sessionmaker[Session],
        *,
        visibility_timeout: timedelta = timedelta(minutes=10),
        backoff: Callable[[int], timedelta] = exponential_backoff,
    ):
        self._sessions = session_factory
        self._visibility_timeout = visibility_timeout
        self._backoff = backoff

    def enqueue(
        self,
        session: Session,
        job_type: str,
        payload: dict[str, Any],
        *,
        delay: timedelta = timedelta(0),
    ) -> str:
        job = Job(id=uuid.uuid4(), type=job_type, payload=payload)
        if delay:
            job.run_after = text("clock_timestamp() + :delay").bindparams(delay=delay)
        session.add(job)
        session.flush()
        return str(job.id)

    def claim(self, job_types: Sequence[str]) -> QueuedJob | None:
        while True:
            with self._sessions.begin() as session:
                candidate = session.execute(
                    _CANDIDATE_SQL,
                    {"types": list(job_types), "timeout": self._visibility_timeout},
                ).one_or_none()
                if candidate is None:
                    return None
                # A crashed worker's job that already used every attempt is given up on.
                if candidate.status == "running" and candidate.attempts >= candidate.max_attempts:
                    session.execute(_EXPIRE_SQL, {"id": candidate.id})
                    continue
                row = session.execute(_TAKE_SQL, {"id": candidate.id}).one()
                return QueuedJob(
                    id=str(row.id), type=row.type, payload=row.payload, attempts=row.attempts
                )

    def complete(self, job_id: str) -> None:
        with self._sessions.begin() as session:
            session.execute(
                text("UPDATE jobs SET status = 'done', locked_at = NULL WHERE id = :id"),
                {"id": job_id},
            )

    def fail(self, job_id: str, error: str) -> None:
        with self._sessions.begin() as session:
            job = session.get_one(Job, uuid.UUID(job_id), with_for_update=True)
            job.last_error = error
            job.locked_at = None
            if job.attempts >= job.max_attempts:
                job.status = "failed"
            else:
                job.status = "queued"
                job.run_after = text("now() + :wait").bindparams(wait=self._backoff(job.attempts))
