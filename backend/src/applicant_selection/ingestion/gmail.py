"""Gmail as an EmailSource: read-only polling. Message bodies are never decoded."""

import base64
from collections.abc import Callable, Iterator
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from applicant_selection.config import Settings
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


GMAIL_READONLY_SCOPE = "https://www.googleapis.com/auth/gmail.readonly"
SUBJECT_QUERY = 'subject:"DOCUMENTOS APLICANTE"'


class GmailEmailSource:
    """EmailSource over the Gmail API. The parser enforces "subject starts with"."""

    def __init__(self, service: Any, *, lookback_days: int):
        self._service = service
        self._query = f"{SUBJECT_QUERY} newer_than:{lookback_days}d"

    def list_message_ids(self) -> list[str]:
        ids: list[str] = []
        page_token = None
        while True:
            kwargs: dict[str, Any] = {"userId": "me", "q": self._query}
            if page_token:
                kwargs["pageToken"] = page_token
            page = self._service.users().messages().list(**kwargs).execute()
            ids.extend(m["id"] for m in page.get("messages", []))
            page_token = page.get("nextPageToken")
            if not page_token:
                return ids

    def fetch(self, message_id: str) -> IncomingEmail:
        messages = self._service.users().messages()
        message = messages.get(userId="me", id=message_id, format="full").execute()

        def load_attachment(attachment_id: str) -> bytes:
            part = (
                messages.attachments()
                .get(userId="me", messageId=message_id, id=attachment_id)
                .execute()
            )
            return _b64url(part["data"])

        return parse_gmail_message(message, load_attachment)


class GmailNotAuthorizedError(RuntimeError):
    pass


def authorize_gmail(settings: Settings) -> None:
    """One-time consent in the browser for read-only Gmail access; saves the token locally."""
    from google_auth_oauthlib.flow import InstalledAppFlow

    if not (settings.gmail_client_id and settings.gmail_client_secret):
        raise GmailNotAuthorizedError("Set GMAIL_CLIENT_ID and GMAIL_CLIENT_SECRET in .env first.")
    client_config = {
        "installed": {
            "client_id": settings.gmail_client_id,
            "client_secret": settings.gmail_client_secret,
            "auth_uri": "https://accounts.google.com/o/oauth2/auth",
            "token_uri": "https://oauth2.googleapis.com/token",
            "redirect_uris": ["http://localhost"],
        }
    }
    flow = InstalledAppFlow.from_client_config(client_config, scopes=[GMAIL_READONLY_SCOPE])
    credentials = flow.run_local_server(port=0)
    _save_token(settings.gmail_token_path, credentials.to_json())


def build_gmail_service(settings: Settings) -> Any:
    from google.auth.transport.requests import Request
    from google.oauth2.credentials import Credentials
    from googleapiclient.discovery import build

    path = settings.gmail_token_path
    if not path.exists():
        raise GmailNotAuthorizedError(
            f"No Gmail token at {path}. Run `uv run applicant-selection gmail-auth` once."
        )
    credentials = Credentials.from_authorized_user_file(str(path), [GMAIL_READONLY_SCOPE])
    if not credentials.valid:
        if not (credentials.expired and credentials.refresh_token):
            raise GmailNotAuthorizedError(
                "The Gmail token is invalid. Run `uv run applicant-selection gmail-auth` again."
            )
        credentials.refresh(Request())
        _save_token(path, credentials.to_json())
    return build("gmail", "v1", credentials=credentials, cache_discovery=False)


def _save_token(path: Path, token_json: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.touch(mode=0o600, exist_ok=True)
    path.chmod(0o600)
    path.write_text(token_json)
