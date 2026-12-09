import base64
from datetime import UTC, datetime

from applicant_selection.ingestion.gmail import GmailEmailSource, parse_gmail_message


def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).decode().rstrip("=")


MESSAGE = {
    "id": "18c0ffee",
    "internalDate": "1765281600000",
    "payload": {
        "headers": [
            {"name": "Subject", "value": "DOCUMENTOS APLICANTE – Ana Torres – ENG-2026-007"}
        ],
        "parts": [
            {"mimeType": "text/plain", "filename": "", "body": {"data": b64(b"ignored body")}},
            {
                "mimeType": "multipart/mixed",
                "filename": "",
                "parts": [
                    {
                        "mimeType": "application/pdf",
                        "filename": "cv.pdf",
                        "body": {"data": b64(b"%PDF-cv")},
                    },
                    {
                        "mimeType": "application/pdf",
                        "filename": "tecnico.pdf",
                        "body": {"attachmentId": "att-1"},
                    },
                ],
            },
        ],
    },
}


def test_parse_gmail_message():
    loaded = []

    def load(attachment_id):
        loaded.append(attachment_id)
        return b"%PDF-tec"

    email = parse_gmail_message(MESSAGE, load)
    assert email.message_id == "18c0ffee"
    assert email.subject.startswith("DOCUMENTOS APLICANTE")
    assert email.received_at == datetime(2025, 12, 9, 12, 0, tzinfo=UTC)
    assert [(a.filename, a.data) for a in email.attachments] == [
        ("cv.pdf", b"%PDF-cv"),
        ("tecnico.pdf", b"%PDF-tec"),
    ]
    assert loaded == ["att-1"]


def test_message_without_subject_or_parts():
    email = parse_gmail_message(
        {"id": "x", "internalDate": "0", "payload": {"headers": []}}, lambda _: b""
    )
    assert (email.subject, email.attachments) == ("", ())


class FakeGmail:
    """The slice of the Gmail API client GmailEmailSource uses."""

    def __init__(self, pages):
        self.pages, self.queries = pages, []

    def users(self):
        return self

    def messages(self):
        return self

    def list(self, **kwargs):
        self.queries.append(kwargs)
        return self

    def execute(self):
        token = self.queries[-1].get("pageToken")
        return self.pages[token]


def test_gmail_source_pages_through_matching_messages():
    gmail = FakeGmail(
        {
            None: {"messages": [{"id": "a"}, {"id": "b"}], "nextPageToken": "p2"},
            "p2": {"messages": [{"id": "c"}]},
        }
    )
    source = GmailEmailSource(gmail, lookback_days=30)
    assert source.list_message_ids() == ["a", "b", "c"]
    assert gmail.queries[0]["q"] == 'subject:"DOCUMENTOS APLICANTE" newer_than:30d'
    assert gmail.queries[0]["userId"] == "me"


def test_gmail_source_with_no_matches():
    assert GmailEmailSource(FakeGmail({None: {}}), lookback_days=7).list_message_ids() == []
