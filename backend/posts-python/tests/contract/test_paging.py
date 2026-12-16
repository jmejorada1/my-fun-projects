import pytest

from conftest import BIGOTRY, headers, new_resource, unique


pytestmark = pytest.mark.contract


@pytest.mark.resources
def test_defaults_are_size_20_page_0(client):
    page = client.get("/resources", headers=headers(BIGOTRY)).json()

    assert (page["size"], page["number"]) == (20, 0)


@pytest.mark.resources
def test_size_is_capped_at_100(client):
    assert client.get("/resources?size=500", headers=headers(BIGOTRY)).json()["size"] == 100


@pytest.mark.resources
def test_page_past_the_end_is_empty_with_correct_totals(client):
    for _ in range(2):
        new_resource(client)

    page = client.get("/resources?size=1&page=999", headers=headers(BIGOTRY)).json()

    assert page["content"] == []
    assert page["totalElements"] >= 2
    assert page["totalPages"] == page["totalElements"]
    assert page["number"] == 999


@pytest.mark.resources
def test_sort_by_id_ascending_and_descending(client):
    for _ in range(3):
        new_resource(client)

    ascending = [r["id"] for r in client.get("/resources?sort=id", headers=headers(BIGOTRY)).json()["content"]]
    descending = [r["id"] for r in client.get("/resources?sort=id,desc", headers=headers(BIGOTRY)).json()["content"]]

    assert ascending == sorted(ascending)
    assert descending == sorted(descending, reverse=True)
    assert ascending[0] != descending[0]


@pytest.mark.resources
def test_unknown_sort_property_is_500(client):
    # J1
    assert client.get("/resources?sort=nonexistentField", headers=headers(BIGOTRY)).status_code == 500


@pytest.mark.resources
def test_size_zero_and_negative_fall_back_to_the_default(client):
    # observed: Spring ignores size < 1
    for size in (0, -1):
        page = client.get(f"/resources?size={size}", headers=headers(BIGOTRY)).json()

        assert page["size"] == 20


@pytest.mark.resources
def test_negative_and_non_numeric_page_fall_back_to_zero(client):
    # observed: Spring ignores page < 0 and unparsable values
    for page_param in ("-1", "abc"):
        page = client.get(f"/resources?page={page_param}", headers=headers(BIGOTRY)).json()

        assert page["number"] == 0


@pytest.mark.resources
def test_pages_split_a_filtered_list_without_gaps_or_repeats(client):
    token = unique("pg")
    made = [new_resource(client, displayName=f"{token} {n}")["id"] for n in range(3)]

    def page(number):
        return client.get(
            "/resources", params={"search": token, "size": 2, "page": number, "sort": "id"}, headers=headers(BIGOTRY)
        ).json()

    first, second = page(0), page(1)

    assert [len(first["content"]), len(second["content"])] == [2, 1]
    assert (first["totalElements"], first["totalPages"]) == (3, 2)
    assert (second["first"], second["last"], second["number"]) == (False, True, 1)
    assert [r["id"] for r in first["content"] + second["content"]] == made
