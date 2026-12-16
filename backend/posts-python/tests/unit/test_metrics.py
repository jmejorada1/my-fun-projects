import pytest

from app.domain import clear_domain_cache
from app.management import create_management
from app.metrics import BUCKETS, outcome_of
from app.repositories import lookups
from fastapi.testclient import TestClient
from support import FakeSessionFactory, make_client, row


@pytest.fixture(autouse=True)
def lookups_work(monkeypatch):
    clear_domain_cache()
    monkeypatch.setattr(lookups, "get_domain", lambda s, i: row(id=i, name="d", display_name="D"))


def scrape() -> str:
    return TestClient(create_management(FakeSessionFactory())).get("/actuator/prometheus").text


def count_lines(text: str, **labels) -> list[str]:
    wanted = [f'{key}="{value}"' for key, value in labels.items()]
    return [
        line
        for line in text.splitlines()
        if line.startswith("http_server_requests_seconds_count{") and all(w in line for w in wanted)
    ]


def test_matched_route_is_recorded_with_its_template():
    make_client().get("/domains/1")

    assert count_lines(
        scrape(), uri="/domains/{id}", status="200", outcome="SUCCESS", exception="none", application="posts"
    )


def test_unmatched_route_is_recorded_as_unknown_client_error():
    make_client().get("/nope")

    assert count_lines(scrape(), uri="UNKNOWN", outcome="CLIENT_ERROR", status="404")


def test_server_error_records_the_exception_class(monkeypatch):
    monkeypatch.setattr(lookups, "get_domain", lambda s, i: 1 / 0)

    make_client().get("/domains/2")

    assert count_lines(scrape(), outcome="SERVER_ERROR", exception="ZeroDivisionError", status="500")


def test_non_standard_method_is_one_unknown_label():
    client = make_client()

    client.request("MKCOL", "/domains/1")
    client.request("BREW", "/domains/1")

    text = scrape()
    assert count_lines(text, method="UNKNOWN", status="405")
    assert 'method="MKCOL"' not in text and 'method="BREW"' not in text


def test_buckets_are_javas_slo_list():
    assert BUCKETS[0] == 0.05 and BUCKETS[-1] == 5.0
    assert 'le="0.05"' in make_and_scrape()


def make_and_scrape() -> str:
    make_client().get("/domains/1")
    return scrape()


def test_created_series_are_off():
    assert "http_server_requests_seconds_created" not in make_and_scrape()


@pytest.mark.parametrize(
    "status,expected",
    [(101, "INFORMATIONAL"), (200, "SUCCESS"), (302, "REDIRECTION"), (404, "CLIENT_ERROR"), (503, "SERVER_ERROR"), (700, "UNKNOWN")],
)
def test_outcome_by_status_class(status, expected):
    assert outcome_of(status) == expected
