import pytest
from sqlalchemy import column

from app.paging import PageRequest, UnknownSortProperty, page_json
from shapes import assert_shape

ALLOWED = {"id": column("id"), "name": column("name"), "createdAt": column("created_at")}


def request(page=None, size=None, sort=(), default_sort=()):
    return PageRequest.from_query(page, size, sort, ALLOWED, default_sort)


def test_defaults_are_page_0_size_20():
    paged = request()

    assert (paged.page, paged.size, paged.offset) == (0, 20, 0)


@pytest.mark.parametrize("size,expected", [("100", 100), ("101", 100), ("0", 20), ("-1", 20), ("abc", 20)])
def test_size_is_capped_and_falls_back_to_the_default(size, expected):
    assert request(size=size).size == expected


@pytest.mark.parametrize("page,expected", [("3", 3), ("-1", 0), ("abc", 0)])
def test_invalid_page_falls_back_to_zero(page, expected):
    assert request(page=page).page == expected


def test_offset_is_page_times_size():
    assert request(page="2", size="10").offset == 20


def test_sort_ascending_by_default_and_descending_on_request():
    paged = request(sort=["id", "name,desc"])

    assert [(o.property, o.descending) for o in paged.orders] == [("id", False), ("name", True)]
    assert [str(clause) for clause in paged.clauses()] == ["id ASC", "name DESC"]


def test_sort_direction_is_case_insensitive():
    assert request(sort=["id,DESC"]).orders[0].descending is True


def test_default_sort_applies_only_without_a_sort_parameter():
    assert request(default_sort=["createdAt,desc"]).orders[0].property == "createdAt"
    assert request(sort=["id"], default_sort=["createdAt,desc"]).orders[0].property == "id"


def test_blank_sort_values_are_ignored():
    assert request(sort=[" "]).orders == ()


def test_unknown_sort_property_raises():
    with pytest.raises(UnknownSortProperty):
        request(sort=["nonexistentField"])


def test_page_json_for_an_empty_result():
    body = page_json([], 0, request())

    assert body["empty"] is True
    assert (body["totalPages"], body["numberOfElements"], body["first"], body["last"]) == (0, 0, True, True)
    assert body["sort"] == {"empty": True, "sorted": False, "unsorted": True}


def test_page_json_matches_the_recorded_shape():
    item = {
        "category": {"displayName": "d", "id": 1, "name": "n"},
        "createdAt": "t",
        "displayName": "d",
        "flagSummary": [{"averageScore": 1, "flagCount": 1, "postTypeName": "p"}],
        "id": 1,
        "name": "n",
        "postCount": 0,
        "updatedAt": "t",
    }

    assert_shape("page-resources", page_json([item, item], 2, request(sort=["id"])))


def test_page_json_first_page_of_one():
    body = page_json(["a", "b"], 2, request())

    assert (body["first"], body["last"], body["totalPages"], body["numberOfElements"]) == (True, True, 1, 2)


def test_page_json_middle_page_of_three():
    body = page_json(["a"], 3, request(page="1", size="1", sort=["id"]))

    assert (body["first"], body["last"], body["totalPages"], body["number"]) == (False, False, 3, 1)
    assert body["pageable"]["offset"] == 1
    assert body["pageable"]["sort"]["sorted"] is True


def test_page_json_past_the_end_is_last_and_empty():
    body = page_json([], 3, request(page="999", size="1"))

    assert (body["empty"], body["last"], body["totalPages"]) == (True, True, 3)


def test_page_beyond_int_range_falls_back_to_zero():
    assert request(page=str(2**31)).page == 0


def test_every_comma_token_is_a_property_except_a_trailing_direction():
    paged = request(sort=["id,name"])

    assert [(o.property, o.descending) for o in paged.orders] == [("id", False), ("name", False)]
    assert [(o.property, o.descending) for o in request(sort=["id,name,desc"]).orders] == [("id", True), ("name", True)]


def test_leading_comma_and_lone_direction_are_ignored():
    assert request(sort=[",desc"]).orders == ()


def test_unknown_trailing_token_is_an_unknown_property():
    with pytest.raises(UnknownSortProperty):
        request(sort=["id,bogus"])


@pytest.mark.parametrize("sort", [[",desc"], ["desc"], [" "], []])
def test_default_sort_applies_when_the_sort_parameter_yields_no_orders(sort):
    assert [o.property for o in request(sort=sort, default_sort=["id"]).orders] == ["id"]
