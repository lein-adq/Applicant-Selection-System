from sqlalchemy import text

from applicant_selection.config import REPO_ROOT, Settings, get_settings
from applicant_selection.db.session import make_engine


def test_settings_read_database_urls_from_env(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://u:p@h:1/main")
    monkeypatch.setenv("TEST_DATABASE_URL", "postgresql+psycopg://u:p@h:1/test")
    s = Settings()  # not get_settings(): its cache would leak into other tests
    assert s.database_url.endswith("/main")
    assert s.test_database_url.endswith("/test")


def test_test_database_url_is_optional(monkeypatch):
    monkeypatch.delenv("TEST_DATABASE_URL", raising=False)
    s = Settings(
        _env_file=None,
        database_url="postgresql+psycopg://u:p@h/db",
        s3_endpoint="http://s3",
        s3_bucket="b",
        s3_access_key="a",
        s3_secret_key="s",
    )
    assert s.test_database_url is None
    assert s.gmail_poll_seconds == 60


def test_database_is_reachable():
    engine = make_engine(get_settings().test_database_url)
    with engine.connect() as conn:
        assert conn.execute(text("select 1")).scalar() == 1


def test_relative_gmail_token_path_resolves_from_repo_root():
    s = Settings(
        _env_file=None,
        database_url="postgresql+psycopg://u:p@h/db",
        s3_endpoint="http://s3",
        s3_bucket="b",
        s3_access_key="a",
        s3_secret_key="s",
        gmail_token_path=".secrets/gmail-token.json",
    )
    assert s.gmail_token_path == REPO_ROOT / ".secrets" / "gmail-token.json"
