import pytest

from conftest import BIGOTRY, STANDARD, add_flag, headers, new_post, new_reply, new_resource, new_user, post_type_id


pytestmark = pytest.mark.contract


def rankings(client, domain=STANDARD) -> dict:
    body = client.get("/rankings", headers=headers(domain)).json()
    return {entry["postType"]["name"]: entry["resources"] for entry in body}


def flagged_resource(client, user, type_id, score, domain=STANDARD):
    resource = new_resource(client, domain)
    new_post(client, user, resource, domain, postTypeId=type_id, score=score)
    return resource


@pytest.mark.resources
def test_every_post_type_appears_once(client):
    body = client.get("/rankings", headers=headers(STANDARD)).json()
    names = [entry["postType"]["name"] for entry in body]
    expected = [t["name"] for t in client.get("/post-types", headers=headers(STANDARD)).json()]

    assert sorted(names) == sorted(expected)


@pytest.mark.resources
def test_post_type_without_flags_has_empty_resources(client):
    assert rankings(client)["it-was-okay"] == []


def test_ranking_is_ordered_by_average_then_flag_count_and_capped_at_five(client):
    user = new_user(client, STANDARD)
    type_id = post_type_id(client, STANDARD, "i-loved-it")
    first = flagged_resource(client, user, type_id, 5)
    later = flagged_resource(client, user, type_id, 5)
    lower = [flagged_resource(client, user, type_id, s) for s in (4, 3, 2, 1, 0)]
    reply = new_reply(client, user, new_post(client, user, later, STANDARD)["post"]["id"], STANDARD)
    add_flag(client, user, reply["id"], type_id, 5, STANDARD)

    ranked = rankings(client)["i-loved-it"]

    assert [r["resource"]["id"] for r in ranked] == [later["id"], first["id"]] + [r["id"] for r in lower[:3]]
    assert [r["flagCount"] for r in ranked] == [2, 1, 1, 1, 1]
    assert [r["averageScore"] for r in ranked] == [5.0, 5.0, 4.0, 3.0, 2.0]


def test_average_score_is_fractional_in_rankings_and_flag_summary(client):
    user = new_user(client, STANDARD)
    type_id = post_type_id(client, STANDARD, "i-enjoyed-it")
    resource = flagged_resource(client, user, type_id, 4)
    reply = new_reply(client, user, client.get(
        f"/resources/{resource['id']}/posts", headers=headers(STANDARD)).json()["content"][0]["id"], STANDARD)
    add_flag(client, user, reply["id"], type_id, 1, STANDARD)

    entry = next(r for r in rankings(client)["i-enjoyed-it"] if r["resource"]["id"] == resource["id"])
    summary = client.get(f"/resources/{resource['id']}", headers=headers(STANDARD)).json()["flagSummary"]

    assert (entry["averageScore"], entry["flagCount"]) == (2.5, 2)
    assert summary == [{"postTypeName": "i-enjoyed-it", "averageScore": 2.5, "flagCount": 2}]


def test_removed_flag_leaves_rankings_and_flag_summary(client):
    user = new_user(client, STANDARD)
    type_id = post_type_id(client, STANDARD, "i-enjoyed-it")
    resource = new_resource(client, STANDARD)
    post = new_post(client, user, resource, STANDARD)["post"]
    flag = add_flag(client, user, post["id"], type_id, 3, STANDARD).json()

    client.delete(f"/posts/{post['id']}/flags/{flag['id']}", headers=headers(STANDARD, user["id"]))

    assert resource["id"] not in [r["resource"]["id"] for r in rankings(client)["i-enjoyed-it"]]
    assert client.get(f"/resources/{resource['id']}", headers=headers(STANDARD)).json()["flagSummary"] == []


def test_deleted_posts_and_resources_are_not_ranked(client):
    user = new_user(client)
    type_id = post_type_id(client, BIGOTRY, "sexism")
    control = flagged_resource(client, user, type_id, 5, BIGOTRY)
    deleted_post = flagged_resource(client, user, type_id, 5, BIGOTRY)
    deleted_resource = flagged_resource(client, user, type_id, 5, BIGOTRY)
    listing = client.get(f"/resources/{deleted_post['id']}/posts", headers=headers(BIGOTRY)).json()
    client.delete(f"/posts/{listing['content'][0]['id']}", headers=headers(BIGOTRY, user["id"]))
    client.delete(f"/resources/{deleted_resource['id']}", headers=headers(BIGOTRY))

    ids = {r["resource"]["id"] for r in rankings(client, BIGOTRY)["sexism"]}

    assert control["id"] in ids
    assert deleted_post["id"] not in ids
    assert deleted_resource["id"] not in ids


def test_rankings_are_domain_scoped(client):
    user = new_user(client)
    resource = flagged_resource(client, user, post_type_id(client, BIGOTRY, "sexism"), 5, BIGOTRY)

    standard_ids = {r["resource"]["id"] for rows in rankings(client, STANDARD).values() for r in rows}

    assert resource["id"] not in standard_ids


def test_ranked_flag_count_includes_replies(client):
    user = new_user(client)
    type_id = post_type_id(client, BIGOTRY, "no-bigotry")
    resource = new_resource(client)
    post = new_post(client, user, resource, postTypeId=type_id, score=5)["post"]
    reply = new_reply(client, user, post["id"])
    add_flag(client, user, reply["id"], type_id, 5)

    ranked = {r["resource"]["id"]: r for r in rankings(client, BIGOTRY)["no-bigotry"]}

    assert ranked[resource["id"]]["flagCount"] == 2
