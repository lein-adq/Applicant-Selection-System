from types import SimpleNamespace

import pytest
from sqlalchemy import text

from applicant_selection.ingestion.ingest import ingest_email
from applicant_selection.queue.postgres import PostgresJobQueue
from tests.factories import make_position
from tests.fakes import InMemoryStorage

PDF = b"%PDF-1.7 synthetic"
FULL = {"cv.pdf": PDF, "tecnico.pdf": PDF, "psicotecnico.pdf": PDF}


@pytest.fixture
def env(db, session_factory):
    return SimpleNamespace(
        storage=InMemoryStorage(),
        queue=PostgresJobQueue(session_factory),
        position=make_position(db),
    )


def ingest(db, env, email):
    return ingest_email(db, email, storage=env.storage, queue=env.queue)


def jobs(db):
    return db.execute(text("select type, payload->>'applicant_id' from jobs")).all()
