"""One polling pass: each new email is ingested in its own transaction, failures isolated."""

import logging
import time
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from applicant_selection.db.models import IngestedMessage
from applicant_selection.ingestion.ingest import ingest_email
from applicant_selection.ingestion.types import EmailSource
from applicant_selection.queue.base import JobQueue
from applicant_selection.storage.base import DocumentStorage

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class IngestReport:
    counts: dict[str, int] = field(default_factory=dict)
    failed: list[str] = field(default_factory=list)


def ingest_once(
    source: EmailSource,
    session_factory: sessionmaker[Session],
    *,
    storage: DocumentStorage,
    queue: JobQueue,
) -> IngestReport:
    ids = source.list_message_ids()
    with session_factory() as session:
        known = set(
            session.scalars(
                select(IngestedMessage.gmail_message_id).where(
                    IngestedMessage.gmail_message_id.in_(ids)
                )
            )
        )

    counts: Counter[str] = Counter()
    failed: list[str] = []
    # Sources list newest first. Oldest first matters: an original email must exist before
    # the follow-up that completes it, or the follow-up becomes a duplicate applicant.
    for message_id in reversed(ids):
        if message_id in known:
            continue
        try:
            email = source.fetch(message_id)
            with session_factory.begin() as session:
                result = ingest_email(session, email, storage=storage, queue=queue)
            counts[result.outcome.value] += 1
        except Exception:
            # Log the id only: subjects and attachments carry applicant data.
            log.exception("ingestion failed for message %s; it will be retried", message_id)
            failed.append(message_id)
    return IngestReport(counts=dict(counts), failed=failed)


def poll_forever(
    run_pass: Callable[[], object],
    *,
    interval_seconds: float,
    sleep: Callable[[float], None] = time.sleep,
    passes: int | None = None,
) -> None:
    """Run passes forever (or `passes` times). A failed pass is logged and retried next
    interval; only a missing Gmail authorization stops the loop, since waiting cannot fix it."""
    from applicant_selection.ingestion.gmail import GmailNotAuthorizedError

    done = 0
    while passes is None or done < passes:
        try:
            run_pass()
        except GmailNotAuthorizedError:
            raise
        except Exception as e:  # noqa: BLE001 - any failed pass must not end the poller
            # The class name only: messages from Gmail or the DB can carry applicant data.
            log.error("poll pass failed (%s); retrying in %ss", type(e).__name__, interval_seconds)
        done += 1
        if passes is None or done < passes:
            sleep(interval_seconds)
