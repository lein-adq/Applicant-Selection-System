from datetime import UTC, datetime

import pytest
from sqlalchemy import select

from applicant_selection.db.models import AuditEntry
from applicant_selection.domain.positions import create_position, update_position_settings
from applicant_selection.domain.scoring import DEFAULT_WEIGHTS
from tests.factories import make_position, make_user

NOW = datetime(2026, 12, 9, tzinfo=UTC)


def _create(db, user, **overrides):
    args = {"area": "ENG", "title": "T", "description": "D", "headcount": 1, "creator_id": user.id}
    return create_position(db, **(args | overrides))


def test_codes_increment_per_area_and_year(db):
    u = make_user(db)
    codes = [_create(db, u, area="eng", now=NOW).code for _ in range(2)]
    other = _create(db, u, area="OPS", now=NOW)
    next_year = _create(db, u, now=datetime(2027, 1, 2, tzinfo=UTC))
    assert codes == ["ENG-2026-001", "ENG-2026-002"]
    assert other.code == "OPS-2026-001"
    assert next_year.code == "ENG-2027-001"


def test_new_position_defaults_and_contact(db):
    u = make_user(db)
    p = _create(db, u, headcount=3, now=NOW)
    assert (p.threshold, p.weights, p.contact_user_id) == (70, DEFAULT_WEIGHTS.as_dict(), u.id)


@pytest.mark.parametrize(
    "overrides, msg",
    [
        ({"area": "E"}, "area must be 2 to 5 letters"),
        ({"area": "ENG1"}, "area must be 2 to 5 letters"),
        ({"headcount": 0}, "headcount must be at least 1"),
        ({"title": "  "}, "title is required"),
    ],
)
def test_create_position_validation(db, overrides, msg):
    u = make_user(db)
    with pytest.raises(ValueError, match=msg):
        _create(db, u, **overrides)


def test_update_settings_audits_changed_fields(db):
    u = make_user(db)
    p = make_position(db, u)
    update_position_settings(db, p.id, actor_id=u.id, threshold=75)
    entry = db.scalars(
        select(AuditEntry).where(AuditEntry.action == "position.settings_updated")
    ).one()
    assert (entry.before, entry.after) == ({"threshold": 70}, {"threshold": 75})


def test_update_settings_rejects_bad_threshold(db):
    u = make_user(db)
    p = make_position(db, u)
    with pytest.raises(ValueError, match="threshold must be between 0 and 100"):
        update_position_settings(db, p.id, actor_id=u.id, threshold=101)
