"""Gmail as an EmailSource: read-only polling. Message bodies are never decoded."""

import base64
from collections.abc import Callable, Iterator
from datetime import UTC, datetime
from typing import Any

from applicant_selection.ingestion.types import IncomingAttachment, IncomingEmail


def _b64url(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))


def _attachment_parts(part: dict[str, Any]) -> Iterator[dict[str, Any]]:
    if part.get("filename"):
        yield part
    for child in part.get("parts", []):
        yield from _attachment_parts(child)


def _header(payload: dict[str, Any], name: str) -> str:
    for header in payload.get("headers", []):
        if header.get("name", "").lower() == name.lower():
            return header.get("value", "")
    return ""


def parse_gmail_message(
    message: dict[str, Any], load_attachment: Callable[[str], bytes]
) -> IncomingEmail:
    """Turn a `users.messages.get(format="full")` resource into an IncomingEmail."""
    payload = message.get("payload", {})
    attachments = []
    for part in _attachment_parts(payload):
        body = part.get("body", {})
        data = _b64url(body["data"]) if body.get("data") else load_attachment(body["attachmentId"])
        attachments.append(
            IncomingAttachment(
                filename=part["filename"],
                content_type=part.get("mimeType", "application/octet-stream"),
                data=data,
            )
        )
    return IncomingEmail(
        message_id=message["id"],
        subject=_header(payload, "Subject"),
        received_at=datetime.fromtimestamp(int(message["internalDate"]) / 1000, UTC),
        attachments=tuple(attachments),
    )
