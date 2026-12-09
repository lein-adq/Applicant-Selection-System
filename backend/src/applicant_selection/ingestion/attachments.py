"""Tell the three documents apart by filename, in plain code. Unclear cases are noted, not guessed."""

import re
import unicodedata
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import PurePath

from applicant_selection.domain.enums import Component
from applicant_selection.ingestion.types import IncomingAttachment

# Psychometric words are checked and removed first: "psicotécnico" contains "técnico".
PSYCHOMETRIC_WORDS = ("psicotecnic", "psicometric", "psychometric", "psychotechnic")
TECHNICAL_WORDS = ("tecnic", "technic")
CV_TOKENS = {"cv", "resume"}
CV_PHRASES = ("curriculum", "hoja de vida", "hojadevida")


def _normalize(filename: str) -> str:
    stem = PurePath(filename).stem
    decomposed = unicodedata.normalize("NFKD", stem)
    plain = "".join(ch for ch in decomposed if not unicodedata.combining(ch)).casefold()
    return " ".join(re.sub(r"[_\-.]", " ", plain).split())


def classify_filename(filename: str) -> set[Component]:
    """Every document type the name points to: empty is unrecognized, more than one is ambiguous."""
    name = _normalize(filename)
    types: set[Component] = set()

    if any(word in name for word in PSYCHOMETRIC_WORDS):
        types.add(Component.PSYCHOMETRIC)
    without_psychometric = name
    for word in PSYCHOMETRIC_WORDS:
        without_psychometric = without_psychometric.replace(word, " ")

    if any(word in without_psychometric for word in TECHNICAL_WORDS):
        types.add(Component.TECHNICAL)
    if CV_TOKENS & set(name.split()) or any(phrase in name for phrase in CV_PHRASES):
        types.add(Component.CV)
    return types


def is_pdf(data: bytes) -> bool:
    return data.startswith(b"%PDF-")


@dataclass(frozen=True)
class AttachmentCheck:
    documents: dict[Component, IncomingAttachment]
    missing: list[Component]
    unrecognized: list[str]
    ambiguous: list[str]
    duplicates: list[Component]
    non_pdf: list[str]

    def notes(self) -> dict[str, list[str]]:
        """The problems worth showing HR, as JSON-ready lists; empty ones are left out."""
        notes = {
            "unrecognized": self.unrecognized,
            "ambiguous": self.ambiguous,
            "duplicates": [c.value for c in self.duplicates],
            "non_pdf": self.non_pdf,
        }
        return {key: value for key, value in notes.items() if value}


def check_attachments(attachments: Sequence[IncomingAttachment]) -> AttachmentCheck:
    candidates: dict[Component, list[IncomingAttachment]] = {c: [] for c in Component}
    unrecognized: list[str] = []
    ambiguous: list[str] = []
    non_pdf: list[str] = []

    for attachment in attachments:
        types = classify_filename(attachment.filename)
        if not types:
            unrecognized.append(attachment.filename)
        elif len(types) > 1:
            ambiguous.append(attachment.filename)
        elif not is_pdf(attachment.data):
            non_pdf.append(attachment.filename)
        else:
            candidates[types.pop()].append(attachment)

    documents = {c: files[0] for c, files in candidates.items() if len(files) == 1}
    return AttachmentCheck(
        documents=documents,
        missing=[c for c in Component if c not in documents],
        unrecognized=unrecognized,
        ambiguous=ambiguous,
        duplicates=[c for c, files in candidates.items() if len(files) > 1],
        non_pdf=non_pdf,
    )
