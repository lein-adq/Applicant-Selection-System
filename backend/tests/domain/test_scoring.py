from decimal import Decimal

import pytest
from pydantic import ValidationError

from applicant_selection.domain.enums import Component
from applicant_selection.domain.scoring import (
    DEFAULT_WEIGHTS,
    Outcome,
    Weights,
    compute_total,
    decide_outcome,
)


def test_default_weights_total():
    subs = {Component.CV: 80, Component.TECHNICAL: 70, Component.PSYCHOMETRIC: 50}
    assert compute_total(subs, DEFAULT_WEIGHTS) == Decimal("69.00")


def test_total_keeps_two_decimals():
    subs = {Component.CV: 81, Component.TECHNICAL: 77, Component.PSYCHOMETRIC: 63}
    assert compute_total(subs, Weights(cv=33, technical=33, psychometric=34)) == Decimal("73.56")


def test_missing_component_raises():
    with pytest.raises(ValueError, match="missing sub-score: psychometric"):
        compute_total({Component.CV: 80, Component.TECHNICAL: 70}, DEFAULT_WEIGHTS)


@pytest.mark.parametrize("bad", [-1, 101])
def test_sub_score_out_of_range_raises(bad):
    subs = {Component.CV: bad, Component.TECHNICAL: 70, Component.PSYCHOMETRIC: 50}
    with pytest.raises(ValueError, match="sub-score out of range"):
        compute_total(subs, DEFAULT_WEIGHTS)


def test_weights_must_sum_to_100():
    with pytest.raises(ValidationError, match="weights must add up to 100"):
        Weights(cv=30, technical=50, psychometric=30)


# Review Focus 2: boundary
@pytest.mark.parametrize(
    "total, outcome",
    [
        (Decimal("70.00"), Outcome.RANKED),
        (Decimal("69.99"), Outcome.DISCARDED),
        (Decimal(100), Outcome.RANKED),
    ],
)
def test_decide_outcome(total, outcome):
    assert decide_outcome(total, 70) is outcome
