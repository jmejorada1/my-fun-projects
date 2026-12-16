import pytest

from conftest import ALLOWED_ORIGIN, BIGOTRY, LEAKY, STANDARD, headers, new_post, new_resource, new_user


pytestmark = pytest.mark.contract

PROBLEM_KEYS = {"title", "status", "detail", "instance"}


def assert_problem(response, status: int) -> dict:
    assert response.status_code == status, response.text
    assert response.headers["content-type"].startswith("application/problem+json")
    body = response.json()
    assert PROBLEM_KEYS <= body.keys()
    assert body["status"] == status
    if "errors" not in body:
        assert "type" not in body
    return body


@pytest.mark.lookups
def test_missing_domain_header_is_400(client):
    body = assert_problem(client.get("/post-types"), 400)

    assert body["detail"] == "Required header 'X-Domain' is not present."


@pytest.mark.lookups
def test_blank_domain_header_is_400(client):
    # httpx refuses whitespace-only header values, so this sends an empty one
    assert_problem(client.get("/post-types", headers={"X-Domain": ""}), 400)


@pytest.mark.lookups
def test_unknown_domain_is_404_naming_the_domain(client):
    body = assert_problem(client.get("/post-types", headers={"X-Domain": "nope"}), 404)

    assert "nope" in body["detail"]


@pytest.mark.lookups
def test_domain_endpoints_need_no_domain_header(client):
    first = client.get("/domains")

    assert first.status_code == 200
    assert client.get(f"/domains/{first.json()[0]['id']}").status_code == 200


def test_not_found_is_a_problem_with_the_request_path(client):
    body = assert_problem(client.get("/posts/999999999", headers=headers(BIGOTRY)), 404)

    assert body["instance"] == "/posts/999999999"
    assert body["detail"] == "Post 999999999 not found"


def test_forbidden_is_a_problem_naming_user_and_post(client):
    owner = new_user(client)
    intruder = new_user(client)
    post = new_post(client, owner, new_resource(client))["post"]

    response = client.patch(
        f"/posts/{post['id']}", json={"userId": intruder["id"], "bodyText": "x"}, headers=headers(BIGOTRY)
    )

    body = assert_problem(response, 403)
    assert body["detail"] == f"User {intruder['id']} does not own post {post['id']}"


def test_validation_error_has_detail_and_field_errors(client):
    user = new_user(client)
    resource = new_resource(client)

    body = assert_problem(
        client.post("/posts", json={"username": user["username"], "resourceId": resource["id"], "bodyText": ""},
                    headers=headers(BIGOTRY)),
        400,
    )

    assert body["detail"] == "Validation failed for one or more fields"
    assert body["errors"] == {"bodyText": "must not be blank"}


@pytest.mark.resources
def test_conflict_body_is_generic(client):
    resource = new_resource(client)
    duplicate = {"name": resource["name"], "displayName": "again", "categoryId": resource["category"]["id"]}

    body = assert_problem(client.post("/resources", json=duplicate, headers=headers(BIGOTRY)), 409)

    assert body["detail"] == "The request conflicts with an existing resource or constraint"
    assert not LEAKY.search(str(body))


@pytest.mark.resources
def test_server_error_body_is_generic(client):
    # J1: an unknown sort property is a 500
    body = assert_problem(client.get("/resources?sort=nonexistentField", headers=headers(BIGOTRY)), 500)

    assert body["detail"] == "An unexpected error occurred"
    assert not LEAKY.search(str(body))


def test_delete_post_without_user_header_is_400(client):
    user = new_user(client)
    post = new_post(client, user, new_resource(client))["post"]

    assert_problem(client.delete(f"/posts/{post['id']}", headers=headers(BIGOTRY)), 400)


@pytest.mark.lookups
def test_allowed_origin_is_echoed(client):
    response = client.get("/post-types", headers={**headers(BIGOTRY), "Origin": ALLOWED_ORIGIN})

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN


def test_preflight_from_allowed_origin_is_accepted(client):
    response = client.options(
        "/posts",
        headers={
            "Origin": ALLOWED_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "X-Domain,X-User-Id,Content-Type",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
    allowed = response.headers["access-control-allow-headers"].lower()
    assert all(name in allowed for name in ("x-domain", "x-user-id", "content-type"))
    for method in ("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"):
        assert method in response.headers["access-control-allow-methods"]


def test_preflight_from_other_origin_gets_no_allow_origin(client):
    response = client.options(
        "/posts", headers={"Origin": "http://evil.example", "Access-Control-Request-Method": "POST"}
    )

    assert "access-control-allow-origin" not in response.headers
    assert response.status_code == 403
    assert response.text == "Invalid CORS request"


@pytest.mark.lookups
def test_simple_request_from_other_origin_is_403(client):
    # J3: plain-text 403 instead of a problem body
    response = client.get("/post-types", headers={**headers(BIGOTRY), "Origin": "http://evil.example"})

    assert response.status_code == 403
    assert "access-control-allow-origin" not in response.headers
    assert response.text == "Invalid CORS request"


@pytest.mark.lookups
def test_trailing_slash_is_404(client):
    # J2: the 404 detail talks about a "static resource"
    body = assert_problem(client.get("/domains/"), 404)

    assert body["detail"] == "No static resource domains."


@pytest.mark.lookups
def test_unsupported_method_is_405_with_allow_header(client):
    body = assert_problem(client.delete("/domains"), 405)

    assert client.delete("/domains").headers["allow"] == "GET"
    assert body["detail"] == "Method 'DELETE' is not supported."


def test_non_numeric_path_id_is_400(client):
    body = assert_problem(client.get("/posts/abc", headers=headers(BIGOTRY)), 400)

    assert body["detail"] == "Failed to convert 'postId' with value: 'abc'"


def test_non_numeric_user_header_is_400(client):
    body = assert_problem(client.delete("/posts/1", headers={**headers(BIGOTRY), "X-User-Id": "abc"}), 400)

    assert body["detail"] == "Failed to convert 'X-User-Id' with value: 'abc'"


@pytest.mark.resources
def test_malformed_json_is_400(client):
    response = client.post(
        "/dev/users", content="{bad", headers={**headers(BIGOTRY), "Content-Type": "application/json"}
    )

    assert assert_problem(response, 400)["detail"] == "Failed to read request"


@pytest.mark.resources
def test_missing_body_is_400(client):
    assert assert_problem(client.post("/dev/users", headers=headers(BIGOTRY)), 400)["detail"] == "Failed to read request"


@pytest.mark.resources
def test_non_json_content_type_is_415(client):
    response = client.post("/dev/users", content="x", headers={**headers(BIGOTRY), "Content-Type": "text/plain"})

    assert_problem(response, 415)


@pytest.mark.parametrize("score,stored", [(5.5, 5), ("5", 5), (3.0, 3)])
def test_score_is_coerced_by_jackson(client, score, stored):
    # J4: 5.5 is silently truncated to 5
    user = new_user(client)
    resource = new_resource(client)
    type_id = client.get("/post-types", headers=headers(BIGOTRY)).json()[0]["id"]

    created = new_post(client, user, resource, postTypeId=type_id, score=score)

    assert created["flag"]["score"] == stored


@pytest.mark.resources
def test_same_resource_name_is_allowed_in_the_other_domain(client):
    first = new_resource(client, BIGOTRY)
    category = client.get("/resource-categories", headers=headers(STANDARD)).json()[0]["id"]

    response = client.post(
        "/resources",
        json={"name": first["name"], "displayName": "x", "categoryId": category},
        headers=headers(STANDARD),
    )

    assert response.status_code == 201
