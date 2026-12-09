"""Turn one applicant email into an applicant, stored documents and the next pipeline job.

Plain code only: nothing here recovers a missing name, position or document; it flags it.
"""

import hashlib
import unicodedata
import uuid
from dataclasses import dataclass
from enum import StrEnum

from sqlalchemy import select
from sqlalchemy.orm import Session

from applicant_selection.audit import record_audit
from applicant_selection.db.models import Applicant, Document, IngestedMessage, JobPosition
from applicant_selection.domain.enums import ApplicantFlag, ApplicantStatus, Component
from applicant_selection.domain.subject import parse_subject
from applicant_selection.ingestion.attachments import AttachmentCheck, check_attachments
from applicant_selection.ingestion.types import IncomingAttachment, IncomingEmail
from applicant_selection.queue.base import JobQueue
from applicant_selection.queue.job_types import JobType
from applicant_selection.storage.base import DocumentStorage

UNASSIGNED_PREFIX = "_unassigned"


class IngestOutcome(StrEnum):
    CREATED = "created"
    DOCUMENTS_ADDED = "documents_added"
    DUPLICATE = "duplicate"
    IGNORED = "ignored"


@dataclass(frozen=True)
class IngestResult:
    outcome: IngestOutcome
    applicant_id: uuid.UUID | None


def normalize_name(name: str) -> str:
    decomposed = unicodedata.normalize("NFKD", name)
    plain = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return " ".join(plain.casefold().split())


def ingest_email(
    session: Session, email: IncomingEmail, *, storage: DocumentStorage, queue: JobQueue
) -> IngestResult:
    """Runs in the caller's transaction; never commits."""
    already = session.scalar(
        select(IngestedMessage.id).where(IngestedMessage.gmail_message_id == email.message_id)
    )
    if already is not None:
        return IngestResult(IngestOutcome.DUPLICATE, None)

    parsed = parse_subject(email.subject)
    if parsed is None:
        _record_message(session, email, None, IngestOutcome.IGNORED)
        return IngestResult(IngestOutcome.IGNORED, None)

    position = None
    if parsed.position_code is not None:
        position = session.scalar(
            select(JobPosition).where(JobPosition.code == parsed.position_code)
        )
    check = check_attachments(email.attachments)

    if position is not None and parsed.name is not None:
        waiting = _single_waiting_namesake(session, position, parsed.name)
        if waiting is not None:
            return _add_follow_up_documents(
                session, email, waiting, position, check, storage, queue
            )

    applicant = Applicant(
        id=uuid.uuid4(),
        position_id=position.id if position else None,
        raw_position_code=None if position else (parsed.raw_position_code or parsed.position_code),
        name=parsed.name,
        gmail_message_id=email.message_id,
        status=_initial_status(position, check),
        flags=_initial_flags(parsed.name, position, check),
        ingestion_notes=check.notes(),
        received_at=email.received_at,
    )
    session.add(applicant)
    session.flush()

    prefix = position.code if position else UNASSIGNED_PREFIX
    _store_documents(session, storage, applicant, prefix, check.documents, email.message_id)

    if applicant.status == ApplicantStatus.EVALUATING:
        queue.enqueue(session, JobType.EVALUATE_APPLICANT, {"applicant_id": str(applicant.id)})
    elif applicant.status == ApplicantStatus.AWAITING_DOCUMENTS:
        queue.enqueue(session, JobType.REQUEST_DOCUMENTS, {"applicant_id": str(applicant.id)})

    _record_message(session, email, applicant.id, IngestOutcome.CREATED)
    record_audit(
        session,
        actor="system",
        action="applicant.received",
        entity="applicant",
        entity_id=str(applicant.id),
        after={"status": applicant.status, "flags": list(applicant.flags)},
    )
    return IngestResult(IngestOutcome.CREATED, applicant.id)


