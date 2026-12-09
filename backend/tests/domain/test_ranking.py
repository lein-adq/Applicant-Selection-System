from datetime import UTC, datetime, timedelta

from applicant_selection.domain.ranking import rank_position
from tests.factories import LOW_SUBS, make_applicant, make_position, make_scored_applicant


def test_rank_orders_by_total_then_arrival(db):
    p = make_position(db)
    t0 = datetime(2026, 12, 9, 9, tzinfo=UTC)
    eighty = {"cv": 80, "technical": 80, "psychometric": 80}
    make_scored_applicant(db, p, name="Late", received_at=t0 + timedelta(hours=2))
    make_scored_applicant(db, p, name="Early", subs=eighty, received_at=t0)
    make_scored_applicant(db, p, name="Later", subs=eighty, received_at=t0 + timedelta(hours=1))
    make_scored_applicant(db, p, name="Low", subs=LOW_SUBS, received_at=t0)  # discarded
    ranking = rank_position(db, p.id)
    assert [(r.rank, r.name) for r in ranking] == [(1, "Late"), (2, "Early"), (3, "Later")]
    assert ranking[0].sub_scores == {"cv": 90, "technical": 90, "psychometric": 90}


def test_rank_excludes_other_positions_and_unscored(db):
    p, other = make_position(db), make_position(db)
    make_scored_applicant(db, other, name="Elsewhere")
    make_applicant(db, p, name="Pending")
    assert rank_position(db, p.id) == []
