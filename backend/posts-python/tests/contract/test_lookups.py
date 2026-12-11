import pytest

from conftest import BIGOTRY, STANDARD, headers


pytestmark = [pytest.mark.contract, pytest.mark.lookups]


def test_domains_include_seeded_domains(client):
    body = client.get("/domains")

    assert body.status_code == 200
    names = {d["name"] for d in body.json()}
    assert {BIGOTRY, STANDARD} <= names


def test_unknown_domain_id_is_404(client):
    assert client.get("/domains/999999999").status_code == 404


def test_domain_by_id_works_without_header(client):
    first = client.get("/domains").json()[0]

    assert client.get(f"/domains/{first['id']}").status_code == 200


def test_each_domain_has_ten_categories_of_its_own(client):
    for domain in (BIGOTRY, STANDARD):
        response = client.get("/resource-categories", headers=headers(domain))

        assert response.status_code == 200
        assert len(response.json()) == 10


def test_category_ids_are_domain_scoped(client):
    bigotry_category = client.get("/resource-categories", headers=headers(BIGOTRY)).json()[0]
    standard_ids = {c["id"] for c in client.get("/resource-categories", headers=headers(STANDARD)).json()}

    assert bigotry_category["id"] not in standard_ids
    assert client.get(f"/resource-categories/{bigotry_category['id']}", headers=headers(BIGOTRY)).status_code == 200
    assert client.get(f"/resource-categories/{bigotry_category['id']}", headers=headers(STANDARD)).status_code == 404


def test_bigotry_post_types_include_flag_kinds(client):
    names = {t["name"] for t in client.get("/post-types", headers=headers(BIGOTRY)).json()}

    assert {"racism", "sexism", "lgbtq-phobic"} <= names


def test_post_type_ids_are_domain_scoped(client):
    racism = next(t for t in client.get("/post-types", headers=headers(BIGOTRY)).json() if t["name"] == "racism")

    assert client.get(f"/post-types/{racism['id']}", headers=headers(BIGOTRY)).status_code == 200
    assert client.get(f"/post-types/{racism['id']}", headers=headers(STANDARD)).status_code == 404


def test_lookups_carry_display_names(client):
    domains = {d["name"]: d["displayName"] for d in client.get("/domains").json()}
    categories = client.get("/resource-categories", headers=headers(BIGOTRY)).json()

    assert domains[BIGOTRY] == "IMDB-BIG"
    assert domains[STANDARD] == "Movie-Meter"
    assert any(c["name"] == "movie" and c["displayName"] == "Movie" for c in categories)
