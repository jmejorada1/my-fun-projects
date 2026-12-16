import pytest

from conftest import BIGOTRY, LEAKY, STANDARD, headers, new_post, new_resource, new_user, unique


pytestmark = pytest.mark.contract


def assert_generic_conflict(response):
    assert response.status_code == 409
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert body["detail"] == "The request conflicts with an existing resource or constraint"
    assert not LEAKY.search(str(body))


def create(client, domain=BIGOTRY, **fields):
    name = unique()
    body = {"username": name, "email": f"{name}@example.com", **fields}
    return client.post("/dev/users", json=body, headers=headers(domain))


@pytest.mark.resources
def test_create_returns_201(client):
    response = create(client)

    assert response.status_code == 201
    assert response.json()["firstName"] is None


@pytest.mark.resources
def test_username_length_limit_is_64(client):
    assert create(client, username="u" * 64).status_code == 201

    response = create(client, username="u" * 65)

    assert response.status_code == 400
    assert response.json()["errors"] == {"username": "size must be between 0 and 64"}


@pytest.mark.resources
def test_invalid_email_is_400(client):
    response = create(client, email="not-an-email")

    assert response.status_code == 400
    assert response.json()["errors"] == {"email": "must be a well-formed email address"}


@pytest.mark.resources
def test_duplicate_username_is_409(client):
    user = new_user(client)

    response = create(client, username=user["username"])

    assert_generic_conflict(response)


@pytest.mark.resources
def test_same_username_is_allowed_in_other_domain(client):
    user = new_user(client, BIGOTRY)

    assert create(client, STANDARD, username=user["username"]).status_code == 201


@pytest.mark.resources
def test_find_by_username_is_domain_scoped(client):
    user = new_user(client)

    found = client.get(f"/dev/users/by-username/{user['username']}", headers=headers(BIGOTRY))
    other = client.get(f"/dev/users/by-username/{user['username']}", headers=headers(STANDARD))

    assert found.json()["id"] == user["id"]
    assert other.status_code == 404


@pytest.mark.resources
def test_get_and_list_are_domain_scoped(client):
    user = new_user(client)

    assert client.get(f"/dev/users/{user['id']}", headers=headers(BIGOTRY)).status_code == 200
    assert client.get(f"/dev/users/{user['id']}", headers=headers(STANDARD)).status_code == 404
    assert user["id"] in [u["id"] for u in client.get("/dev/users", headers=headers(BIGOTRY)).json()]
    assert user["id"] not in [u["id"] for u in client.get("/dev/users", headers=headers(STANDARD)).json()]


@pytest.mark.resources
def test_delete_user_without_posts_is_204(client):
    user = new_user(client)

    assert client.delete(f"/dev/users/{user['id']}", headers=headers(BIGOTRY)).status_code == 204
    assert client.get(f"/dev/users/{user['id']}", headers=headers(BIGOTRY)).status_code == 404


def test_delete_user_with_posts_is_409(client):
    user = new_user(client)
    new_post(client, user, new_resource(client))

    response = client.delete(f"/dev/users/{user['id']}", headers=headers(BIGOTRY))

    assert_generic_conflict(response)
    assert client.get(f"/dev/users/{user['id']}", headers=headers(BIGOTRY)).status_code == 200


@pytest.mark.resources
def test_delete_user_of_other_domain_is_404(client):
    user = new_user(client, BIGOTRY)

    assert client.delete(f"/dev/users/{user['id']}", headers=headers(STANDARD)).status_code == 404
    assert client.get(f"/dev/users/{user['id']}", headers=headers(BIGOTRY)).status_code == 200


@pytest.mark.resources
def test_unknown_json_fields_are_ignored(client):
    response = create(client, bogus="ignored", id=999999)

    assert response.status_code == 201
    assert response.json()["id"] != 999999
