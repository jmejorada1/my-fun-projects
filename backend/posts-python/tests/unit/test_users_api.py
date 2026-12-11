from datetime import datetime, timezone

import pytest

from app.config import Settings
from app.main import create_api
from app.models import AppUser
from app.repositories import users
from fastapi.testclient import TestClient
from support import FakeSessionFactory, fake_domain, make_client, settings

HEADERS = {"X-Domain": "imdb/bigotry"}
NOW = datetime(2026, 12, 10, 12, 0, tzinfo=timezone.utc)


def make_user(user_id=3, username="ann"):
    return AppUser(
        id=user_id, domain_id=1, username=username, email=f"{username}@example.com", first_name=None, last_name="L",
        created_at=NOW, updated_at=NOW,
    )


@pytest.fixture(autouse=True)
def fakes(monkeypatch):
    fake_domain(monkeypatch)


@pytest.fixture
def client():
    return make_client()


@pytest.fixture
def saved(monkeypatch):
    calls = []

    def save(session, user):
        user.id, user.created_at, user.updated_at = 3, NOW, NOW
        calls.append(user)
        return user

    monkeypatch.setattr(users, "save", save)
    return calls


def body(**fields):
    return {"username": "ann", "email": "ann@example.com", **fields}


def test_create_returns_201_without_the_data_field(client, saved):
    response = client.post("/dev/users", json=body(lastName="L", data={"k": 1}), headers=HEADERS)

    assert response.status_code == 201
    assert response.json() == {
        "id": 3, "username": "ann", "email": "ann@example.com", "firstName": None, "lastName": "L",
        "createdAt": "2026-12-10T12:00:00Z", "updatedAt": "2026-12-10T12:00:00Z",
    }
    assert saved[0].domain_id == 1 and saved[0].data == {"k": 1}


def test_bad_email_says_it_must_be_well_formed(client, saved):
    response = client.post("/dev/users", json=body(email="not-an-email"), headers=HEADERS)

    assert response.status_code == 400
    assert response.json()["errors"] == {"email": "must be a well-formed email address"}


@pytest.mark.parametrize(
    "fields,errors",
    [
        ({"email": ""}, {"email": "must not be blank"}),
        ({"username": "u" * 65}, {"username": "size must be between 0 and 64"}),
        ({"firstName": "f" * 129}, {"firstName": "size must be between 0 and 128"}),
        ({"lastName": "l" * 129}, {"lastName": "size must be between 0 and 128"}),
        ({"email": "a" * 250 + "@b.com"}, {"email": "size must be between 0 and 255"}),
    ],
)
def test_validation_messages_match_java(client, saved, fields, errors):
    response = client.post("/dev/users", json=body(**fields), headers=HEADERS)

    assert response.status_code == 400
    assert response.json()["errors"] == errors


def test_boundary_values_are_accepted(client, saved):
    fields = body(username="u" * 64, email="a" * 249 + "@b.com", firstName="f" * 128, lastName="l" * 128)

    assert client.post("/dev/users", json=fields, headers=HEADERS).status_code == 201


def test_an_email_without_a_dotted_domain_is_accepted_like_hibernate(client, saved):
    assert client.post("/dev/users", json=body(email="a@b"), headers=HEADERS).status_code == 201


def test_list_is_returned_in_repository_order(client, monkeypatch):
    monkeypatch.setattr(users, "list_users", lambda s, d: [make_user(1, "a"), make_user(2, "b")] if d == 1 else [])

    assert [u["id"] for u in client.get("/dev/users", headers=HEADERS).json()] == [1, 2]


def test_get_by_id_and_missing_id(client, monkeypatch):
    monkeypatch.setattr(users, "get_user", lambda s, i, d: make_user() if (i, d) == (3, 1) else None)

    assert client.get("/dev/users/3", headers=HEADERS).json()["username"] == "ann"
    missing = client.get("/dev/users/4", headers=HEADERS)
    assert missing.status_code == 404
    assert missing.json()["detail"] == "AppUser 4 not found"


def test_by_username_is_found_or_404_with_javas_message(client, monkeypatch):
    monkeypatch.setattr(users, "find_by_username", lambda s, n, d: make_user() if (n, d) == ("ann", 1) else None)

    assert client.get("/dev/users/by-username/ann", headers=HEADERS).json()["id"] == 3
    missing = client.get("/dev/users/by-username/bob", headers=HEADERS)
    assert missing.status_code == 404
    assert missing.json()["detail"] == "AppUser with username 'bob' not found"


def test_delete_returns_204_or_404(client, monkeypatch):
    deleted = []
    monkeypatch.setattr(users, "get_user", lambda s, i, d: make_user() if i == 3 else None)
    monkeypatch.setattr(users, "delete", lambda s, u: deleted.append(u))

    assert client.delete("/dev/users/3", headers=HEADERS).status_code == 204
    assert client.delete("/dev/users/4", headers=HEADERS).status_code == 404
    assert len(deleted) == 1


def test_the_routes_do_not_exist_under_the_prod_profile():
    client = TestClient(create_api(settings(profiles=["prod"]), FakeSessionFactory()), raise_server_exceptions=False)

    assert client.post("/dev/users", json=body(), headers=HEADERS).status_code == 404
    assert client.get("/dev/users", headers=HEADERS).status_code == 404


def test_other_profiles_keep_the_routes(monkeypatch):
    monkeypatch.setattr(users, "list_users", lambda s, d: [])
    client = TestClient(create_api(settings(profiles=["dev", "local"]), FakeSessionFactory()))

    assert client.get("/dev/users", headers=HEADERS).status_code == 200
