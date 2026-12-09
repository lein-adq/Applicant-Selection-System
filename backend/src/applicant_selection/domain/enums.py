from enum import StrEnum


class ApplicantStatus(StrEnum):
    RECEIVED = "received"
    AWAITING_DOCUMENTS = "awaiting_documents"
    EVALUATING = "evaluating"
    DISCARDED = "discarded"
    RANKED = "ranked"
    SELECTED = "selected"


class ApplicantFlag(StrEnum):
    MISSING_NAME = "missing_name"
    MISSING_DOCUMENTS = "missing_documents"
    UNKNOWN_POSITION = "unknown_position"
    NON_PDF_ATTACHMENT = "non_pdf_attachment"
    EVALUATION_FAILED = "evaluation_failed"


class Component(StrEnum):
    """One scored document per component, in this canonical order."""

    CV = "cv"
    TECHNICAL = "technical"
    PSYCHOMETRIC = "psychometric"
