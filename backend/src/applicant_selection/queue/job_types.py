from enum import StrEnum


class JobType(StrEnum):
    """Payload for every type: {"applicant_id": "<uuid>"}."""

    EVALUATE_APPLICANT = "evaluate_applicant"
    REQUEST_DOCUMENTS = "request_documents"
