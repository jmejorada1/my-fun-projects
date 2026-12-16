import pytest

from app.domain import clear_domain_cache
from app.repositories import lookups
from support import ALLOWED_ORIGIN, FakeSessionFactory, make_client, row

BIGOTRY = {"X-Domain": "imdb/bigotry"}


@pytest.fixture(autouse=True)
def fake_lookups(monkeypatch):
    clear_domain_cache()
    domain = row(id=1, name="imdb/bigotry", display_name="IMDB-BIG")
    category = row(id=10, name="movie", display_name="Movie", domain_id=1)
    post_type = row(id=20, name="racism", domain_id=1)
    monkeypatch.setattr(lookups, "list_domains", lambda s: [domain])
    monkeypatch.setattr(lookups, "get_domain", lambda s, i: domain if i == 1 else None)
    monkeypatch.setattr(lookups, "find_domain_by_name", lambda s, n: domain if n == domain.name else None)
    other_category = row(id=11, name="tv", display_name="TV", domain_id=2)
    other_type = row(id=21, name="it-was-okay", domain_id=2)
    monkeypatch.setattr(lookups, "list_categories", lambda s, d: [c for c in (category, other_category) if c.domain_id == d])
    monkeypatch.setattr(lookups, "get_category", lambda s, i, d: category if i == 10 else None)
    monkeypatch.setattr(lookups, "list_post_types", lambda s, d: [t for t in (post_type, other_type) if t.domain_id == d])
    monkeypatch.setattr(lookups, "get_post_type", lambda s, i, d: post_type if i == 20 else None)
    yield
    clear_domain_cache()


@pytest.fixture
def client():
    return make_client()


def domain_row():
    return row(id=1, name="imdb/bigotry", display_name="IMDB-BIG")


def test_domains_are_camel_case(client):
    assert client.get("/domains").json() == [{"id": 1, "name": "imdb/bigotry", "displayName": "IMDB-BIG"}]


def test_domain_by_id_and_missing_id(client):
    assert client.get("/domains/1").json() == {"id": 1, "name": "imdb/bigotry", "displayName": "IMDB-BIG"}
    missing = client.get("/domains/999999999")
    assert missing.status_code == 404
    assert missing.json()["detail"] == "Domain 999999999 not found"


def test_categories_need_the_domain_header(client):
    assert client.get("/resource-categories", headers=BIGOTRY).json() == [
        {"id": 10, "name": "movie", "displayName": "Movie"}
    ]
    assert client.get("/resource-categories").status_code == 400


def test_category_by_id_is_camel_case(client):
    response = client.get("/resource-categories/10", headers=BIGOTRY)

    assert response.json() == {"id": 10, "name": "movie", "displayName": "Movie"}


def test_category_in_another_domain_is_404_with_javas_message(client):
    response = client.get("/resource-categories/11", headers=BIGOTRY)

    assert response.status_code == 404
    assert response.json()["detail"] == "ResourceCategory 11 not found"
    assert response.json()["instance"] == "/resource-categories/11"


def test_post_types_have_no_display_name(client):
    assert client.get("/post-types", headers=BIGOTRY).json() == [{"id": 20, "name": "racism"}]
    assert client.get("/post-types/20", headers=BIGOTRY).json() == {"id": 20, "name": "racism"}


def test_post_type_list_is_scoped_to_the_header_domain(client, monkeypatch):
    standard = row(id=2, name="imdb/standard", display_name="Movie-Meter")
    monkeypatch.setattr(lookups, "find_domain_by_name", lambda s, n: {"imdb/bigotry": domain_row(), "imdb/standard": standard}[n])

    bigotry_names = [t["name"] for t in client.get("/post-types", headers=BIGOTRY).json()]
    standard_names = [t["name"] for t in client.get("/post-types", headers={"X-Domain": "imdb/standard"}).json()]

    assert bigotry_names == ["racism"]
    assert standard_names == ["it-was-okay"]


def test_post_type_in_another_domain_is_404(client):
    assert client.get("/post-types/21", headers=BIGOTRY).json()["detail"] == "PostType 21 not found"


