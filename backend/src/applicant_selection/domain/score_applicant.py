"""Turn an applicant's evaluations into a score snapshot and a ranked/discarded status."""

from uuid import UUID

from sqlalchemy import select
from sqlalchemy.orm import Session

from applicant_selection.audit import record_audit
from applicant_selection.db.models import Applicant, Evaluation, JobPosition, Score
from applicant_selection.domain.enums import ApplicantStatus, Component
from applicant_selection.domain.scoring import Outcome, Weights, compute_total, decide_outcome


class MissingEvaluationError(Exception):
    def __init__(self, components: list[Component]):
        self.components = components
        super().__init__(f"no successful evaluation for: {', '.join(components)}")


def score_applicant(session: Session, applicant_id: UUID) -> Score:
    """Idempotent: a job delivered twice returns the existing score and changes nothing."""
    applicant = session.execute(
        select(Applicant).where(Applicant.id == applicant_id).with_for_update()
    ).scalar_one()

    existing = session.scalar(select(Score).where(Score.applicant_id == applicant_id))
    if existing is not None:
        return existing

    sub_scores = _latest_ok_sub_scores(session, applicant_id)
    missing = [c for c in Component if c not in sub_scores]
    if missing:
        raise MissingEvaluationError(missing)

    position = session.get_one(JobPosition, applicant.position_id)
    weights = Weights(**position.weights)
    total = compute_total(sub_scores, weights)
    outcome = decide_outcome(total, position.threshold)

    score = Score(
        applicant_id=applicant.id,
        total=total,
        sub_scores={c.value: sub_scores[c] for c in Component},
        weights_used=weights.as_dict(),
        threshold_used=position.threshold,
        outcome=outcome.value,
        reason=(
            f"Score {total} below threshold {position.threshold}"
            if outcome is Outcome.DISCARDED
            else None
        ),
    )
    session.add(score)
    applicant.status = (
        ApplicantStatus.DISCARDED if outcome is Outcome.DISCARDED else ApplicantStatus.RANKED
    )
    session.flush()
    record_audit(
        session,
        actor="system",
        action="applicant.scored",
        entity="applicant",
        entity_id=str(applicant.id),
        after={"total": str(total), "outcome": outcome.value},
    )
    return score


def _latest_ok_sub_scores(session: Session, applicant_id: UUID) -> dict[Component, int]:
    rows = session.scalars(
        select(Evaluation)
        .where(Evaluation.applicant_id == applicant_id, Evaluation.status == "ok")
        .order_by(Evaluation.created_at.desc())
    )
    latest: dict[Component, int] = {}
    for evaluation in rows:
        latest.setdefault(Component(evaluation.component), evaluation.sub_score)
    return latest
