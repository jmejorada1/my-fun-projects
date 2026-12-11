import pytest

from conftest import BIGOTRY, STANDARD, add_flag, headers, new_post, new_resource, new_user, post_type_id


pytestmark = pytest.mark.contract


@pytest.fixture
def post_and_author(client):
    user = new_user(client)
    return new_post(client, user, new_resource(client))["post"], user


def flags(client, post_id, domain=BIGOTRY):
    return client.get(f"/posts/{post_id}/flags", headers=headers(domain))


def test_add_flag_returns_200(client, post_and_author):
    post, user = post_and_author

    response = add_flag(client, user, post["id"], post_type_id(client), 2)

    assert response.status_code == 200
    assert response.json()["score"] == 2
    assert response.json()["postId"] == post["id"]


def test_same_type_again_updates_the_flag(client, post_and_author):
    post, user = post_and_author
    type_id = post_type_id(client)
    first = add_flag(client, user, post["id"], type_id, 2).json()

    second = add_flag(client, user, post["id"], type_id, 4)

    assert second.status_code == 200
    assert second.json()["id"] == first["id"]
    assert second.json()["score"] == 4
    listed = flags(client, post["id"]).json()
    assert [(f["id"], f["score"]) for f in listed] == [(first["id"], 4)]


def test_different_types_are_separate_flags(client, post_and_author):
    post, user = post_and_author
    add_flag(client, user, post["id"], post_type_id(client, BIGOTRY, "racism"), 1)
    add_flag(client, user, post["id"], post_type_id(client, BIGOTRY, "sexism"), 1)

    assert len(flags(client, post["id"]).json()) == 2


@pytest.mark.parametrize("score", [0, 5])
def test_score_bounds_are_accepted(client, post_and_author, score):
    post, user = post_and_author

    assert add_flag(client, user, post["id"], post_type_id(client), score).status_code == 200


@pytest.mark.parametrize("score", [-1, 6])
def test_score_out_of_range_is_400(client, post_and_author, score):
    post, user = post_and_author

    response = add_flag(client, user, post["id"], post_type_id(client), score)

    assert response.status_code == 400
    expected = "must be greater than or equal to 0" if score < 0 else "must be less than or equal to 5"
    assert response.json()["errors"] == {"score": expected}


def test_missing_user_id_is_400(client, post_and_author):
    post, _ = post_and_author

    response = client.post(
        f"/posts/{post['id']}/flags", json={"postTypeId": post_type_id(client), "score": 1}, headers=headers(BIGOTRY)
    )

    assert response.status_code == 400
    assert response.json()["errors"] == {"userId": "must not be null"}


def test_author_can_remove_a_flag(client, post_and_author):
    post, user = post_and_author
    flag = add_flag(client, user, post["id"], post_type_id(client), 1).json()

    response = client.delete(f"/posts/{post['id']}/flags/{flag['id']}", headers=headers(BIGOTRY, user["id"]))

    assert response.status_code == 204
    assert flags(client, post["id"]).json() == []


def test_other_user_cannot_remove_a_flag(client, post_and_author):
    post, user = post_and_author
    flag = add_flag(client, user, post["id"], post_type_id(client), 1).json()
    other = new_user(client)

    response = client.delete(f"/posts/{post['id']}/flags/{flag['id']}", headers=headers(BIGOTRY, other["id"]))

    assert response.status_code == 403
    assert len(flags(client, post["id"]).json()) == 1


def test_removing_a_flag_twice_is_404(client, post_and_author):
    post, user = post_and_author
    flag = add_flag(client, user, post["id"], post_type_id(client), 1).json()
    path = f"/posts/{post['id']}/flags/{flag['id']}"
    client.delete(path, headers=headers(BIGOTRY, user["id"]))

    assert client.delete(path, headers=headers(BIGOTRY, user["id"])).status_code == 404


def test_flag_of_other_domain_is_404_for_every_operation(client, post_and_author):
    post, user = post_and_author
    flag = add_flag(client, user, post["id"], post_type_id(client), 1).json()
    foreign = new_user(client, STANDARD)
    standard_type = post_type_id(client, STANDARD, "skip-it")

    assert flags(client, post["id"], STANDARD).status_code == 404
    assert add_flag(client, foreign, post["id"], standard_type, 1, STANDARD).status_code == 404
    deleted = client.delete(f"/posts/{post['id']}/flags/{flag['id']}", headers=headers(STANDARD, foreign["id"]))
    assert deleted.status_code == 404
    assert len(flags(client, post["id"]).json()) == 1


def test_flags_of_a_deleted_post_are_404(client, post_and_author):
    post, user = post_and_author
    add_flag(client, user, post["id"], post_type_id(client), 1)
    client.delete(f"/posts/{post['id']}", headers=headers(BIGOTRY, user["id"]))

    assert flags(client, post["id"]).status_code == 404


def test_post_type_of_other_domain_is_404_on_a_same_domain_post(client, post_and_author):
    post, user = post_and_author

    response = add_flag(client, user, post["id"], post_type_id(client, STANDARD, "skip-it"), 1)

    assert response.status_code == 404
    assert flags(client, post["id"]).json() == []


def test_flag_removal_ignores_the_post_in_the_path(client):
    # J5: ownership is checked against the flag's own post, whatever post the URL names
    author_a, author_b = new_user(client), new_user(client)
    resource = new_resource(client)
    post_a = new_post(client, author_a, resource)["post"]
    post_b = new_post(client, author_b, resource)["post"]
    flag_on_b = add_flag(client, author_b, post_b["id"], post_type_id(client), 2).json()
    path = f"/posts/{post_a['id']}/flags/{flag_on_b['id']}"

    refused = client.delete(path, headers=headers(BIGOTRY, author_a["id"]))

    assert refused.status_code == 403
    assert [f["id"] for f in flags(client, post_b["id"]).json()] == [flag_on_b["id"]]
    allowed = client.delete(path, headers=headers(BIGOTRY, author_b["id"]))
    assert allowed.status_code == 204
    assert flags(client, post_b["id"]).json() == []


def test_flag_user_id_is_not_checked_against_users(client, post_and_author):
    # J6: any userId is accepted when flagging
    post, _ = post_and_author

    response = client.post(
        f"/posts/{post['id']}/flags",
        json={"userId": 999999999, "postTypeId": post_type_id(client), "score": 1},
        headers=headers(BIGOTRY),
    )

    assert response.status_code == 200
