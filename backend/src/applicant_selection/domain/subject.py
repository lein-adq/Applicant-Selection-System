"""Parse `DOCUMENTOS APLICANTE – <name> – <position code>` email subjects.

The position code itself contains hyphens (ENG-2026-007) and so can names
(Pérez-Gómez), so the code is found first, anchored at the end of the subject, and only
then is the rest split into name segments. A plain hyphen separates name segments only
when it has whitespace on both sides.
"""

import re
from dataclasses import dataclass

PREFIX_RE = re.compile(r"^DOCUMENTOS\s+APLICANTE\b", re.IGNORECASE)
# Replies and forwards (English and Spanish mail clients), possibly repeated: "RE: Fwd: ...".
REPLY_FORWARD_RE = re.compile(r"^(?:\s*(?:re|fwd?|rv|rta|tr)\s*:\s*)+", re.IGNORECASE)
SEPARATOR_RE = re.compile(r"\s*[–—]\s*|\s+-\s+")
POSITION_CODE_RE = re.compile(r"[A-Z]{2,5}-\d{4}-\d{3,}")
# Code at the end of the subject, tolerating autocorrected dashes and trailing punctuation.
TRAILING_CODE_RE = re.compile(r"(?<!\w)([A-Za-z]{2,5})[-–—](\d{4})[-–—](\d{3,})[\s.,;:!?]*$")
SEGMENT_EDGES = " \t:–—-"
NAME_JOINER = " – "


@dataclass(frozen=True)
class ParsedSubject:
    name: str | None
    position_code: str | None
    raw_position_code: str | None


def _clean(segment: str) -> str:
    return " ".join(segment.strip(SEGMENT_EDGES).split())


def parse_subject(subject: str) -> ParsedSubject | None:
    """Return None when the subject is not an applicant email. Reply/forward prefixes are ignored."""
    subject = REPLY_FORWARD_RE.sub("", subject.strip())
    prefix = PREFIX_RE.match(subject)
    if prefix is None:
        return None

    rest = subject[prefix.end() :]
    position_code = raw_position_code = None
    code = TRAILING_CODE_RE.search(rest)
    if code is not None:
        position_code = "-".join(code.groups()).upper()
        rest = rest[: code.start()]

    segments = [_clean(s) for s in SEPARATOR_RE.split(rest)]
    segments = [s for s in segments if s]

    if position_code is None and len(segments) >= 2:
        raw_position_code = segments.pop()

    name = NAME_JOINER.join(segments) or None
    return ParsedSubject(
        name=name, position_code=position_code, raw_position_code=raw_position_code
    )
