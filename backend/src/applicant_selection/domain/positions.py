"""Job positions: system-generated codes, creation and HR-editable settings."""

import re
from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.orm import Session

from applicant_selection.audit import record_audit
from applicant_selection.db.models import JobPosition
from applicant_selection.domain.scoring import DEFAULT_THRESHOLD, DEFAULT_WEIGHTS, Weights

AREA_RE = re.compile(r"[A-Z]{2,5}")

_NEXT_SEQ_SQL = text(
    """
    INSERT INTO position_code_counters (area, year, last_seq) VALUES (:area, :year, 1)
    ON CONFLICT (area, year)
    DO UPDATE SET last_seq = position_code_counters.last_seq + 1
    RETURNING last_seq
    """
)


def next_position_code(session: Session, area: str, year: int) -> str:
    """Atomic per (area, year) counter: concurrent callers never share or reuse a number."""
    seq = session.execute(_NEXT_SEQ_SQL, {"area": area, "year": year}).scalar_one()
    return f"{area}-{year}-{seq:03d}"


def create_position(
    session: Session,
    *,
    area: str,
    title: str,
    description: str,
    headcount: int,
    creator_id: UUID,
    now: datetime | None = None,
) -> JobPosition:
    area = area.strip().upper()
    if not AREA_RE.fullmatch(area):
        raise ValueError("area must be 2 to 5 letters")
    if not title.strip():
        raise ValueError("title is required")
    if headcount < 1:
        raise ValueError("headcount must be at least 1")

    year = (now or datetime.now(UTC)).astimezone(UTC).year
    position = JobPosition(
        code=next_position_code(session, area, year),
        area=area,
        title=title.strip(),
        description=description,
        headcount=headcount,
        threshold=DEFAULT_THRESHOLD,
        weights=DEFAULT_WEIGHTS.as_dict(),
        creator_id=creator_id,
        contact_user_id=creator_id,
    )
    session.add(position)
    session.flush()
    record_audit(
        session,
        actor=f"user:{creator_id}",
        action="position.created",
        entity="job_position",
        entity_id=str(position.id),
        after={"code": position.code, "title": position.title, "headcount": headcount},
    )
    return position


def update_position_settings(
    session: Session,
    position_id: UUID,
    *,
    actor_id: UUID,
    weights: Weights | None = None,
    threshold: int | None = None,
    contact_user_id: UUID | None = None,
) -> JobPosition:
    if threshold is not None and not 0 <= threshold <= 100:
        raise ValueError("threshold must be between 0 and 100")

    position = session.get_one(JobPosition, position_id, with_for_update=True)
    requested: dict[str, Any] = {}
    if weights is not None:
        requested["weights"] = weights.as_dict()
    if threshold is not None:
        requested["threshold"] = threshold
    if contact_user_id is not None:
        requested["contact_user_id"] = contact_user_id

    before: dict[str, Any] = {}
    after: dict[str, Any] = {}
    for field, value in requested.items():
        current = getattr(position, field)
        if current != value:
            before[field], after[field] = _jsonable(current), _jsonable(value)
            setattr(position, field, value)

    if after:
        session.flush()
        record_audit(
            session,
            actor=f"user:{actor_id}",
            action="position.settings_updated",
            entity="job_position",
            entity_id=str(position.id),
            before=before,
            after=after,
        )
    return position


def _jsonable(value: Any) -> Any:
    return str(value) if isinstance(value, UUID) else value
