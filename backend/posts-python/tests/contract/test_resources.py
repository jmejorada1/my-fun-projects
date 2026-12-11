import pytest

from conftest import (
    BIGOTRY,
    STANDARD,
    add_flag,
    category_id,
    headers,
    new_post,
    new_reply,
    new_resource,
    new_user,
    post_type_id,
    unique,
)


pytestmark = pytest.mark.contract


def create(client, domain=BIGOTRY, **fields):
    body = {"name": unique(), "displayName": "Title", "categoryId": category_id(client, domain), **fields}
    return client.post("/resources", json=body, headers=headers(domain))


@pytest.mark.resources
def test_create_returns_201_with_zero_counts(client):
    response = create(client)

    assert response.status_code == 201
    body = response.json()
    assert body["postCount"] == 0
    assert body["flagSummary"] == []
    assert body["category"]["name"] == "movie"


@pytest.mark.resources
def test_name_length_limit_is_32(client):
    assert create(client, name="n" * 32).status_code == 201

    too_long = create(client, name="n" * 33)

    assert too_long.status_code == 400
    assert too_long.json()["errors"] == {"name": "size must be between 0 and 32"}


@pytest.mark.resources
def test_blank_display_name_is_400(client):
    response = create(client, displayName=" ")

    assert response.status_code == 400
    assert response.json()["errors"] == {"displayName": "must not be blank"}


@pytest.mark.resources
def test_display_name_length_limit_is_512(client):
    assert create(client, displayName="d" * 512).status_code == 201
    too_long = create(client, displayName="d" * 513)

    assert too_long.status_code == 400
    assert too_long.json()["errors"] == {"displayName": "size must be between 0 and 512"}


@pytest.mark.resources
def test_missing_category_is_400(client):
    response = client.post("/resources", json={"name": unique(), "displayName": "x"}, headers=headers(BIGOTRY))

    assert response.status_code == 400
    assert response.json()["errors"] == {"categoryId": "must not be null"}


@pytest.mark.resources
def test_category_from_other_domain_is_404(client):
    other = category_id(client, STANDARD)

    name = unique()

    assert create(client, BIGOTRY, name=name, categoryId=other).status_code == 404
    found = client.get("/resources", params={"search": "Title"}, headers=headers(BIGOTRY)).json()
    assert name not in [r["name"] for r in found["content"]]


@pytest.mark.resources
def test_duplicate_name_in_same_domain_is_409(client):
    first = new_resource(client)

    response = create(client, name=first["name"])

    assert response.status_code == 409
    assert response.json()["detail"] == "The request conflicts with an existing resource or constraint"


@pytest.mark.resources
def test_search_is_case_insensitive_partial_match_on_display_name(client):
    token = unique("zq")
    resource = new_resource(client, displayName=f"The {token}-abc story")

    found = client.get(f"/resources?search={token.upper()}", headers=headers(BIGOTRY)).json()["content"]

    assert [r["id"] for r in found] == [resource["id"]]


@pytest.mark.resources
def test_search_does_not_match_the_name(client):
    token = unique("nm")
    new_resource(client, name=token, displayName="Unrelated title")

    found = client.get("/resources", params={"search": token}, headers=headers(BIGOTRY)).json()

    assert found["content"] == []


@pytest.mark.resources
def test_search_percent_is_a_literal(client):
    token = unique("pc")
    literal = new_resource(client, displayName=f"{token} 50% off")
    new_resource(client, displayName=f"{token} 500 off")

    found = client.get("/resources", params={"search": f"{token} 50%"}, headers=headers(BIGOTRY)).json()["content"]

    assert [r["id"] for r in found] == [literal["id"]]


@pytest.mark.resources
def test_search_underscore_is_a_literal(client):
    token = unique("us")
    literal = new_resource(client, displayName=f"{token}a_b")
    new_resource(client, displayName=f"{token}axb")

    found = client.get("/resources", params={"search": f"{token}a_b"}, headers=headers(BIGOTRY)).json()["content"]

    assert [r["id"] for r in found] == [literal["id"]]


@pytest.mark.resources
def test_category_filter_returns_only_that_category(client):
    short = new_resource(client, categoryId=category_id(client, BIGOTRY, "short"))
    new_resource(client)

    found = client.get(
        "/resources", params={"categoryId": short["category"]["id"], "size": 100}, headers=headers(BIGOTRY)
    ).json()["content"]

    assert short["id"] in [r["id"] for r in found]
    assert {r["category"]["name"] for r in found} == {"short"}


def test_counts_include_replies_and_skip_deleted_posts(client):
    user = new_user(client)
    resource = new_resource(client)
    racism = post_type_id(client, BIGOTRY, "racism")
    sexism = post_type_id(client, BIGOTRY, "sexism")
    post = new_post(client, user, resource, postTypeId=racism, score=4)["post"]
    reply = new_reply(client, user, post["id"])
    add_flag(client, user, reply["id"], sexism, 2)
    doomed = new_post(client, user, resource, postTypeId=racism, score=0)["post"]
    client.delete(f"/posts/{doomed['id']}", headers=headers(BIGOTRY, user["id"]))

    body = client.get(f"/resources/{resource['id']}", headers=headers(BIGOTRY)).json()

    assert body["postCount"] == 2
    summary = {e["postTypeName"]: e for e in body["flagSummary"]}
    assert summary["racism"] == {"postTypeName": "racism", "averageScore": 4.0, "flagCount": 1}
    assert summary["sexism"]["flagCount"] == 1


@pytest.mark.resources
def test_delete_hides_the_resource(client):
    resource = new_resource(client)

    assert client.delete(f"/resources/{resource['id']}", headers=headers(BIGOTRY)).status_code == 204
    assert client.get(f"/resources/{resource['id']}", headers=headers(BIGOTRY)).status_code == 404
    listed = client.get("/resources", params={"search": resource["displayName"]}, headers=headers(BIGOTRY)).json()
    assert listed["content"] == []


@pytest.mark.resources
def test_resource_of_other_domain_is_404_for_get_and_delete(client):
    resource = new_resource(client, BIGOTRY)

    assert client.get(f"/resources/{resource['id']}", headers=headers(STANDARD)).status_code == 404
    assert client.delete(f"/resources/{resource['id']}", headers=headers(STANDARD)).status_code == 404
    assert client.get(f"/resources/{resource['id']}", headers=headers(BIGOTRY)).status_code == 200


@pytest.mark.resources
def test_list_is_scoped_to_the_domain(client):
    resource = new_resource(client, BIGOTRY)

    found = client.get("/resources", params={"search": resource["displayName"]}, headers=headers(STANDARD)).json()

    assert found["content"] == []
