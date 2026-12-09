"""Queue contract. Postgres implements it today; Redis or SQS can replace it later."""

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import timedelta
from typing import Any, Protocol

from sqlalchemy.orm import Session


@dataclass(frozen=True)
class QueuedJob:
    id: str
    type: str
    payload: dict[str, Any]
    attempts: int


class JobQueue(Protocol):
    """At-least-once delivery: handlers must be idempotent.

    `enqueue` joins the caller's transaction, so a job exists only if the business change
    commits. A Redis or SQS adapter keeps that guarantee by writing an outbox row here.
    `claim`, `complete` and `fail` manage their own transactions. `complete` and `fail`
    act only while the given claim still owns the job, and return False otherwise.
    """

    def enqueue(
        self,
        session: Session,
        job_type: str,
        payload: dict[str, Any],
        *,
        delay: timedelta = timedelta(0),
    ) -> str: ...

    def claim(self, job_types: Sequence[str]) -> QueuedJob | None: ...

    def complete(self, job: QueuedJob) -> bool: ...

    def fail(self, job: QueuedJob, error: str) -> bool: ...
