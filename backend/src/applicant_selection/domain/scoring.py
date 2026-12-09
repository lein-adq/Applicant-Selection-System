"""Weighted score and threshold. Plain code, so weights apply exactly as HR set them."""

from collections.abc import Mapping
from decimal import Decimal
from enum import StrEnum

from pydantic import BaseModel, Field, model_validator

from applicant_selection.domain.enums import Component

DEFAULT_THRESHOLD = 70
TWO_PLACES = Decimal("0.01")


class Weights(BaseModel):
    """Percent weight per component; they must add up to 100."""

    cv: int = Field(ge=0, le=100)
    technical: int = Field(ge=0, le=100)
    psychometric: int = Field(ge=0, le=100)

    @model_validator(mode="after")
    def _sum_to_100(self) -> "Weights":
        if self.cv + self.technical + self.psychometric != 100:
            raise ValueError("weights must add up to 100")
        return self

    def as_dict(self) -> dict[str, int]:
        return {c.value: getattr(self, c.value) for c in Component}


DEFAULT_WEIGHTS = Weights(cv=30, technical=50, psychometric=20)


class Outcome(StrEnum):
    RANKED = "ranked"
    DISCARDED = "discarded"


def compute_total(sub_scores: Mapping[Component, int], weights: Weights) -> Decimal:
    """Integer sub-scores and integer percent weights make the total exact to two places."""
    weighted = 0
    for component in Component:
        if component not in sub_scores:
            raise ValueError(f"missing sub-score: {component.value}")
        score = sub_scores[component]
        if not 0 <= score <= 100:
            raise ValueError(f"sub-score out of range for {component.value}: {score}")
        weighted += score * getattr(weights, component.value)
    return (Decimal(weighted) / 100).quantize(TWO_PLACES)


def decide_outcome(total: Decimal, threshold: int) -> Outcome:
    """Discard only when the total falls below the threshold; equal passes."""
    return Outcome.DISCARDED if total < threshold else Outcome.RANKED
