from sqlalchemy import text

from applicant_selection.config import Settings, get_settings
from applicant_selection.db.session import make_engine


def test_settings_read_database_urls_from_env(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://u:p@h:1/main")
    monkeypatch.setenv("TEST_DATABASE_URL", "postgresql+psycopg://u:p@h:1/test")
    s = Settings()  # not get_settings(): its cache would leak into other tests
    assert s.database_url.endswith("/main")
    assert s.test_database_url.endswith("/test")


def test_database_is_reachable():
    engine = make_engine(get_settings().test_database_url)
    with engine.connect() as conn:
        assert conn.execute(text("select 1")).scalar() == 1
