import pytest

from conftest import (
    BIGOTRY,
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
from shapes import assert_shape, differences, shape_of


pytestmark = pytest.mark.contract


def failure_message(name: str, body) -> str:
    with pytest.raises(AssertionError) as caught:
        assert_shape(name, body)
    return str(caught.value)


@pytest.fixture
def recorded(tmp_path, monkeypatch):
    import shapes

    monkeypatch.setattr(shapes, "FIXTURES_DIR", tmp_path)
    monkeypatch.delenv("CONTRACT_RECORD", raising=False)
    monkeypatch.setenv("CONTRACT_BACKEND", "java")
    return tmp_path


def record(monkeypatch, name, body):
    monkeypatch.setenv("CONTRACT_RECORD", "1")
    assert_shape(name, body)
    monkeypatch.delenv("CONTRACT_RECORD")


def test_shape_of_reduces_values_to_types():
    body = {"a": 1, "b": "x", "c": None, "d": True, "e": 1.5, "f": [{"g": 1}, {"g": 2}], "h": []}

    assert shape_of(body) == {"a": "number", "b": "string", "c": "null", "d": "boolean", "e": "number",
                              "f": [{"g": "number"}], "h": []}


def test_matching_shape_passes(recorded, monkeypatch):
    record(monkeypatch, "same", {"a": 1, "items": [{"b": "x"}]})

    assert_shape("same", {"a": 7, "items": [{"b": "y"}, {"b": "z"}]})


def test_missing_key_is_reported(recorded, monkeypatch):
    record(monkeypatch, "keys", {"a": 1, "b": 2})

    assert "$.b: missing key" in failure_message("keys", {"a": 1})


def test_extra_key_is_reported(recorded, monkeypatch):
    record(monkeypatch, "keys", {"a": 1})

    assert "$.b: unexpected key" in failure_message("keys", {"a": 1, "b": 2})


def test_type_change_is_reported(recorded, monkeypatch):
    record(monkeypatch, "types", {"a": 1})

    assert "$.a: expected number, got string" in failure_message("types", {"a": "1"})


def test_null_versus_value_is_reported(recorded, monkeypatch):
    record(monkeypatch, "nulls", {"a": None})

    assert "$.a: expected null, got string" in failure_message("nulls", {"a": "x"})


def test_empty_array_against_filled_array_is_reported(recorded, monkeypatch):
    record(monkeypatch, "arrays", {"items": [{"a": 1}]})

    assert "$.items: array is empty in the body only" in failure_message("arrays", {"items": []})


def test_filled_array_against_empty_fixture_is_reported(recorded, monkeypatch):
    record(monkeypatch, "arrays", {"items": []})

    assert "$.items: array is empty in the fixture only" in failure_message("arrays", {"items": [{"a": 1}]})


def test_array_element_differences_carry_their_path():
    problems = differences({"items": [{"a": "number"}]}, {"items": [{"a": "string"}]}, "$")

    assert problems == ["$.items[0].a: expected number, got string"]


def test_missing_fixture_is_reported(recorded):
    assert "no fixture nope.json" in failure_message("nope", {})


def test_record_mode_writes_the_fixture(recorded, monkeypatch):
    record(monkeypatch, "written", {"a": 1})

    assert (recorded / "written.json").exists()


def test_record_mode_refuses_other_backends(recorded, monkeypatch):
    monkeypatch.setenv("CONTRACT_RECORD", "1")
    monkeypatch.setenv("CONTRACT_BACKEND", "python")

    assert "only recorded from the Java backend" in failure_message("x", {})


@pytest.fixture
def scenario(client):
    user = new_user(client)
    resource = new_resource(client)
    type_id = post_type_id(client, BIGOTRY, "racism")
    post = new_post(client, user, resource, postTypeId=type_id, score=3)["post"]
    reply = new_reply(client, user, post["id"])
    add_flag(client, user, reply["id"], type_id, 1)
    return {"user": user, "resource": resource, "post": post, "type_id": type_id}


def test_page_of_resources_shape(client, scenario):
    page = client.get(
        "/resources", params={"size": 1, "search": scenario["resource"]["displayName"]}, headers=headers(BIGOTRY)
    ).json()

    assert_shape("page-resources", page)


def test_page_of_posts_shape(client, scenario):
    page = client.get(f"/resources/{scenario['resource']['id']}/posts", headers=headers(BIGOTRY)).json()

    assert_shape("page-posts", page)


def test_post_create_shape(client, scenario):
    created = new_post(client, scenario["user"], scenario["resource"], postTypeId=scenario["type_id"], score=2)

    assert_shape("post-create", created)


def test_post_single_shape(client, scenario):
    body = client.get(f"/posts/{scenario['post']['id']}", headers=headers(BIGOTRY)).json()

    assert_shape("post-single", body)


def test_resource_single_shape(client, scenario):
    body = client.get(f"/resources/{scenario['resource']['id']}", headers=headers(BIGOTRY)).json()

    assert_shape("resource-single", body)


def test_rankings_shape(client, scenario):
    assert_shape("rankings", client.get("/rankings", headers=headers(BIGOTRY)).json())


def test_problem_404_shape(client):
    assert_shape("problem-404", client.get("/posts/999999999", headers=headers(BIGOTRY)).json())


def test_problem_400_validation_shape(client, scenario):
    response = client.post(
        "/posts",
        json={"username": scenario["user"]["username"], "resourceId": scenario["resource"]["id"], "bodyText": ""},
        headers=headers(BIGOTRY),
    )

    assert_shape("problem-400-validation", response.json())


@pytest.mark.lookups
def test_problem_400_header_shape(client):
    assert_shape("problem-400-header", client.get("/post-types").json())


def test_problem_403_shape(client, scenario):
    other = new_user(client)
    response = client.patch(
        f"/posts/{scenario['post']['id']}", json={"userId": other["id"], "bodyText": "x"}, headers=headers(BIGOTRY)
    )

    assert_shape("problem-403", response.json())


def test_problem_409_shape(client, scenario):
    resource = scenario["resource"]
    body = {"name": resource["name"], "displayName": "x", "categoryId": category_id(client)}

    assert_shape("problem-409", client.post("/resources", json=body, headers=headers(BIGOTRY)).json())


@pytest.mark.resources
def test_user_shape(client):
    name = unique()
    created = client.post("/dev/users", json={"username": name, "email": f"{name}@example.com"},
                          headers=headers(BIGOTRY))

    assert_shape("user", created.json())


@pytest.mark.lookups
def test_lookup_domains_shape(client):
    assert_shape("lookup-domains", client.get("/domains").json())


@pytest.mark.lookups
def test_lookup_categories_shape(client):
    assert_shape("lookup-categories", client.get("/resource-categories", headers=headers(BIGOTRY)).json())


@pytest.mark.lookups
def test_lookup_post_types_shape(client):
    assert_shape("lookup-post-types", client.get("/post-types", headers=headers(BIGOTRY)).json())
