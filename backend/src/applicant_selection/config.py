from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# backend/src/applicant_selection/config.py -> repo root
REPO_ROOT = Path(__file__).resolve().parents[3]
REPO_ROOT_ENV = REPO_ROOT / ".env"


class Settings(BaseSettings):
    """Runtime configuration. Environment variables override the repo-root .env file."""

    model_config = SettingsConfigDict(env_file=REPO_ROOT_ENV, extra="ignore")

    database_url: str
    # Only the test suite needs this; the api and worker must start without it.
    test_database_url: str | None = None

    s3_endpoint: str
    s3_bucket: str
    s3_access_key: str
    s3_secret_key: str

    gmail_client_id: str = ""
    gmail_client_secret: str = ""
    gmail_poll_seconds: int = 60
    gmail_lookback_days: int = 30
    gmail_token_path: Path = REPO_ROOT / ".secrets" / "gmail-token.json"

    @field_validator("gmail_token_path")
    @classmethod
    def _from_repo_root(cls, path: Path) -> Path:
        """A relative path in .env means relative to the repo root, wherever the command runs."""
        return path if path.is_absolute() else REPO_ROOT / path


@lru_cache
def get_settings() -> Settings:
    return Settings()
