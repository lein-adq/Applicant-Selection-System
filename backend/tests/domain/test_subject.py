import pytest

from applicant_selection.domain.subject import parse_subject


@pytest.mark.parametrize(
    "subject, expected",
    [
        ("DOCUMENTOS APLICANTE – Ana Torres – ENG-2026-007", ("Ana Torres", "ENG-2026-007", None)),
        ("DOCUMENTOS APLICANTE - Ana Torres - ENG-2026-007", ("Ana Torres", "ENG-2026-007", None)),
        ("DOCUMENTOS APLICANTE — Ana Torres — ENG-2026-007", ("Ana Torres", "ENG-2026-007", None)),
        # Review Focus 1: hyphenated names
        (
            "DOCUMENTOS APLICANTE – Ana Pérez-Gómez – ENG-2026-007",
            ("Ana Pérez-Gómez", "ENG-2026-007", None),
        ),
        (
            "DOCUMENTOS APLICANTE - Ana Pérez-Gómez - ENG-2026-007",
            ("Ana Pérez-Gómez", "ENG-2026-007", None),
        ),
        (
            "  documentos aplicante –  Ana   Torres  –  eng-2026-007 ",
            ("Ana Torres", "ENG-2026-007", None),
        ),
        ("DOCUMENTOS APLICANTE – – ENG-2026-007", (None, "ENG-2026-007", None)),
        ("DOCUMENTOS APLICANTE – ENG-2026-007", (None, "ENG-2026-007", None)),
        ("DOCUMENTOS APLICANTE – Ana Torres", ("Ana Torres", None, None)),
        ("DOCUMENTOS APLICANTE – Ana Torres – ENG-26-7", ("Ana Torres", None, "ENG-26-7")),
        ("DOCUMENTOS APLICANTE", (None, None, None)),
        # Real-world typing: stray punctuation, autocorrected dashes, missing separators.
        ("DOCUMENTOS APLICANTE: Ana Pérez – ENG-2026-007", ("Ana Pérez", "ENG-2026-007", None)),
        ("DOCUMENTOS APLICANTE – Ana – ENG–2026–007", ("Ana", "ENG-2026-007", None)),
        ("DOCUMENTOS APLICANTE – Ana Pérez – ENG-2026-007.", ("Ana Pérez", "ENG-2026-007", None)),
        ("DOCUMENTOS APLICANTE – Ana Pérez ENG-2026-007", ("Ana Pérez", "ENG-2026-007", None)),
        ("DOCUMENTOS APLICANTE -Ana Pérez- ENG-2026-007", ("Ana Pérez", "ENG-2026-007", None)),
        ("DOCUMENTOS APLICANTE – Juan Torres Jr.", ("Juan Torres Jr.", None, None)),
    ],
)
def test_parse_subject(subject, expected):
    p = parse_subject(subject)
    assert (p.name, p.position_code, p.raw_position_code) == expected


@pytest.mark.parametrize(
    "subject", ["Re: hola", "Fwd: DOCUMENTOS APLICANTE – Ana – ENG-2026-007", ""]
)
def test_non_applicant_subjects_return_none(subject):
    assert parse_subject(subject) is None
