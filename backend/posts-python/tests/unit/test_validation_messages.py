from typing import Annotated

from fastapi import FastAPI, Header
from fastapi.testclient import TestClient
from pydantic import Field

from app.errors import register_error_handlers, validation_messages
from app.schemas.common import ApiModel, NotBlank
from shapes import assert_shape


class Payload(ApiModel):
    user_id: int
    body_text: NotBlank
    score: Annotated[int, Field(ge=0, le=5)]
    short_name: Annotated[str, Field(max_length=32)]


def build_client() -> TestClient:
    app = FastAPI()
    register_error_handlers(app)

    @app.post("/things")
    def create(payload: Payload) -> dict:
        return {}

    @app.get("/things/{thing_id}")
    def get(thing_id: int) -> dict:
        return {}

    @app.get("/who")
    def who(x_user_id: Annotated[int | None, Header()] = None) -> dict:
        return {}

    @app.delete("/things/{thing_id}")
    def remove(thing_id: int, x_user_id: Annotated[int, Header()]) -> dict:
        return {}

    return TestClient(app)


VALID = {"userId": 1, "bodyText": "hello", "score": 3, "shortName": "ok"}


def errors_for(**overrides) -> dict:
    response = build_client().post("/things", json={**VALID, **overrides})
    assert response.status_code == 400
    return response.json()["errors"]


def test_blank_text_is_must_not_be_blank():
    assert errors_for(bodyText="   ") == {"bodyText": "must not be blank"}


def test_below_minimum():
    assert errors_for(score=-1) == {"score": "must be greater than or equal to 0"}


def test_above_maximum():
    assert errors_for(score=6) == {"score": "must be less than or equal to 5"}


def test_too_long():
    assert errors_for(shortName="x" * 33) == {"shortName": "size must be between 0 and 32"}


def test_missing_not_null_field_is_must_not_be_null():
    body = {key: value for key, value in VALID.items() if key != "userId"}

    response = build_client().post("/things", json=body)

    assert response.json()["errors"] == {"userId": "must not be null"}


def test_explicit_null_not_null_field_is_must_not_be_null():
    assert errors_for(userId=None) == {"userId": "must not be null"}


def test_missing_not_blank_field_is_must_not_be_blank():
    body = {key: value for key, value in VALID.items() if key != "bodyText"}

    response = build_client().post("/things", json=body)

    assert response.json()["errors"] == {"bodyText": "must not be blank"}


def test_explicit_null_not_blank_field_is_must_not_be_blank():
    assert errors_for(bodyText=None) == {"bodyText": "must not be blank"}


def test_unrecognised_error_type_is_invalid():
    error = {"type": "something_else", "loc": ("body", "score"), "input": 1}

    assert validation_messages([error]) == {"score": "invalid"}


def test_email_error_type_is_a_well_formed_email_message():
    error = {"type": "email", "loc": ("body", "email"), "input": "nope"}

    assert validation_messages([error]) == {"email": "must be a well-formed email address"}


def test_only_the_first_error_per_field_is_kept():
    below = {"type": "greater_than_equal", "loc": ("body", "score"), "input": -1, "ctx": {"ge": 0}}
    above = {"type": "less_than_equal", "loc": ("body", "score"), "input": -1, "ctx": {"le": 5}}

    assert validation_messages([below, above]) == {"score": "must be greater than or equal to 0"}


def test_wrong_typed_value_is_failed_to_read_request_without_errors():
    response = build_client().post("/things", json={**VALID, "score": "abc"})

    assert response.status_code == 400
    assert response.json()["detail"] == "Failed to read request"
    assert "errors" not in response.json()


def test_array_instead_of_object_is_failed_to_read_request():
    response = build_client().post("/things", json=[])

    assert response.status_code == 400
    assert response.json()["detail"] == "Failed to read request"


def test_missing_required_header_names_the_header():
    response = build_client().delete("/things/1")

    assert response.status_code == 400
    assert response.json()["detail"] == "Required header 'X-User-Id' is not present."
    assert "errors" not in response.json()
    assert "type" not in response.json()


def test_validation_error_is_400_with_the_recorded_shape():
    response = build_client().post("/things", json={**VALID, "bodyText": ""})

    assert response.status_code == 400
    assert response.headers["content-type"].startswith("application/problem+json")
    assert response.json()["detail"] == "Validation failed for one or more fields"
    assert response.json()["type"] == "about:blank"
    assert_shape("problem-400-validation", response.json())


def test_malformed_json_is_failed_to_read_request():
    response = build_client().post("/things", content="{bad", headers={"Content-Type": "application/json"})

    assert response.status_code == 400
    assert response.json()["detail"] == "Failed to read request"


def test_missing_body_is_failed_to_read_request():
    response = build_client().post("/things")

    assert response.status_code == 400
    assert response.json()["detail"] == "Failed to read request"


def test_non_json_content_type_is_415():
    response = build_client().post("/things", content="x", headers={"Content-Type": "text/plain"})

    assert response.status_code == 415
    assert response.headers["content-type"].startswith("application/problem+json")


def test_non_numeric_path_value_names_the_camel_case_parameter():
    response = build_client().get("/things/abc")

    assert response.status_code == 400
    assert response.json()["detail"] == "Failed to convert 'thingId' with value: 'abc'"


def test_non_numeric_header_value_names_the_header():
    response = build_client().get("/who", headers={"X-User-Id": "abc"})

    assert response.status_code == 400
    assert response.json()["detail"] == "Failed to convert 'X-User-Id' with value: 'abc'"
