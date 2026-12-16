from datetime import datetime, timezone

import pytest

from app.models import Resource
from app.repositories import lookups, resources
from support import fake_domain, make_client, row

HEADERS = {"X-Domain": "imdb/bigotry"}
NOW = datetime(2026, 12, 10, 12, 0, 0, 123456, tzinfo=timezone.utc)
CATEGORY = row(id=10, name="movie", display_name="Movie", domain_id=1)


def make_resource(resource_id=5, name="dune", display_name="Dune"):
    resource = Resource(
        id=resource_id, domain_id=1, name=name, display_name=display_name, category=CATEGORY, created_at=NOW, updated_at=NOW
    )
    return resource


@pytest.fixture(autouse=True)
def fakes(monkeypatch):
    fake_domain(monkeypatch)
    monkeypatch.setattr(lookups, "get_category", lambda s, i, d: CATEGORY if (i, d) == (10, 1) else None)
    monkeypatch.setattr(resources, "post_counts", lambda s, ids, d: {})
    monkeypatch.setattr(resources, "flag_summaries", lambda s, ids, d: [])


@pytest.fixture
def client():
    return make_client()


@pytest.fixture
def saved(monkeypatch):
    calls = []

    def save(session, resource):
        resource.id, resource.created_at, resource.updated_at = 5, NOW, NOW
        calls.append(resource)
        return resource

    monkeypatch.setattr(resources, "save", save)
    return calls


def body(**fields):
    return {"name": "dune", "displayName": "Dune", "categoryId": 10, **fields}


def test_create_returns_201_with_zero_counts_camel_case_and_no_data(client, saved):
    response = client.post("/resources", json=body(data={"k": 1}), headers=HEADERS)

    assert response.status_code == 201
    assert response.json() == {
        "id": 5,
        "name": "dune",
        "displayName": "Dune",
        "category": {"id": 10, "name": "movie", "displayName": "Movie"},
        "createdAt": "2026-12-10T12:00:00.123456Z",
        "updatedAt": "2026-12-10T12:00:00.123456Z",
        "postCount": 0,
        "flagSummary": [],
    }
    assert saved[0].domain_id == 1 and saved[0].data == {"k": 1}


def test_create_ignores_ids_and_timestamps_in_the_body(client, saved):
    client.post("/resources", json=body(id=99, domainId=2, deletedAt="2020-01-01T00:00:00Z"), headers=HEADERS)

    assert saved[0].domain_id == 1 and saved[0].deleted_at is None


def test_create_with_a_foreign_category_is_404_and_saves_nothing(client, saved):
    response = client.post("/resources", json=body(categoryId=11), headers=HEADERS)

    assert response.status_code == 404
    assert response.json()["detail"] == "ResourceCategory 11 not found"
    assert saved == []


@pytest.mark.parametrize(
    "fields,errors",
    [
        ({"name": "n" * 33}, {"name": "size must be between 0 and 32"}),
        ({"displayName": " "}, {"displayName": "must not be blank"}),
        ({"displayName": "d" * 513}, {"displayName": "size must be between 0 and 512"}),
        ({"categoryId": None}, {"categoryId": "must not be null"}),
    ],
)
def test_create_validation_messages_match_java(client, saved, fields, errors):
    response = client.post("/resources", json=body(**fields), headers=HEADERS)

    assert response.status_code == 400
    assert response.json()["errors"] == errors


def test_create_without_a_category_id_says_must_not_be_null(client, saved):
    response = client.post("/resources", json={"name": "x", "displayName": "x"}, headers=HEADERS)

    assert response.json()["errors"] == {"categoryId": "must not be null"}


def test_name_of_32_characters_is_accepted(client, saved):
    assert client.post("/resources", json=body(name="n" * 32), headers=HEADERS).status_code == 201


def test_get_adds_the_post_count_and_flag_summary(client, monkeypatch):
    monkeypatch.setattr(resources, "find_active", lambda s, i, d: make_resource() if (i, d) == (5, 1) else None)
    monkeypatch.setattr(resources, "post_counts", lambda s, ids, d: {5: 2})
    monkeypatch.setattr(
        resources, "flag_summaries", lambda s, ids, d: [resources.FlagSummaryRow(5, "racism", 2.5, 2)]
    )

    json = client.get("/resources/5", headers=HEADERS).json()

    assert json["postCount"] == 2
    assert json["flagSummary"] == [{"postTypeName": "racism", "averageScore": 2.5, "flagCount": 2}]


def test_get_of_a_missing_resource_is_404_with_javas_message(client, monkeypatch):
    monkeypatch.setattr(resources, "find_active", lambda s, i, d: None)

    response = client.get("/resources/7", headers=HEADERS)

    assert response.status_code == 404
    assert response.json()["detail"] == "Resource 7 not found"


def test_delete_soft_deletes_and_returns_204(client, monkeypatch):
    deleted = []
    monkeypatch.setattr(resources, "find_active", lambda s, i, d: make_resource())
    monkeypatch.setattr(resources, "soft_delete", lambda s, r: deleted.append(r))

    response = client.delete("/resources/5", headers=HEADERS)

    assert response.status_code == 204 and response.content == b""
    assert len(deleted) == 1


