"""Test data builders. Each flushes what it creates; none commits."""

from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy.orm import Session

from applicant_selection.db.models import (
    Applicant,
    ApplicantStatus,
    Component,
    Evaluation,
    JobPosition,
    User,
)


def make_user(session: Session, email: str | None = None) -> User:
    user = User(
        email=email or f"hr-{uuid4().hex[:8]}@example.test",
        name="HR Tester",
        password_hash="not-a-real-hash",
    )
    session.add(user)
    session.flush()
    return user


def make_applicant(
    session: Session,
    position: JobPosition | None,
    *,
    name: str | None = "Ana Torres",
    status: ApplicantStatus = ApplicantStatus.EVALUATING,
    received_at: datetime | None = None,
) -> Applicant:
    applicant = Applicant(
        position_id=position.id if position else None,
        name=name,
        gmail_message_id=f"msg-{uuid4().hex}",
        status=status,
        received_at=received_at or datetime.now(UTC),
    )
    session.add(applicant)
    session.flush()
    return applicant


def add_evaluation(
    session: Session,
    applicant: Applicant,
    component: Component | str,
    sub_score: int | None,
    *,
    status: str = "ok",
) -> Evaluation:
    evaluation = Evaluation(
        applicant_id=applicant.id,
        component=str(component),
        status=status,
        sub_score=sub_score,
        justification="test justification",
        model="test-model",
        prompt_version="test",
    )
    session.add(evaluation)
    session.flush()
    return evaluation
