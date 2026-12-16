from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import event, text

from app.models import Resource
from app.paging import PageRequest
from app.repositories import resources
from pg_fixtures import database_url, pytestmark, session_factory  # noqa: F401
from seeding import Seed, unique


@pytest.fixture
def session(session_factory):
    with session_factory() as session:
        yield session
        session.rollback()


@pytest.fixture
def seed(session):
    return Seed(session)


def page(sort=()):
    return PageRequest.from_query(None, None, sort, resources.SORTABLE)


def search(session, seed, category_id=None, text=None, sort=()):
    found, total = resources.search(session, seed.domain_id, category_id, text, page(sort))
    return [r.id for r in found], total


def test_search_is_a_case_insensitive_substring_on_display_name(session, seed):
    match = seed.resource("The Title Story")
    seed.resource("Other")

    assert search(session, seed, text="title") == ([match], 1)


def test_search_does_not_match_the_name(session, seed):
    seed.resource("Other", name="title-name")

    assert search(session, seed, text="title") == ([], 0)


@pytest.mark.parametrize(
    "literal,decoy,term",
    [("50% off", "500 off", "50%"), ("a_b", "axb", "a_b"), ("a\\b", "ab", "a\\b"), ("100%_\\", "100xyz", "100%_\\")],
)
def test_search_wildcards_and_backslash_are_literal(session, seed, literal, decoy, term):
    match = seed.resource(literal)
    seed.resource(decoy)

    assert search(session, seed, text=term)[0] == [match]


def test_category_filter_and_deleted_and_domain_scoping(session, seed):
    short = seed.category("short")
    in_short = seed.resource("a", category_id=short)
    seed.resource("b")
    gone = seed.resource("c", category_id=short)
    resources.soft_delete(session, session.get(Resource, gone))
    other = Seed(session)
    other.resource("a")

    assert search(session, seed, category_id=short) == ([in_short], 1)
    assert search(session, seed)[1] == 2


def test_default_order_is_by_id_and_sort_is_applied(session, seed):
    first = seed.resource("b")
    second = seed.resource("a")

    assert search(session, seed)[0] == [first, second]
    assert search(session, seed, sort=["displayName"])[0] == [second, first]
    assert search(session, seed, sort=["id,desc"])[0] == [second, first]


def test_every_sort_property_orders_by_its_own_column(session, seed):
    high = seed.category("short")
    low = seed.category_id
    # Each property's ascending order differs from every other property's order, ascending or descending
    rows = {  # key: (displayName, name, category, created day, updated day)
        "a": ("h", "n3", high, 2, 3),
        "b": ("e", "n2", low, 4, 1),
        "c": ("g", "n1", low, 1, 4),
        "d": ("f", "n4", high, 3, 2),
    }
    ids = {}
    for key, (display_name, name, category, created, updated) in rows.items():
        ids[key] = seed.resource(display_name, category_id=category, name=name)
        session.execute(
            text("UPDATE resource SET created_at = make_timestamptz(2026, 1, :c, 0, 0, 0), updated_at = make_timestamptz(2026, 1, :u, 0, 0, 0) WHERE id = :i"),
            {"c": created, "u": updated, "i": ids[key]},
        )
    expected = {
        "id": "abcd",
        "displayName": "bdca",
        "name": "cbad",
        "categoryId": "bcad",
        "createdAt": "cadb",
        "updatedAt": "bdac",
    }

    for sort, order in expected.items():
        assert search(session, seed, sort=[sort])[0] == [ids[k] for k in order], sort
    assert search(session, seed, sort=["name,desc"])[0] == [ids[k] for k in "dabc"]


def test_soft_delete_leaves_the_resources_posts_alone(session, seed):
    resource, user = seed.resource(), seed.user()
    post = seed.post(resource, user)

    resources.soft_delete(session, resources.find_active(session, resource, seed.domain_id))

    assert session.scalar(text("SELECT deleted_at FROM post WHERE id = :i"), {"i": post}) is None
    assert resources.post_counts(session, [resource], seed.domain_id) == {resource: 1}


def test_paging_applies_offset_and_limit(session, seed):
    ids = [seed.resource(f"r{n}") for n in range(3)]

    found, total = resources.search(session, seed.domain_id, None, None, PageRequest.from_query("1", "2", [], resources.SORTABLE))

    assert ([r.id for r in found], total) == (ids[2:], 3)


def test_find_active_respects_domain_and_soft_delete(session, seed):
    rid = seed.resource()
    other = Seed(session)

    assert resources.find_active(session, rid, seed.domain_id).id == rid
    assert resources.find_active(session, rid, other.domain_id) is None
    resources.soft_delete(session, resources.find_active(session, rid, seed.domain_id))
    assert resources.find_active(session, rid, seed.domain_id) is None


