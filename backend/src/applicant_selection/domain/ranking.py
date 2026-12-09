"""Per-position ranking of applicants that passed the threshold, read from score snapshots."""

from dataclasses import dataclass
from decimal import Decimal
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from applicant_selection.db.models import Applicant, Score
from applicant_selection.domain.enums import ApplicantStatus

RANKABLE = (ApplicantStatus.RANKED, ApplicantStatus.SELECTED)


@dataclass(frozen=True)
class RankedApplicant:
    rank: int
    applicant_id: UUID
    name: str | None
    total: Decimal
    sub_scores: dict[str, int]
    status: str


def rank_position(session: Session, position_id: UUID) -> list[RankedApplicant]:
    """Highest total first; ties go to whoever arrived first, then by id for stability."""
    rows = session.execute(
        select(Applicant, Score)
        .join(Score, Score.applicant_id == Applicant.id)
        .where(Applicant.position_id == position_id, Applicant.status.in_(RANKABLE))
        .order_by(Score.total.desc(), Applicant.received_at.asc(), Applicant.id.asc())
    ).all()
    return [
        RankedApplicant(
            rank=i,
            applicant_id=applicant.id,
            name=applicant.name,
            total=score.total,
            sub_scores=score.sub_scores,
            status=applicant.status,
        )
        for i, (applicant, score) in enumerate(rows, start=1)
    ]
