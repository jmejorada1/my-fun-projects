import pytest
from sqlalchemy import text

from app.domain import DomainRef
from app.repositories import rankings
from app.services import rankings as service
from pg_fixtures import database_url, pytestmark, session_factory  # noqa: F401
from seeding import Seed


@pytest.fixture
def session(session_factory):
    with session_factory() as session:
        yield session
        session.rollback()


@pytest.fixture
def seed(session):
    return Seed(session)


def ranked(session, seed):
    return service.get_rankings(session, DomainRef(seed.domain_id, "x"))


def test_every_post_type_appears_once_in_id_order_and_empty_ones_have_no_resources(session, seed):
    first, second = seed.post_type("a"), seed.post_type("b")
    seed.flagged_resource(second, [3])

    result = ranked(session, seed)

    assert [r.post_type.id for r in result] == [first, second]
    assert [len(r.resources) for r in result] == [0, 1]


def test_top_five_by_average_then_flag_count(session, seed):
    type_id = seed.post_type("loved")
    first = seed.flagged_resource(type_id, [5])
    later_with_more_flags = seed.flagged_resource(type_id, [5, 5])
    lower = [seed.flagged_resource(type_id, [s]) for s in (4, 3, 2, 1, 0)]

    entries = ranked(session, seed)[0].resources

    assert [e.resource.id for e in entries] == [later_with_more_flags, first, *lower[:3]]
    assert [e.flag_count for e in entries] == [2, 1, 1, 1, 1]
    assert [e.average_score for e in entries] == [5.0, 5.0, 4.0, 3.0, 2.0]


def test_average_is_fractional(session, seed):
    type_id = seed.post_type("t")
    seed.flagged_resource(type_id, [4, 1])

    entry = ranked(session, seed)[0].resources[0]

    assert (entry.average_score, entry.flag_count) == (2.5, 2)


def test_deleted_posts_flags_and_resources_are_not_ranked(session, seed):
    type_id, user = seed.post_type("t"), seed.user()
    control = seed.flagged_resource(type_id, [1])
    deleted_post, deleted_flag, deleted_resource = seed.resource(), seed.resource(), seed.resource()
    seed.flag(seed.post(deleted_post, user, deleted=True), type_id, 5)
    seed.flag(seed.post(deleted_flag, user), type_id, 5, deleted=True)
    seed.flag(seed.post(deleted_resource, user), type_id, 5)
    session.execute(text("UPDATE resource SET deleted_at = now() WHERE id = :i"), {"i": deleted_resource})

    ids = [e.resource.id for e in ranked(session, seed)[0].resources]

    assert ids == [control]


def test_other_domains_flags_do_not_appear(session, seed):
    seed.post_type("t")
    other = Seed(session)
    other.flagged_resource(other.post_type("t"), [5])

    assert ranked(session, seed)[0].resources == []
    assert len(rankings.top_ranked_by_post_type(session, other.domain_id)) == 1
