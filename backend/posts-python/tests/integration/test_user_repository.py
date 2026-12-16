from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.models import AppUser
from app.repositories import users
from pg_fixtures import database_url, pytestmark, session_factory  # noqa: F401
from seeding import Seed, unique


def assert_utc_now(timestamp: str) -> None:
    assert timestamp.endswith("Z")
    assert abs(datetime.now(timezone.utc) - datetime.fromisoformat(timestamp)) < timedelta(seconds=30)


@pytest.fixture
def session(session_factory):
    with session_factory() as session:
        yield session
        session.rollback()


@pytest.fixture
def seed(session):
    return Seed(session)


def new_user(seed, username=None, email=None):
    name = username or unique("u")
    return users.save(seed.session, AppUser(domain_id=seed.domain_id, username=name, email=email or f"{name}@example.com"))


def test_save_assigns_id_and_one_utc_timestamp_for_both_columns(seed):
    before = datetime.now(timezone.utc)

    user = new_user(seed)

    after = datetime.now(timezone.utc)
    assert user.id is not None
    assert user.created_at == user.updated_at
    assert before <= user.created_at <= after
    assert user.created_at.utcoffset() == timedelta(0)


def test_connections_use_the_utc_time_zone(session):
    assert session.scalar(text("SHOW timezone")) == "UTC"


def test_list_is_ordered_by_id_and_scoped_to_the_domain(session, seed):
    first, second = new_user(seed), new_user(seed)
    new_user(Seed(session))

    assert [u.id for u in users.list_users(session, seed.domain_id)] == [first.id, second.id]


def test_get_and_find_by_username_are_domain_scoped(session, seed):
    user = new_user(seed)
    other = Seed(session)

    assert users.get_user(session, user.id, seed.domain_id).id == user.id
    assert users.get_user(session, user.id, other.domain_id) is None
    assert users.find_by_username(session, user.username, seed.domain_id).id == user.id
    assert users.find_by_username(session, user.username, other.domain_id) is None


def test_duplicate_username_violates_the_constraint(seed):
    user = new_user(seed)

    with pytest.raises(IntegrityError):
        new_user(seed, username=user.username)


def test_duplicate_email_violates_the_constraint_only_within_a_domain(session, seed):
    user = new_user(seed)

    assert new_user(Seed(session), email=user.email).id != user.id
    with pytest.raises(IntegrityError):
        new_user(seed, email=user.email)


def test_same_username_is_allowed_in_another_domain(session, seed):
    user = new_user(seed)

    assert new_user(Seed(session), username=user.username).id != user.id


def test_delete_removes_the_user(session, seed):
    user = new_user(seed)

    users.delete(session, user)

    assert users.get_user(session, user.id, seed.domain_id) is None


def test_delete_of_a_user_with_posts_violates_the_foreign_key(session, seed):
    user = new_user(seed)
    seed.post(seed.resource(), user.id)

    with pytest.raises(IntegrityError):
        users.delete(session, user)


def test_delete_of_a_user_with_posts_is_a_409_and_keeps_the_user(session_factory, database_url):
    from fastapi.testclient import TestClient

    from app.config import Settings
    from app.domain import clear_domain_cache
    from app.main import create_api

    with session_factory() as setup:
        seed = Seed(setup)
        resource_id = seed.resource()
        setup.commit()
    clear_domain_cache()
    client = TestClient(create_api(Settings(database_url=database_url, cors_allowed_origins=[], profiles=[]), session_factory))
    headers = {"X-Domain": seed.domain_name}
    name = unique("e2e")
    created = client.post("/dev/users", json={"username": name, "email": f"{name}@example.com"}, headers=headers).json()
    with session_factory() as setup:
        seed.session = setup
        seed.post(resource_id, created["id"])
        setup.commit()

    response = client.delete(f"/dev/users/{created['id']}", headers=headers)

    assert response.status_code == 409
    assert response.json()["detail"] == "The request conflicts with an existing resource or constraint"
    assert client.get(f"/dev/users/{created['id']}", headers=headers).status_code == 200
    assert_utc_now(created["createdAt"])
    clear_domain_cache()
