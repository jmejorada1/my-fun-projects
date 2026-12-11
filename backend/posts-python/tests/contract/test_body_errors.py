import pytest

from conftest import BIGOTRY, headers


pytestmark = pytest.mark.contract


def read_failure(client, body):
    response = client.post("/posts", json=body, headers=headers(BIGOTRY))

    assert response.status_code == 400, response.text
    return response.json()


def test_wrong_typed_field_is_failed_to_read_request_without_errors(client):
    body = read_failure(client, {"username": "x", "resourceId": "abc", "bodyText": "hello"})

    assert body["detail"] == "Failed to read request"
    assert "errors" not in body


def test_array_instead_of_object_is_failed_to_read_request(client):
    body = read_failure(client, [])

    assert body["detail"] == "Failed to read request"
    assert "errors" not in body


def test_missing_bodytext_reports_must_not_be_blank(client):
    body = read_failure(client, {"username": "x", "resourceId": 1})

    assert body["errors"]["bodyText"] == "must not be blank"