def test_delete_of_a_missing_resource_is_404(client, monkeypatch):
    monkeypatch.setattr(resources, "find_active", lambda s, i, d: None)

    assert client.delete("/resources/5", headers=HEADERS).status_code == 404


@pytest.fixture
def searched(monkeypatch):
    calls = []

    def search(session, domain_id, category_id, text, page):
        calls.append((domain_id, category_id, text, page))
        return [make_resource(1, "a", "A"), make_resource(2, "b", "B")], 2

    monkeypatch.setattr(resources, "search", search)
    return calls


def test_list_returns_a_page_with_counts_fetched_once_for_all_ids(client, searched, monkeypatch):
    seen = []
    monkeypatch.setattr(resources, "post_counts", lambda s, ids, d: seen.append((list(ids), d)) or {1: 3})

    page = client.get("/resources", headers=HEADERS).json()

    assert [r["id"] for r in page["content"]] == [1, 2]
    assert [r["postCount"] for r in page["content"]] == [3, 0]
    assert seen == [([1, 2], 1)]
    assert (page["totalElements"], page["size"], page["number"], page["sort"]["sorted"]) == (2, 20, 0, False)


def test_list_passes_filters_and_paging(client, searched):
    client.get("/resources?categoryId=10&search=50%25&page=1&size=5&sort=name,desc", headers=HEADERS)

    domain_id, category_id, text, page = searched[0]
    assert (domain_id, category_id, text) == (1, 10, "50%")
    assert (page.page, page.size, page.orders[0].property, page.orders[0].descending) == (1, 5, "name", True)


def test_empty_page_skips_the_count_and_summary_queries(client, monkeypatch):
    monkeypatch.setattr(resources, "search", lambda *a: ([], 0))
    monkeypatch.setattr(resources, "post_counts", lambda s, ids, d: pytest.fail("not needed"))

    assert client.get("/resources", headers=HEADERS).json()["content"] == []


def test_unknown_sort_property_is_the_generic_500(client, searched):
    response = client.get("/resources?sort=bogus", headers=HEADERS)

    assert response.status_code == 500
    assert response.json()["detail"] == "An unexpected error occurred"


def test_non_numeric_category_filter_is_400(client, searched):
    response = client.get("/resources?categoryId=abc", headers=HEADERS)

    assert response.status_code == 400
    assert response.json()["detail"] == "Failed to convert 'categoryId' with value: 'abc'"


def test_resources_need_the_domain_header(client):
    assert client.get("/resources").status_code == 400


def test_flag_summaries_land_on_their_own_resource(client, monkeypatch):
    monkeypatch.setattr(
        resources, "search", lambda *a: ([make_resource(1, "a", "A"), make_resource(2, "b", "B"), make_resource(3, "c", "C")], 3)
    )
    monkeypatch.setattr(resources, "post_counts", lambda s, ids, d: {1: 1, 3: 2})
    monkeypatch.setattr(
        resources,
        "flag_summaries",
        lambda s, ids, d: [
            resources.FlagSummaryRow(1, "racism", 4.0, 1),
            resources.FlagSummaryRow(3, "racism", 2.5, 2),
            resources.FlagSummaryRow(3, "sexism", 1.0, 1),
        ],
    )

    content = client.get("/resources", headers=HEADERS).json()["content"]

    assert [(r["id"], r["postCount"], [e["postTypeName"] for e in r["flagSummary"]]) for r in content] == [
        (1, 1, ["racism"]),
        (2, 0, []),
        (3, 2, ["racism", "sexism"]),
    ]
    assert content[2]["flagSummary"][0] == {"postTypeName": "racism", "averageScore": 2.5, "flagCount": 2}


@pytest.mark.parametrize("value", ["9223372036854775808", "-9223372036854775809"])
def test_category_filter_outside_the_long_range_is_400(client, searched, value):
    response = client.get(f"/resources?categoryId={value}", headers=HEADERS)

    assert response.status_code == 400
    assert response.json()["detail"] == f"Failed to convert 'categoryId' with value: '{value}'"
    assert searched == []


def test_empty_category_filter_means_no_filter(client, searched):
    assert client.get("/resources?categoryId=", headers=HEADERS).status_code == 200
    assert searched[0][1] is None


@pytest.mark.parametrize("value", [2**63, -(2**63) - 1, 10**20, -(10**20)])
def test_body_category_id_outside_the_long_range_is_failed_to_read_request(client, saved, value):
    response = client.post("/resources", json=body(categoryId=value), headers=HEADERS)

    assert response.status_code == 400
    assert response.json()["detail"] == "Failed to read request"
    assert "errors" not in response.json()


@pytest.mark.parametrize("value", [2**63 - 1, -(2**63)])
def test_body_category_id_at_the_long_limits_passes_validation_and_is_404(client, saved, value):
    response = client.post("/resources", json=body(categoryId=value), headers=HEADERS)

    assert response.status_code == 404
    assert response.json()["detail"] == f"ResourceCategory {value} not found"
