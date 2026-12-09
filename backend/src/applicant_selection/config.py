from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# backend/src/applicant_selection/config.py -> repo root
REPO_ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    """Runtime configuration. Environment variables override the repo-root .env file."""

    model_config = SettingsConfigDict(env_file=REPO_ROOT_ENV, extra="ignore")

    database_url: str
    test_database_url: str


@lru_cache
def get_settings() -> Settings:
    return Settings()
