import pytest

from applicant_selection.domain.enums import Component
from applicant_selection.ingestion.attachments import check_attachments, classify_filename
from applicant_selection.ingestion.types import IncomingAttachment


@pytest.mark.parametrize(
    "filename, expected",
    [
        ("CV_Ana_Torres.pdf", {Component.CV}),
        ("Curriculum Vitae - Ana.pdf", {Component.CV}),
        ("Hoja de vida.PDF", {Component.CV}),
        ("resume.pdf", {Component.CV}),
        ("Informe Técnico.pdf", {Component.TECHNICAL}),
        ("prueba_tecnica_ana.pdf", {Component.TECHNICAL}),
        ("technical-test-report.pdf", {Component.TECHNICAL}),
        ("resumen_prueba_tecnica.pdf", {Component.TECHNICAL}),  # "resumen" is not "resume"
        ("Informe Psicotécnico.pdf", {Component.PSYCHOMETRIC}),  # Review Focus 4
        ("psicometrico.pdf", {Component.PSYCHOMETRIC}),
        ("psychometric_report.pdf", {Component.PSYCHOMETRIC}),
        ("cv_tecnico.pdf", {Component.CV, Component.TECHNICAL}),
        ("carta_presentacion.pdf", set()),
    ],
)
def test_classify_filename(filename, expected):
    assert classify_filename(filename) == expected


PDF = b"%PDF-1.7 synthetic"


def att(name, data=PDF):
    return IncomingAttachment(filename=name, content_type="application/pdf", data=data)


def test_complete_set():
    c = check_attachments(
        [att("cv.pdf"), att("tecnico.pdf"), att("psicotecnico.pdf"), att("carta.pdf")]
    )
    assert set(c.documents) == set(Component)
    assert c.missing == []
    assert c.notes() == {"unrecognized": ["carta.pdf"]}


def test_non_pdf_counts_as_missing():  # Review Focus 5
    c = check_attachments(
        [att("cv.docx", b"PK\x03\x04"), att("tecnico.pdf"), att("psicotecnico.pdf")]
    )
    assert (c.missing, c.non_pdf) == ([Component.CV], ["cv.docx"])


def test_two_files_of_one_type_count_as_missing():
    c = check_attachments(
        [att("cv.pdf"), att("cv_v2.pdf"), att("tecnico.pdf"), att("psicotecnico.pdf")]
    )
    assert (c.missing, c.duplicates) == ([Component.CV], [Component.CV])


def test_ambiguous_file_is_not_used():
    c = check_attachments([att("cv_tecnico.pdf"), att("psicotecnico.pdf")])
    assert (c.missing, c.ambiguous) == ([Component.CV, Component.TECHNICAL], ["cv_tecnico.pdf"])


def test_no_attachments():
    assert check_attachments([]).missing == list(Component)