def _single_waiting_namesake(
    session: Session, position: JobPosition, name: str
) -> Applicant | None:
    """The applicant awaiting documents this email completes, only when exactly one matches."""
    wanted = normalize_name(name)
    waiting = session.scalars(
        select(Applicant).where(
            Applicant.position_id == position.id,
            Applicant.status == ApplicantStatus.AWAITING_DOCUMENTS,
        )
    ).all()
    matches = [a for a in waiting if a.name is not None and normalize_name(a.name) == wanted]
    if len(matches) != 1:
        return None
    # Re-check the status under the lock: if a concurrent follow-up completed this applicant
    # while we waited, Postgres re-evaluates the WHERE and returns nothing, so this email
    # does not enqueue a second evaluation.
    return session.execute(
        select(Applicant)
        .where(
            Applicant.id == matches[0].id,
            Applicant.status == ApplicantStatus.AWAITING_DOCUMENTS,
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    ).scalar_one_or_none()


def _add_follow_up_documents(
    session: Session,
    email: IncomingEmail,
    applicant: Applicant,
    position: JobPosition,
    check: AttachmentCheck,
    storage: DocumentStorage,
    queue: JobQueue,
) -> IngestResult:
    """Add only the documents still missing; a stored document is never replaced."""
    present = set(
        session.scalars(select(Document.type).where(Document.applicant_id == applicant.id))
    )
    new = {c: a for c, a in check.documents.items() if c.value not in present}
    ignored = [a.filename for c, a in check.documents.items() if c.value in present]
    _store_documents(session, storage, applicant, position.code, new, email.message_id)

    notes = {key: list(values) for key, values in (applicant.ingestion_notes or {}).items()}
    email_notes = check.notes()
    if ignored:
        email_notes["ignored_on_follow_up"] = ignored
    for key, values in email_notes.items():
        notes.setdefault(key, []).extend(values)
    applicant.ingestion_notes = notes

    complete = present | {c.value for c in new} >= {c.value for c in Component}
    if complete:
        applicant.flags = [f for f in applicant.flags if f != ApplicantFlag.MISSING_DOCUMENTS]
        applicant.status = ApplicantStatus.EVALUATING
        queue.enqueue(session, JobType.EVALUATE_APPLICANT, {"applicant_id": str(applicant.id)})
    session.flush()

    _record_message(session, email, applicant.id, IngestOutcome.DOCUMENTS_ADDED)
    record_audit(
        session,
        actor="system",
        action="applicant.documents_added",
        entity="applicant",
        entity_id=str(applicant.id),
        after={"added": sorted(c.value for c in new), "status": applicant.status},
    )
    return IngestResult(IngestOutcome.DOCUMENTS_ADDED, applicant.id)


def _initial_status(position: JobPosition | None, check: AttachmentCheck) -> ApplicantStatus:
    if position is None:
        return ApplicantStatus.RECEIVED  # no profile to evaluate against
    if check.missing:
        return ApplicantStatus.AWAITING_DOCUMENTS
    return ApplicantStatus.EVALUATING


def _initial_flags(
    name: str | None, position: JobPosition | None, check: AttachmentCheck
) -> list[str]:
    flags = []
    if name is None:
        flags.append(ApplicantFlag.MISSING_NAME)
    if position is None:
        flags.append(ApplicantFlag.UNKNOWN_POSITION)
    if check.missing:
        flags.append(ApplicantFlag.MISSING_DOCUMENTS)
    if check.non_pdf:
        flags.append(ApplicantFlag.NON_PDF_ATTACHMENT)
    return [str(f) for f in flags]


def _store_documents(
    session: Session,
    storage: DocumentStorage,
    applicant: Applicant,
    prefix: str,
    documents: dict[Component, IncomingAttachment],
    message_id: str,
) -> None:
    for component, attachment in documents.items():
        key = f"{prefix}/{applicant.id}/{component.value}.pdf"
        storage.put(key, attachment.data, "application/pdf")
        session.add(
            Document(
                applicant_id=applicant.id,
                type=component.value,
                storage_key=key,
                sha256=hashlib.sha256(attachment.data).hexdigest(),
                filename=attachment.filename,
                content_type="application/pdf",
                size_bytes=len(attachment.data),
                gmail_message_id=message_id,
            )
        )
    session.flush()


def _record_message(
    session: Session,
    email: IncomingEmail,
    applicant_id: uuid.UUID | None,
    outcome: IngestOutcome,
) -> None:
    session.add(
        IngestedMessage(
            gmail_message_id=email.message_id, applicant_id=applicant_id, outcome=outcome.value
        )
    )
    session.flush()