def test_non_numeric_id_is_400_naming_id(client):
    response = client.get("/domains/abc")

    assert response.status_code == 400
    assert response.json()["detail"] == "Failed to convert 'id' with value: 'abc'"


def test_id_outside_the_long_range_is_400_like_java(client):
    response = client.get("/domains/9223372036854775808")

    assert response.status_code == 400
    assert response.json()["detail"] == "Failed to convert 'id' with value: '9223372036854775808'"


def test_id_below_the_long_range_is_400_like_java(client):
    response = client.get("/domains/-9223372036854775809")

    assert response.status_code == 400
    assert response.json()["detail"] == "Failed to convert 'id' with value: '-9223372036854775809'"


def test_trailing_slash_is_404_not_a_redirect(client):
    response = client.get("/domains/", follow_redirects=False)

    assert response.status_code == 404
    assert response.json()["detail"] == "No static resource domains."


def test_unsupported_method_is_405_with_allow(client):
    response = client.delete("/domains")

    assert response.status_code == 405
    assert response.headers["allow"] == "GET"


def test_docs_paths_are_served(client):
    assert client.get("/swagger-ui.html").status_code == 200
    assert client.get("/v3/api-docs").status_code == 200
    assert client.get("/docs").status_code == 404


def test_allowed_origin_is_echoed(client):
    response = client.get("/domains", headers={"Origin": ALLOWED_ORIGIN})

    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN


def test_preflight_from_allowed_origin_lists_methods_and_headers(client):
    response = client.options(
        "/domains",
        headers={
            "Origin": ALLOWED_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "X-Domain,X-User-Id",
        },
    )

    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
    assert "x-domain" in response.headers["access-control-allow-headers"].lower()
    for method in ("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"):
        assert method in response.headers["access-control-allow-methods"]


def test_disallowed_origin_gets_plain_text_403(client):
    response = client.get("/domains", headers={"Origin": "http://evil.example"})

    assert response.status_code == 403
    assert response.text == "Invalid CORS request"
    assert response.headers["content-type"].startswith("text/plain")
    assert "access-control-allow-origin" not in response.headers


def test_disallowed_preflight_gets_plain_text_403(client):
    response = client.options(
        "/domains", headers={"Origin": "http://evil.example", "Access-Control-Request-Method": "POST"}
    )

    assert (response.status_code, response.text) == (403, "Invalid CORS request")


def test_server_error_keeps_cors_headers_and_is_generic(client, monkeypatch):
    def explode(session):
        raise RuntimeError("secret")

    monkeypatch.setattr(lookups, "list_domains", explode)

    response = client.get("/domains", headers={"Origin": ALLOWED_ORIGIN})

    assert response.status_code == 500
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
    assert "secret" not in response.text


def test_session_commits_after_a_successful_request():
    factory = FakeSessionFactory()

    make_client(factory).get("/domains")

    assert factory.sessions[0].committed and not factory.sessions[0].rolled_back


def test_session_rolls_back_when_the_handler_fails(monkeypatch):
    factory = FakeSessionFactory()
    monkeypatch.setattr(lookups, "list_domains", lambda s: 1 / 0)

    make_client(factory).get("/domains")

    assert factory.sessions[0].rolled_back and not factory.sessions[0].committed


def test_every_response_carries_javas_default_security_headers(client):
    for response in (client.get("/domains"), client.get("/nope"), client.get("/domains", headers={"Origin": "http://evil.example"})):
        assert response.headers["x-content-type-options"] == "nosniff"
        assert response.headers["x-frame-options"] == "DENY"
        assert response.headers["cache-control"] == "no-cache, no-store, max-age=0, must-revalidate"
        assert response.headers["x-xss-protection"] == "0"
        assert response.headers["pragma"] == "no-cache"
        assert response.headers["expires"] == "0"


def test_swagger_ui_loads_a_pinned_version(client):
    html = client.get("/swagger-ui.html").text

    assert "swagger-ui-dist@5.36.0/swagger-ui-bundle.js" in html
    assert "/v3/api-docs" in html
