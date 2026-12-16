import pytest

from app.domain import clear_domain_cache
from app.repositories import lookups, rankings
from support import fake_domain, make_client, row

HEADERS = {"X-Domain": "imdb/bigotry"}


@pytest.fixture(autouse=True)
def fakes(monkeypatch):
    fake_domain(monkeypatch)
    monkeypatch.setattr(lookups, "list_post_types", lambda s, d: [row(id=1, name="racism"), row(id=2, name="sexism")])
    yield
    clear_domain_cache()


def test_every_post_type_is_listed_with_its_ranked_resources(monkeypatch):
    monkeypatch.setattr(
        rankings,
        "top_ranked_by_post_type",
        lambda s, d: [rankings.RankingRow(2, "sexism", 7, "dune", "Dune", 2.5, 2)],
    )

    body = make_client().get("/rankings", headers=HEADERS).json()

    assert body == [
        {"postType": {"id": 1, "name": "racism"}, "resources": []},
        {
            "postType": {"id": 2, "name": "sexism"},
            "resources": [
                {"resource": {"id": 7, "name": "dune", "displayName": "Dune"}, "averageScore": 2.5, "flagCount": 2}
            ],
        },
    ]


def test_rankings_need_the_domain_header():
    assert make_client().get("/rankings").status_code == 400
