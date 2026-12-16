import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError

from app.errors import (
    ForbiddenOperationException,
    InvalidRequestException,
    NotFoundException,
    UnexpectedErrorMiddleware,
    register_error_handlers,
)
from shapes import assert_shape


def build_client() -> TestClient:
    app = FastAPI()
    register_error_handlers(app)
    app.add_middleware(UnexpectedErrorMiddleware)

    def raises(error):
        def handler():
            raise error

        return handler

    app.get("/not-found")(raises(NotFoundException.of("Post", 7)))
    app.get("/forbidden")(raises(ForbiddenOperationException("User 1 does not own post 2")))
    app.get("/invalid")(raises(InvalidRequestException("bad request")))
    app.get("/conflict")(raises(IntegrityError("insert into secret_table", {}, Exception("uk_secret"))))
    app.get("/boom")(raises(RuntimeError("secret")))
    return TestClient(app, raise_server_exceptions=False)


@pytest.mark.parametrize(
    "path,status,fixture,detail",
    [
        ("/not-found", 404, "problem-404", "Post 7 not found"),
        ("/forbidden", 403, "problem-403", "User 1 does not own post 2"),
        ("/invalid", 400, "problem-404", "bad request"),
        ("/conflict", 409, "problem-409", "The request conflicts with an existing resource or constraint"),
    ],
)
def test_exception_becomes_a_problem_json(path, status, fixture, detail):
    response = build_client().get(path)

    assert response.status_code == status
    assert response.headers["content-type"].startswith("application/problem+json")
    assert response.json()["detail"] == detail
    assert response.json()["instance"] == path
    assert_shape(fixture, response.json())


def test_unexpected_error_is_a_generic_500_without_exception_text():
    response = build_client().get("/boom")

    assert response.status_code == 500
    assert response.json()["detail"] == "An unexpected error occurred"
    assert "secret" not in response.text


def test_conflict_body_does_not_leak_sql():
    assert "secret" not in build_client().get("/conflict").text


def test_title_is_the_http_reason_phrase():
    assert build_client().get("/not-found").json()["title"] == "Not Found"


def test_unmatched_route_is_404_in_javas_static_resource_wording():
    response = build_client().get("/domains/")

    assert response.status_code == 404
    assert response.json()["detail"] == "No static resource domains."


def test_wrong_method_is_405_with_allow_header():
    response = build_client().delete("/not-found")

    assert response.status_code == 405
    assert response.json()["detail"] == "Method 'DELETE' is not supported."
    assert response.headers["allow"] == "GET"
