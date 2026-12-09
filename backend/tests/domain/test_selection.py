import threading

import pytest

from applicant_selection.domain.selection import (
    AlreadySelectedError,
    HeadcountReachedError,
    NotSelectableError,
    select_applicant,
)
from tests.factories import LOW_SUBS, make_position, make_scored_applicant


def test_select_ranked_applicant(db):
    p = make_position(db, headcount=1)
    a = make_scored_applicant(db, p)
    s = select_applicant(db, applicant_id=a.id, selected_by=p.creator_id)
    assert (s.position_id, a.status) == (p.id, "selected")


def test_discarded_cannot_be_selected(db):
    p = make_position(db)
    a = make_scored_applicant(db, p, subs=LOW_SUBS)
    with pytest.raises(NotSelectableError):
        select_applicant(db, applicant_id=a.id, selected_by=p.creator_id)


def test_selecting_twice_raises(db):
    p = make_position(db)
    a = make_scored_applicant(db, p)
    select_applicant(db, applicant_id=a.id, selected_by=p.creator_id)
    with pytest.raises(AlreadySelectedError):
        select_applicant(db, applicant_id=a.id, selected_by=p.creator_id)


def test_headcount_cap(db):
    p = make_position(db, headcount=1)
    a, b = make_scored_applicant(db, p), make_scored_applicant(db, p)
    select_applicant(db, applicant_id=a.id, selected_by=p.creator_id)
    with pytest.raises(HeadcountReachedError):
        select_applicant(db, applicant_id=b.id, selected_by=p.creator_id)


def test_concurrent_selection_respects_cap(db, session_factory):  # Review Focus 4
    p = make_position(db, headcount=1)
    ids = [make_scored_applicant(db, p).id for _ in range(2)]
    creator = p.creator_id  # read before commit expires it; threads must not touch `db`
    db.commit()
    start, results = threading.Barrier(2), []
    # Both threads hold their uncommitted selection until the other has also selected.
    # Without a lock both get here and both commit; with the position lock the second
    # thread blocks inside select_applicant, this wait times out, and the first commits.
    before_commit = threading.Barrier(2, timeout=1)

    def attempt(aid):
        with session_factory() as s:
            start.wait()
            try:
                select_applicant(s, applicant_id=aid, selected_by=creator)
                try:
                    before_commit.wait()
                except threading.BrokenBarrierError:
                    pass
                s.commit()
                results.append("ok")
            except HeadcountReachedError:
                s.rollback()
                results.append("full")

    threads = [threading.Thread(target=attempt, args=(i,)) for i in ids]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert sorted(results) == ["full", "ok"]
