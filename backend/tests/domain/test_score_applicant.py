from decimal import Decimal

import pytest
from sqlalchemy import func, select

from applicant_selection.db.models import AuditEntry
from applicant_selection.domain.enums import Component
from applicant_selection.domain.positions import update_position_settings
from applicant_selection.domain.score_applicant import MissingEvaluationError, score_applicant
from applicant_selection.domain.scoring import Weights
from tests.factories import add_evaluation, make_applicant, make_position, make_user

SUBS_69 = {Component.CV: 80, Component.TECHNICAL: 70, Component.PSYCHOMETRIC: 50}
SUBS_70 = {Component.CV: 80, Component.TECHNICAL: 70, Component.PSYCHOMETRIC: 55}


def scored_applicant(db, subs, *, threshold=70):
    p = make_position(db, threshold=threshold)
    a = make_applicant(db, p)
    for comp, s in subs.items():
        add_evaluation(db, a, comp, s)
    return a


def test_below_threshold_is_discarded_with_reason(db):
    a = scored_applicant(db, SUBS_69)
    s = score_applicant(db, a.id)
    assert (s.total, s.outcome, a.status) == (Decimal("69.00"), "discarded", "discarded")
    assert s.reason == "Score 69.00 below threshold 70"


def test_exactly_threshold_is_ranked(db):  # Review Focus 2
    a = scored_applicant(db, SUBS_70)
    assert score_applicant(db, a.id).outcome == "ranked"
    assert a.status == "ranked"


def test_scoring_twice_is_a_no_op(db):  # Review Focus 3
    a = scored_applicant(db, SUBS_70)
    first = score_applicant(db, a.id)
    second = score_applicant(db, a.id)
    assert first.id == second.id
    scored_entries = select(func.count()).select_from(AuditEntry)
    scored_entries = scored_entries.where(AuditEntry.action == "applicant.scored")
    assert db.scalar(scored_entries) == 1


def test_snapshot_survives_weight_change(db):  # Review Focus 5
    a = scored_applicant(db, SUBS_70)
    s = score_applicant(db, a.id)
    update_position_settings(
        db,
        a.position_id,
        actor_id=make_user(db, "x@example.test").id,
        weights=Weights(cv=50, technical=25, psychometric=25),
        threshold=90,
    )
    db.refresh(s)
    assert (s.total, s.weights_used, s.threshold_used) == (
        Decimal("70.00"),
        {"cv": 30, "technical": 50, "psychometric": 20},
        70,
    )
    assert s.sub_scores == {"cv": 80, "technical": 70, "psychometric": 55}


def test_missing_evaluation_raises_and_changes_nothing(db):
    a = scored_applicant(db, {Component.CV: 80})
    add_evaluation(db, a, Component.TECHNICAL, None, status="failed")
    with pytest.raises(MissingEvaluationError) as e:
        score_applicant(db, a.id)
    assert e.value.components == [Component.TECHNICAL, Component.PSYCHOMETRIC]
    assert a.status == "evaluating"


def test_latest_ok_evaluation_wins(db):
    a = scored_applicant(db, SUBS_69)
    add_evaluation(db, a, Component.PSYCHOMETRIC, 55)  # later retry
    assert score_applicant(db, a.id).total == Decimal("70.00")
