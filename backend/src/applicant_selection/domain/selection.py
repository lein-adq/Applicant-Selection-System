"""HR selection of ranked applicants, never more than the position's headcount."""

from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from applicant_selection.audit import record_audit
from applicant_selection.db.models import Applicant, JobPosition, Selection
from applicant_selection.domain.enums import ApplicantStatus


class SelectionError(Exception):
    pass


class NotSelectableError(SelectionError):
    pass


class AlreadySelectedError(SelectionError):
    pass


class HeadcountReachedError(SelectionError):
    pass


def select_applicant(session: Session, *, applicant_id: UUID, selected_by: UUID) -> Selection:
    position_id = session.scalar(select(Applicant.position_id).where(Applicant.id == applicant_id))
    if position_id is None:
        raise NotSelectableError("applicant has no job position")

    # The position row lock serializes every selection for this position, so two HR users
    # racing for the last slot cannot both pass the headcount check.
    position = session.execute(
        select(JobPosition).where(JobPosition.id == position_id).with_for_update()
    ).scalar_one()
    applicant = session.execute(
        select(Applicant)
        .where(Applicant.id == applicant_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).scalar_one()

    if applicant.status == ApplicantStatus.SELECTED:
        raise AlreadySelectedError(f"applicant {applicant_id} is already selected")
    if applicant.status != ApplicantStatus.RANKED:
        raise NotSelectableError(f"applicant {applicant_id} is {applicant.status}, not ranked")

    taken = session.scalar(
        select(func.count()).select_from(Selection).where(Selection.position_id == position.id)
    )
    if taken >= position.headcount:
        raise HeadcountReachedError(
            f"position {position.code} already has {taken} of {position.headcount} selected"
        )

    selection = Selection(
        applicant_id=applicant.id, position_id=position.id, selected_by=selected_by
    )
    session.add(selection)
    applicant.status = ApplicantStatus.SELECTED
    session.flush()
    record_audit(
        session,
        actor=f"user:{selected_by}",
        action="applicant.selected",
        entity="applicant",
        entity_id=str(applicant.id),
        before={"status": ApplicantStatus.RANKED.value},
        after={"status": ApplicantStatus.SELECTED.value, "position": position.code},
    )
    return selection
