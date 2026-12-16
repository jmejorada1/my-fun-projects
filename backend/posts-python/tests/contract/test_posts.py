import time
from datetime import datetime

import pytest

from conftest import (
    BIGOTRY,
    STANDARD,
    TIMESTAMP,
    add_flag,
    headers,
    new_post,
    new_reply,
    new_resource,
    new_user,
    post_type_id,
    user_post_ids,
)


pytestmark = pytest.mark.contract


@pytest.fixture
def user(client):
    return new_user(client)


@pytest.fixture
def resource(client):
    return new_resource(client)


def parse(timestamp: str) -> datetime:
    return datetime.fromisoformat(timestamp)


def post_count(client, resource):
    return client.get(f"/resources/{resource['id']}", headers=headers(BIGOTRY)).json()["postCount"]


def test_post_without_flag_has_null_flag(client, user, resource):
    created = new_post(client, user, resource)

    assert created["flag"] is None
    assert created["post"]["username"] == user["username"]


def test_post_with_flag_returns_it(client, user, resource):
    type_id = post_type_id(client)

    created = new_post(client, user, resource, postTypeId=type_id, score=3)

    assert created["flag"]["score"] == 3
    assert created["flag"]["postType"] == {"id": type_id, "name": "racism"}


def test_post_type_without_score_is_400(client, user, resource):
    response = client.post(
        "/posts",
        json={"username": user["username"], "resourceId": resource["id"], "bodyText": "x",
              "postTypeId": post_type_id(client)},
        headers=headers(BIGOTRY),
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "postTypeId and score must be provided together"


def test_score_without_post_type_is_400(client, user, resource):
    response = client.post(
        "/posts",
        json={"username": user["username"], "resourceId": resource["id"], "bodyText": "x", "score": 2},
        headers=headers(BIGOTRY),
    )

    assert response.status_code == 400


@pytest.mark.parametrize("score", [0, 5])
def test_score_bounds_are_accepted(client, user, resource, score):
    assert new_post(client, user, resource, postTypeId=post_type_id(client), score=score)["flag"]["score"] == score


@pytest.mark.parametrize("score", [-1, 6])
def test_score_out_of_range_is_400(client, user, resource, score):
    response = client.post(
        "/posts",
        json={"username": user["username"], "resourceId": resource["id"], "bodyText": "x",
              "postTypeId": post_type_id(client), "score": score},
        headers=headers(BIGOTRY),
    )

    assert response.status_code == 400
    expected = "must be greater than or equal to 0" if score < 0 else "must be less than or equal to 5"
    assert response.json()["errors"] == {"score": expected}


def test_blank_body_is_400(client, user, resource):
    response = client.post(
        "/posts", json={"username": user["username"], "resourceId": resource["id"], "bodyText": " "},
        headers=headers(BIGOTRY),
    )

    assert response.status_code == 400
    assert response.json()["errors"] == {"bodyText": "must not be blank"}


def test_unknown_username_is_404(client, resource):
    response = client.post(
        "/posts", json={"username": "ct-nobody", "resourceId": resource["id"], "bodyText": "x"},
        headers=headers(BIGOTRY),
    )

    assert response.status_code == 404


def test_post_type_of_other_domain_is_404_and_rolls_back(client, user, resource):
    foreign_type = post_type_id(client, STANDARD, "skip-it")
    before = post_count(client, resource)

    response = client.post(
        "/posts",
        json={"username": user["username"], "resourceId": resource["id"], "bodyText": "x",
              "postTypeId": foreign_type, "score": 1},
        headers=headers(BIGOTRY),
    )

    assert response.status_code == 404
    assert post_count(client, resource) == before
    assert client.get(f"/users/{user['id']}/posts", headers=headers(BIGOTRY)).json()["totalElements"] == 0


def test_reply_takes_the_parents_resource(client, user, resource):
    parent = new_post(client, user, resource)["post"]
    other = new_resource(client)

    reply = new_post(client, user, other, parentPostId=parent["id"])["post"]

    assert reply["resourceId"] == resource["id"]
    assert reply["parentPostId"] == parent["id"]


def test_create_top_level_post_on_resource(client, user, resource):
    response = client.post(
        f"/resources/{resource['id']}/posts", json={"userId": user["id"], "bodyText": "hi"}, headers=headers(BIGOTRY)
    )

    assert response.status_code == 201
    assert response.json()["resourceId"] == resource["id"]


def test_create_reply_endpoint(client, user, resource):
    parent = new_post(client, user, resource)["post"]

    reply = new_reply(client, user, parent["id"])

    assert reply["parentPostId"] == parent["id"]


def test_user_of_other_domain_is_404_on_creates(client, resource):
    foreign = new_user(client, STANDARD)
    parent = new_post(client, new_user(client), resource)["post"]

    top_level = client.post(
        f"/resources/{resource['id']}/posts", json={"userId": foreign["id"], "bodyText": "x"}, headers=headers(BIGOTRY)
    )
    reply = client.post(
        f"/posts/{parent['id']}/replies", json={"userId": foreign["id"], "bodyText": "x"}, headers=headers(BIGOTRY)
    )

    assert top_level.status_code == 404
    assert reply.status_code == 404
    assert user_post_ids(client, foreign, STANDARD) == []
    assert client.get(f"/posts/{parent['id']}/replies", headers=headers(BIGOTRY)).json()["content"] == []


def test_single_post_has_no_list_only_fields_filled(client, user, resource):
    created = new_post(client, user, resource, postTypeId=post_type_id(client), score=2)["post"]
    new_reply(client, user, created["id"])

    body = client.get(f"/posts/{created['id']}", headers=headers(BIGOTRY)).json()

    assert body["flags"] == []
    assert body["replyCount"] == 0
    assert body["resourceDisplayName"] is None


def test_top_level_list_has_flags_reply_count_and_display_name(client, user, resource):
    post = new_post(client, user, resource, postTypeId=post_type_id(client), score=2)["post"]
    reply = new_reply(client, user, post["id"])
    new_reply(client, user, reply["id"])

    items = client.get(f"/resources/{resource['id']}/posts", headers=headers(BIGOTRY)).json()["content"]

    assert [i["id"] for i in items] == [post["id"]]
    assert items[0]["replyCount"] == 1
    assert items[0]["resourceDisplayName"] == resource["displayName"]
    assert [f["score"] for f in items[0]["flags"]] == [2]


def test_replies_list_has_direct_replies_only(client, user, resource):
    post = new_post(client, user, resource)["post"]
    child = new_reply(client, user, post["id"])
    new_reply(client, user, child["id"])

    items = client.get(f"/posts/{post['id']}/replies", headers=headers(BIGOTRY)).json()["content"]

    assert [i["id"] for i in items] == [child["id"]]


def test_user_posts_include_replies_newest_first(client, user, resource):
    post = new_post(client, user, resource)["post"]
    reply = new_reply(client, user, post["id"])

    items = client.get(f"/users/{user['id']}/posts", headers=headers(BIGOTRY)).json()["content"]

    assert [i["id"] for i in items] == [reply["id"], post["id"]]


def test_user_posts_of_other_domain_user_is_404(client, user):
    assert client.get(f"/users/{user['id']}/posts", headers=headers(STANDARD)).status_code == 404


def test_author_can_update_body(client, user, resource):
    # J7: the PATCH response carries the pre-edit updatedAt, so the change is read back with a GET
    post = new_post(client, user, resource)["post"]
    before = client.get(f"/posts/{post['id']}", headers=headers(BIGOTRY)).json()
    time.sleep(0.05)

    response = client.patch(
        f"/posts/{post['id']}", json={"userId": user["id"], "bodyText": "edited"}, headers=headers(BIGOTRY)
    )
    after = client.get(f"/posts/{post['id']}", headers=headers(BIGOTRY)).json()

    assert response.status_code == 200
    assert response.json()["bodyText"] == "edited"
    assert parse(response.json()["updatedAt"]) == parse(before["updatedAt"])
    assert after["bodyText"] == "edited"
    assert parse(after["updatedAt"]) > parse(before["updatedAt"])


def test_other_user_cannot_update(client, user, resource):
    post = new_post(client, user, resource)["post"]
    other = new_user(client)

    response = client.patch(
        f"/posts/{post['id']}", json={"userId": other["id"], "bodyText": "edited"}, headers=headers(BIGOTRY)
    )

    assert response.status_code == 403
    assert client.get(f"/posts/{post['id']}", headers=headers(BIGOTRY)).json()["bodyText"] == post["bodyText"]


def test_update_with_blank_body_is_400(client, user, resource):
    post = new_post(client, user, resource)["post"]

    response = client.patch(
        f"/posts/{post['id']}", json={"userId": user["id"], "bodyText": ""}, headers=headers(BIGOTRY)
    )

    assert response.status_code == 400


def test_delete_removes_the_whole_subtree(client, user, resource):
    post = new_post(client, user, resource)["post"]
    child = new_reply(client, user, post["id"])
    grandchild = new_reply(client, user, child["id"])
    keeper = new_post(client, user, resource)["post"]

    deleted = client.delete(f"/posts/{post['id']}", headers=headers(BIGOTRY, user["id"]))

    assert deleted.status_code == 204
    for gone in (post, child, grandchild):
        assert client.get(f"/posts/{gone['id']}", headers=headers(BIGOTRY)).status_code == 404
    listed = client.get(f"/resources/{resource['id']}/posts", headers=headers(BIGOTRY)).json()["content"]
    assert [i["id"] for i in listed] == [keeper["id"]]
    assert post_count(client, resource) == 1
    assert client.get(f"/posts/{post['id']}/replies", headers=headers(BIGOTRY)).status_code == 404


def test_other_user_cannot_delete(client, user, resource):
    post = new_post(client, user, resource)["post"]
    other = new_user(client)

    assert client.delete(f"/posts/{post['id']}", headers=headers(BIGOTRY, other["id"])).status_code == 403
    assert client.get(f"/posts/{post['id']}", headers=headers(BIGOTRY)).status_code == 200


def test_deleting_twice_is_404(client, user, resource):
    post = new_post(client, user, resource)["post"]
    client.delete(f"/posts/{post['id']}", headers=headers(BIGOTRY, user["id"]))

    assert client.delete(f"/posts/{post['id']}", headers=headers(BIGOTRY, user["id"])).status_code == 404


def test_timestamps_are_iso_utc_with_z(client, user, resource):
    created = new_post(client, user, resource, postTypeId=post_type_id(client), score=1)
    stamps = [created["post"]["createdAt"], created["post"]["updatedAt"], created["flag"]["createdAt"],
              created["flag"]["updatedAt"], resource["createdAt"], user["createdAt"]]

    assert all(TIMESTAMP.match(s) for s in stamps), stamps


def test_post_of_other_domain_is_404_everywhere(client, user, resource):
    post = new_post(client, user, resource)["post"]
    foreign = new_user(client, STANDARD)
    standard = headers(STANDARD, foreign["id"])
    pid = post["id"]

    assert client.get(f"/posts/{pid}", headers=standard).status_code == 404
    assert client.get(f"/posts/{pid}/replies", headers=standard).status_code == 404
    assert client.post(f"/posts/{pid}/replies", json={"userId": foreign["id"], "bodyText": "x"},
                       headers=standard).status_code == 404
    assert client.patch(f"/posts/{pid}", json={"userId": foreign["id"], "bodyText": "x"},
                        headers=standard).status_code == 404
    assert client.delete(f"/posts/{pid}", headers=standard).status_code == 404
    assert client.get(f"/resources/{resource['id']}/posts", headers=standard).status_code == 404
    unchanged = client.get(f"/posts/{pid}", headers=headers(BIGOTRY))
    assert unchanged.status_code == 200
    assert unchanged.json()["bodyText"] == post["bodyText"]
    assert client.get(f"/posts/{pid}/replies", headers=headers(BIGOTRY)).json()["content"] == []


@pytest.mark.parametrize("case", ["resource", "parent", "username", "top-level-resource"])
def test_creating_posts_across_domains_is_404_and_creates_nothing(client, user, resource, case):
    foreign_user = new_user(client, STANDARD)
    foreign_resource = new_resource(client, STANDARD)
    foreign_post = new_post(client, foreign_user, foreign_resource, STANDARD)["post"]
    base = {"username": user["username"], "resourceId": resource["id"], "bodyText": "x"}
    requests = {
        "resource": ("/posts", {**base, "resourceId": foreign_resource["id"]}),
        "parent": ("/posts", {**base, "parentPostId": foreign_post["id"]}),
        "username": ("/posts", {**base, "username": foreign_user["username"]}),
        "top-level-resource": (f"/resources/{foreign_resource['id']}/posts", {"userId": user["id"], "bodyText": "x"}),
    }
    path, body = requests[case]

    response = client.post(path, json=body, headers=headers(BIGOTRY))

    assert response.status_code == 404
    assert user_post_ids(client, user) == []
    assert user_post_ids(client, foreign_user, STANDARD) == [foreign_post["id"]]
    assert post_count(client, resource) == 0
    standard_resource = client.get(f"/resources/{foreign_resource['id']}", headers=headers(STANDARD)).json()
    assert standard_resource["postCount"] == 1


DATA = {"k": "v", "n": [1, 2], "nested": {"a": None}}


def test_data_round_trips_on_all_three_create_endpoints(client, user, resource):
    created = new_post(client, user, resource, data=DATA)["post"]
    top_level = client.post(
        f"/resources/{resource['id']}/posts", json={"userId": user["id"], "bodyText": "t", "data": DATA},
        headers=headers(BIGOTRY),
    ).json()
    reply = client.post(
        f"/posts/{created['id']}/replies", json={"userId": user["id"], "bodyText": "r", "data": DATA},
        headers=headers(BIGOTRY),
    ).json()

    for post in (created, top_level, reply):
        assert post["data"] == DATA
        assert client.get(f"/posts/{post['id']}", headers=headers(BIGOTRY)).json()["data"] == DATA
    listed = client.get(f"/users/{user['id']}/posts", headers=headers(BIGOTRY)).json()["content"]
    assert [p["data"] for p in listed] == [DATA, DATA, DATA]


def test_user_posts_sort_param_overrides_the_default_order(client, user, resource):
    post = new_post(client, user, resource)["post"]
    reply = new_reply(client, user, post["id"])

    ascending = client.get(f"/users/{user['id']}/posts?sort=id", headers=headers(BIGOTRY)).json()["content"]

    assert [p["id"] for p in ascending] == [post["id"], reply["id"]]


def test_reply_and_user_lists_fill_the_list_only_fields(client, user, resource):
    post = new_post(client, user, resource)["post"]
    reply = new_reply(client, user, post["id"])
    flagged = add_flag(client, user, reply["id"], post_type_id(client), 3).json()
    grandchild = new_reply(client, user, reply["id"])

    replies = client.get(f"/posts/{post['id']}/replies", headers=headers(BIGOTRY)).json()["content"]
    mine = client.get(f"/users/{user['id']}/posts", headers=headers(BIGOTRY)).json()["content"]

    for listing in (replies, mine):
        item = next(i for i in listing if i["id"] == reply["id"])
        assert item["replyCount"] == 1
        assert item["resourceDisplayName"] == resource["displayName"]
        assert [f["id"] for f in item["flags"]] == [flagged["id"]]
    assert grandchild["id"] in [i["id"] for i in mine]


def test_deleted_reply_leaves_counts_and_lists(client, user, resource):
    post = new_post(client, user, resource)["post"]
    reply = new_reply(client, user, post["id"])

    client.delete(f"/posts/{reply['id']}", headers=headers(BIGOTRY, user["id"]))

    assert client.get(f"/posts/{post['id']}/replies", headers=headers(BIGOTRY)).json()["content"] == []
    listed = client.get(f"/resources/{resource['id']}/posts", headers=headers(BIGOTRY)).json()["content"]
    assert listed[0]["replyCount"] == 0
    assert user_post_ids(client, user) == [post["id"]]
    assert post_count(client, resource) == 1


def test_writes_on_a_deleted_post_are_404(client, user, resource):
    post = new_post(client, user, resource)["post"]
    client.delete(f"/posts/{post['id']}", headers=headers(BIGOTRY, user["id"]))
    body = {"userId": user["id"], "bodyText": "x"}

    assert client.post(f"/posts/{post['id']}/replies", json=body, headers=headers(BIGOTRY)).status_code == 404
    assert client.patch(f"/posts/{post['id']}", json=body, headers=headers(BIGOTRY)).status_code == 404
    flag = {"userId": user["id"], "postTypeId": post_type_id(client), "score": 1}
    assert client.post(f"/posts/{post['id']}/flags", json=flag, headers=headers(BIGOTRY)).status_code == 404