def test_counts_and_summaries_are_scoped_to_the_domain(session, seed):
    resource = seed.flagged_resource(seed.post_type("t"), [3])
    other = Seed(session)

    assert resources.post_counts(session, [resource], other.domain_id) == {}
    assert resources.flag_summaries(session, [resource], other.domain_id) == []
    assert resources.post_counts(session, [resource], seed.domain_id) == {resource: 1}


def test_post_counts_include_replies_and_skip_deleted_posts_and_other_resources(session, seed):
    user, resource, other = seed.user(), seed.resource(), seed.resource()
    parent = seed.post(resource, user)
    seed.post(resource, user)
    seed.post(resource, user, deleted=True)
    seed.post(other, user)
    session.execute(text("UPDATE post SET parent_post_id = :p WHERE resource_id = :r AND id <> :p AND deleted_at IS NULL"), {"p": parent, "r": resource})

    assert resources.post_counts(session, [resource, other], seed.domain_id) == {resource: 2, other: 1}
    assert resources.post_counts(session, [seed.resource()], seed.domain_id) == {}


def test_flag_summary_averages_counts_and_skips_deleted(session, seed):
    racism, sexism = seed.post_type("racism"), seed.post_type("sexism")
    user, resource, leaky = seed.user(), seed.resource(), seed.resource()
    post, deleted_post = seed.post(resource, user), seed.post(resource, user, deleted=True)
    seed.flag(post, racism, 4)
    seed.flag(seed.post(resource, user), racism, 1)
    seed.flag(post, sexism, 3, deleted=True)
    seed.flag(deleted_post, sexism, 5)
    seed.flag(seed.post(leaky, user), sexism, 5)

    rows = resources.flag_summaries(session, [resource], seed.domain_id)

    assert [(r.resource_id, r.post_type_name, r.average_score, r.flag_count) for r in rows] == [
        (resource, "racism", 2.5, 2)
    ]


def test_flag_summary_orders_types_by_id(session, seed):
    first, second = seed.post_type("first"), seed.post_type("second")
    resource, user = seed.resource(), seed.user()
    post = seed.post(resource, user)
    seed.flag(post, second, 1)
    seed.flag(post, first, 1)

    assert [r.post_type_name for r in resources.flag_summaries(session, [resource], seed.domain_id)] == ["first", "second"]


def test_a_page_issues_one_count_query_and_one_summary_query(session_factory):
    from app.domain import DomainRef
    from app.services import resources as service

    with session_factory() as session:
        seed = Seed(session)
        for n in range(3):
            seed.resource(f"r{n}")
        statements = []
        event.listen(session.get_bind(), "before_cursor_execute", lambda c, cur, stmt, *a: statements.append(stmt))

        service.list_page(session, DomainRef(seed.domain_id, "x"), None, None, page())

        counts = [s for s in statements if "GROUP BY posts.post.resource_id" in s]
        assert len(counts) == 2
        assert sum("posts.post_flag" in s for s in counts) == 1
        session.rollback()


def assert_utc_now(timestamp: str) -> None:
    assert timestamp.endswith("Z")
    parsed = datetime.fromisoformat(timestamp)
    assert abs(datetime.now(timezone.utc) - parsed) < timedelta(seconds=30)


def test_routes_serve_resources_end_to_end(session_factory, database_url):
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.domain import clear_domain_cache
    from app.main import create_api

    clear_domain_cache()
    client = TestClient(create_api(Settings(database_url=database_url, cors_allowed_origins=[], profiles=[]), session_factory))
    headers = {"X-Domain": "imdb/standard"}
    category = client.get("/resource-categories", headers=headers).json()[0]
    name = unique("e2e")

    created = client.post("/resources", json={"name": name, "displayName": name, "categoryId": category["id"]}, headers=headers)
    fetched = client.get(f"/resources/{created.json()['id']}", headers=headers).json()
    duplicate = client.post("/resources", json={"name": name, "displayName": name, "categoryId": category["id"]}, headers=headers)
    listed = client.get("/resources", params={"search": name}, headers=headers).json()
    deleted = client.delete(f"/resources/{created.json()['id']}", headers=headers)
    after = client.get(f"/resources/{created.json()['id']}", headers=headers)

    assert created.status_code == 201
    assert created.json()["category"] == category
    assert_utc_now(created.json()["createdAt"])
    assert created.json()["createdAt"] == created.json()["updatedAt"]
    assert (fetched["createdAt"], fetched["updatedAt"]) == (created.json()["createdAt"], created.json()["updatedAt"])
    assert created.json()["postCount"] == 0
    assert duplicate.status_code == 409
    assert [r["id"] for r in listed["content"]] == [created.json()["id"]]
    assert (deleted.status_code, after.status_code) == (204, 404)
    clear_domain_cache()
