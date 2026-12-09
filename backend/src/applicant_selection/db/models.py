"""SQLAlchemy models. Nothing here is hard-deleted; see migrations for the triggers."""

import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any, ClassVar

from sqlalchemy import (
    CheckConstraint,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column
from sqlalchemy.types import DateTime

from applicant_selection.domain.enums import ApplicantFlag, ApplicantStatus, Component

__all__ = [
    "Applicant",
    "ApplicantFlag",
    "ApplicantStatus",
    "AuditEntry",
    "Base",
    "Component",
    "Document",
    "Evaluation",
    "IngestedMessage",
    "Job",
    "JobPosition",
    "PositionCodeCounter",
    "Score",
    "Selection",
    "User",
]

# clock_timestamp(), not now(): now() is fixed for the whole transaction, and
# "latest evaluation" / "oldest job" order by created_at.
CLOCK = text("clock_timestamp()")
DEFAULT_WEIGHTS_SQL = text("""'{"cv": 30, "technical": 50, "psychometric": 20}'::jsonb""")


def _in(column: str, values: list[str]) -> str:
    return f"{column} IN ({', '.join(repr(v) for v in values)})"


class Base(DeclarativeBase):
    type_annotation_map: ClassVar[dict[Any, Any]] = {
        datetime: DateTime(timezone=True),
        dict[str, Any]: JSONB,
    }


class _Row:
    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    created_at: Mapped[datetime] = mapped_column(server_default=CLOCK)


class User(_Row, Base):
    __tablename__ = "users"

    email: Mapped[str] = mapped_column(String(320), unique=True)
    name: Mapped[str] = mapped_column(Text)
    password_hash: Mapped[str] = mapped_column(Text)


class JobPosition(_Row, Base):
    __tablename__ = "job_positions"
    __table_args__ = (
        CheckConstraint("headcount >= 1", name="headcount_positive"),
        CheckConstraint("threshold BETWEEN 0 AND 100", name="threshold_range"),
    )

    code: Mapped[str] = mapped_column(String(32), unique=True)
    area: Mapped[str] = mapped_column(String(5))
    title: Mapped[str] = mapped_column(Text)
    description: Mapped[str] = mapped_column(Text)
    headcount: Mapped[int] = mapped_column(Integer)
    threshold: Mapped[int] = mapped_column(Integer, server_default=text("70"))
    weights: Mapped[dict[str, Any]] = mapped_column(server_default=DEFAULT_WEIGHTS_SQL)
    creator_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    contact_user_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))


class PositionCodeCounter(Base):
    __tablename__ = "position_code_counters"

    area: Mapped[str] = mapped_column(String(5), primary_key=True)
    year: Mapped[int] = mapped_column(Integer, primary_key=True)
    last_seq: Mapped[int] = mapped_column(Integer)


class Applicant(_Row, Base):
    __tablename__ = "applicants"
    __table_args__ = (
        CheckConstraint(_in("status", [s.value for s in ApplicantStatus]), name="status_valid"),
    )

    position_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("job_positions.id"))
    raw_position_code: Mapped[str | None] = mapped_column(Text)
    name: Mapped[str | None] = mapped_column(Text)
    gmail_message_id: Mapped[str] = mapped_column(Text, unique=True)
    status: Mapped[str] = mapped_column(Text)
    flags: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))
    ingestion_notes: Mapped[dict[str, Any]] = mapped_column(server_default=text("'{}'::jsonb"))
    received_at: Mapped[datetime]


class Document(_Row, Base):
    __tablename__ = "documents"
    __table_args__ = (
        CheckConstraint(_in("type", [c.value for c in Component]), name="type_valid"),
        UniqueConstraint("applicant_id", "type", name="one_document_per_type"),
    )

    applicant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("applicants.id"))
    type: Mapped[str] = mapped_column(Text)
    storage_key: Mapped[str] = mapped_column(Text, unique=True)
    sha256: Mapped[str] = mapped_column(String(64))
    filename: Mapped[str] = mapped_column(Text)
    content_type: Mapped[str] = mapped_column(Text)
    size_bytes: Mapped[int] = mapped_column(Integer)
    gmail_message_id: Mapped[str] = mapped_column(Text)


class IngestedMessage(_Row, Base):
    """Every Gmail message already handled, so a poll never processes one twice."""

    __tablename__ = "ingested_messages"

    gmail_message_id: Mapped[str] = mapped_column(Text, unique=True)
    applicant_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("applicants.id"))
    outcome: Mapped[str] = mapped_column(Text)


class Evaluation(_Row, Base):
    __tablename__ = "evaluations"
    __table_args__ = (
        CheckConstraint(_in("component", [c.value for c in Component]), name="component_valid"),
        CheckConstraint(_in("status", ["ok", "failed"]), name="status_valid"),
        CheckConstraint("sub_score BETWEEN 0 AND 100", name="sub_score_range"),
    )

    applicant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("applicants.id"), index=True)
    component: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text)
    sub_score: Mapped[int | None] = mapped_column(Integer)
    justification: Mapped[str | None] = mapped_column(Text)
    model: Mapped[str] = mapped_column(Text)
    prompt_version: Mapped[str] = mapped_column(Text)
    langsmith_trace_id: Mapped[str | None] = mapped_column(Text)


class Score(_Row, Base):
    __tablename__ = "scores"
    __table_args__ = (
        CheckConstraint(_in("outcome", ["ranked", "discarded"]), name="outcome_valid"),
    )

    applicant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("applicants.id"), unique=True)
    total: Mapped[Decimal] = mapped_column(Numeric(5, 2))
    sub_scores: Mapped[dict[str, Any]]
    weights_used: Mapped[dict[str, Any]]
    threshold_used: Mapped[int] = mapped_column(Integer)
    outcome: Mapped[str] = mapped_column(Text)
    reason: Mapped[str | None] = mapped_column(Text)


class Selection(_Row, Base):
    __tablename__ = "selections"

    applicant_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("applicants.id"), unique=True)
    position_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("job_positions.id"), index=True)
    selected_by: Mapped[uuid.UUID] = mapped_column(ForeignKey("users.id"))
    selected_at: Mapped[datetime] = mapped_column(server_default=CLOCK)


class Job(_Row, Base):
    __tablename__ = "jobs"
    __table_args__ = (
        CheckConstraint(
            _in("status", ["queued", "running", "done", "failed"]), name="status_valid"
        ),
    )

    type: Mapped[str] = mapped_column(Text)
    payload: Mapped[dict[str, Any]]
    status: Mapped[str] = mapped_column(Text, server_default=text("'queued'"))
    attempts: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    max_attempts: Mapped[int] = mapped_column(Integer, server_default=text("3"))
    run_after: Mapped[datetime] = mapped_column(server_default=CLOCK)
    locked_at: Mapped[datetime | None]
    last_error: Mapped[str | None] = mapped_column(Text)


class AuditEntry(_Row, Base):
    __tablename__ = "audit_log"

    actor: Mapped[str] = mapped_column(Text)
    action: Mapped[str] = mapped_column(Text)
    entity: Mapped[str] = mapped_column(Text)
    entity_id: Mapped[str] = mapped_column(Text)
    before: Mapped[dict[str, Any] | None]
    after: Mapped[dict[str, Any] | None]
    at: Mapped[datetime] = mapped_column(server_default=CLOCK)
