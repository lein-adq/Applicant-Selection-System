"""In-memory stand-ins for outside services, for fast ingestion tests."""

from datetime import UTC, datetime
from uuid import uuid4

from applicant_selection.ingestion.types import IncomingAttachment, IncomingEmail


class InMemoryStorage:
    def __init__(self):
        self.objects: dict[str, bytes] = {}

    def ensure_bucket(self) -> None:
        pass

    def put(self, key: str, data: bytes, content_type: str) -> None:
        self.objects[key] = data

    def get(self, key: str) -> bytes:
        return self.objects[key]


def make_email(
    subject: str,
    files: dict[str, bytes],
    *,
    message_id: str | None = None,
    received_at: datetime | None = None,
) -> IncomingEmail:
    return IncomingEmail(
        message_id=message_id or f"msg-{uuid4().hex}",
        subject=subject,
        received_at=received_at or datetime.now(UTC),
        attachments=tuple(
            IncomingAttachment(filename=name, content_type="application/pdf", data=data)
            for name, data in files.items()
        ),
    )
