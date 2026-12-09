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
from applicant_selection.domain.positions import create_position, update_position_settings
from applicant_selection.domain.score_applicant import score_applicant
from applicant_selection.domain.scoring import DEFAULT_THRESHOLD, DEFAULT_WEIGHTS, Weights


def make_user(session: Session, email: str | None = None) -> User:
    user = User(
        email=email or f"hr-{uuid4().hex[:8]}@example.test",
        name="HR Tester",
        password_hash="not-a-real-hash",
    )
    session.add(user)
    session.flush()
    return user


def make_position(
    session: Session,
    creator: User | None = None,
    *,
    headcount: int = 2,
    threshold: int = DEFAULT_THRESHOLD,
    weights: Weights = DEFAULT_WEIGHTS,
) -> JobPosition:
    creator = creator or make_user(session)
    position = create_position(
        session,
        area="ENG",
        title="Backend Engineer",
        description="Builds the API",
        headcount=headcount,
        creator_id=creator.id,
    )
    if threshold != DEFAULT_THRESHOLD or weights != DEFAULT_WEIGHTS:
        update_position_settings(
            session, position.id, actor_id=creator.id, threshold=threshold, weights=weights
        )
    return position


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
    session.refresh(applicant)  # load server defaults (flags, ingestion_notes)
    return applicant


HIGH_SUBS = {c.value: 90 for c in Component}  # ranks under default settings
LOW_SUBS = {c.value: 10 for c in Component}  # discarded under default settings


def make_scored_applicant(
    session: Session,
    position: JobPosition,
    *,
    subs: dict[str, int] | None = None,
    name: str = "Ana Torres",
    received_at: datetime | None = None,
) -> Applicant:
    applicant = make_applicant(session, position, name=name, received_at=received_at)
    for component, sub_score in (subs or HIGH_SUBS).items():
        add_evaluation(session, applicant, component, sub_score)
    score_applicant(session, applicant.id)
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
