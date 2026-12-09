import pytest

from applicant_selection.config import get_settings
from applicant_selection.storage.s3 import S3DocumentStorage

TEST_BUCKET = "applicant-documents-test"


@pytest.fixture
def storage():
    s = get_settings()
    st = S3DocumentStorage(
        endpoint=s.s3_endpoint,
        bucket=TEST_BUCKET,
        access_key=s.s3_access_key,
        secret_key=s.s3_secret_key,
    )
    st.ensure_bucket()
    st.ensure_bucket()  # idempotent
    return st


def test_put_then_get_round_trips(storage):
    storage.put("ENG-2026-001/abc/cv.pdf", b"%PDF-1.7 test", "application/pdf")
    assert storage.get("ENG-2026-001/abc/cv.pdf") == b"%PDF-1.7 test"


def test_get_missing_key_raises(storage):
    with pytest.raises(KeyError):
        storage.get("nope/missing.pdf")
