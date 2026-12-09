from dataclasses import dataclass
from datetime import datetime
from typing import Protocol


@dataclass(frozen=True)
class IncomingAttachment:
    filename: str
    content_type: str
    data: bytes


@dataclass(frozen=True)
class IncomingEmail:
    """An applicant email as the pipeline sees it. The body is never read."""

    message_id: str
    subject: str
    received_at: datetime
    attachments: tuple[IncomingAttachment, ...]


class EmailSource(Protocol):
    """Gmail polling today; push notifications can replace it without touching the pipeline."""

    def list_message_ids(self) -> list[str]:
        """Candidate message ids, newest first (Gmail's order)."""
        ...

    def fetch(self, message_id: str) -> IncomingEmail: ...
