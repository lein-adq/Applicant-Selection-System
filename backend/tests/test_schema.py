from datetime import UTC, datetime

import pytest
from sqlalchemy import inspect, text
from sqlalchemy.exc import DBAPIError, IntegrityError

from applicant_selection.audit import record_audit
from applicant_selection.db.models import Applicant, JobPosition
from tests.factories import make_user

EXPECTED = {
    "users",
    "job_positions",
    "position_code_counters",
    "applicants",
    "evaluations",
    "scores",
    "selections",
    "jobs",
    "audit_log",
    "alembic_version",
}


def test_all_tables_exist(engine):
    assert set(inspect(engine).get_table_names()) == EXPECTED


def test_position_defaults(db):
    user = make_user(db)
    pos = JobPosition(
        code="ENG-2026-001",
        area="ENG",
        title="T",
        description="D",
        headcount=1,
        creator_id=user.id,
        contact_user_id=user.id,
    )
    db.add(pos)
    db.flush()
    db.refresh(pos)
    assert pos.threshold == 70
    assert pos.weights == {"cv": 30, "technical": 50, "psychometric": 20}


def test_unknown_status_rejected(db):
    db.add(Applicant(gmail_message_id="m1", status="bogus", received_at=datetime.now(UTC)))
    with pytest.raises(IntegrityError):
        db.flush()


def test_audit_log_rejects_update_and_delete(db):
    entry = record_audit(db, actor="system", action="test", entity="x", entity_id="1")
    db.commit()
    with pytest.raises(DBAPIError, match="audit_log is append-only"):
        db.execute(text("update audit_log set action='y' where id=:i"), {"i": entry.id})
    db.rollback()
    with pytest.raises(DBAPIError, match="audit_log is append-only"):
        db.execute(text("delete from audit_log where id=:i"), {"i": entry.id})


def test_applicants_reject_hard_delete(db):
    a = Applicant(gmail_message_id="m1", status="received", received_at=datetime.now(UTC))
    db.add(a)
    db.commit()
    with pytest.raises(DBAPIError, match="hard deletes are not allowed on applicants"):
        db.execute(text("delete from applicants where id=:i"), {"i": a.id})
