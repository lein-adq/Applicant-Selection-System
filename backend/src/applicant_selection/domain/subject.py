"""Parse `DOCUMENTOS APLICANTE – <name> – <position code>` email subjects.

The position code itself contains hyphens (ENG-2026-007) and so can names
(Pérez-Gómez), so a plain hyphen only separates when it has whitespace on both sides.
"""

import re
from dataclasses import dataclass

PREFIX_RE = re.compile(r"^DOCUMENTOS\s+APLICANTE\b", re.IGNORECASE)
SEPARATOR_RE = re.compile(r"\s*[–—]\s*|\s+-\s+")
POSITION_CODE_RE = re.compile(r"[A-Z]{2,5}-\d{4}-\d{3,}")
NAME_JOINER = " – "


@dataclass(frozen=True)
class ParsedSubject:
    name: str | None
    position_code: str | None
    raw_position_code: str | None


def _clean(segment: str) -> str:
    return " ".join(segment.split())


def parse_subject(subject: str) -> ParsedSubject | None:
    """Return None when the subject is not an applicant email."""
    subject = subject.strip()
    prefix = PREFIX_RE.match(subject)
    if prefix is None:
        return None

    rest = subject[prefix.end() :]
    segments = [_clean(s) for s in SEPARATOR_RE.split(rest)]
    segments = [s for s in segments if s]

    position_code = raw_position_code = None
    if segments and POSITION_CODE_RE.fullmatch(segments[-1].upper()):
        position_code = segments.pop().upper()
    elif len(segments) >= 2:
        raw_position_code = segments.pop()

    name = NAME_JOINER.join(segments) or None
    return ParsedSubject(
        name=name, position_code=position_code, raw_position_code=raw_position_code
    )
