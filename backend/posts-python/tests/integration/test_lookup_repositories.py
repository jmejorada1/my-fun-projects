import pytest

from app.domain import clear_domain_cache
from app.main import create_api
from app.config import Settings
from app.repositories import lookups
from fastapi.testclient import TestClient
from pg_fixtures import database_url, pytestmark, session_factory  # noqa: F401

BIGOTRY = "imdb/bigotry"
STANDARD = "imdb/standard"


@pytest.fixture
def session(session_factory):
    with session_factory() as session:
        yield session


def domain_id(session, name):
    return lookups.find_domain_by_name(session, name).id


def test_both_imdb_domains_are_listed(session):
    names = {d.name for d in lookups.list_domains(session)}

    assert {BIGOTRY, STANDARD} <= names


def test_get_domain_and_unknown_lookups(session):
    first = lookups.list_domains(session)[0]

    assert lookups.get_domain(session, first.id).name == first.name
    assert lookups.get_domain(session, 999999999) is None
    assert lookups.find_domain_by_name(session, "nope") is None


def test_lists_are_ordered_by_id(session):
    ids = [d.id for d in lookups.list_domains(session)]

    assert ids == sorted(ids)


def test_each_domain_has_ten_categories_without_id_overlap(session):
    bigotry = lookups.list_categories(session, domain_id(session, BIGOTRY))
    standard = lookups.list_categories(session, domain_id(session, STANDARD))

    assert (len(bigotry), len(standard)) == (10, 10)
    assert not {c.id for c in bigotry} & {c.id for c in standard}


def test_category_of_another_domain_is_not_found(session):
    bigotry_id, standard_id = domain_id(session, BIGOTRY), domain_id(session, STANDARD)
    category = lookups.list_categories(session, bigotry_id)[0]

    assert lookups.get_category(session, category.id, bigotry_id).name == category.name
    assert lookups.get_category(session, category.id, standard_id) is None


def test_bigotry_post_types_include_the_flag_kinds(session):
    names = {t.name for t in lookups.list_post_types(session, domain_id(session, BIGOTRY))}

    assert {"racism", "sexism", "lgbtq-phobic"} <= names


def test_post_type_lists_do_not_overlap_between_domains(session):
    bigotry = lookups.list_post_types(session, domain_id(session, BIGOTRY))
    standard = lookups.list_post_types(session, domain_id(session, STANDARD))

    assert standard
    assert not {t.id for t in bigotry} & {t.id for t in standard}
    assert "racism" not in {t.name for t in standard}


def test_post_type_of_another_domain_is_not_found(session):
    bigotry_id, standard_id = domain_id(session, BIGOTRY), domain_id(session, STANDARD)
    racism = next(t for t in lookups.list_post_types(session, bigotry_id) if t.name == "racism")

    assert lookups.get_post_type(session, racism.id, bigotry_id).name == "racism"
    assert lookups.get_post_type(session, racism.id, standard_id) is None


def test_routes_serve_real_rows_end_to_end(session_factory, database_url):
    clear_domain_cache()
    settings = Settings(database_url=database_url, cors_allowed_origins=[], profiles=[])
    client = TestClient(create_api(settings, session_factory))

    categories = client.get("/resource-categories", headers={"X-Domain": BIGOTRY})
    other = client.get(f"/resource-categories/{categories.json()[0]['id']}", headers={"X-Domain": STANDARD})

    assert len(categories.json()) == 10
    assert other.status_code == 404
    clear_domain_cache()
