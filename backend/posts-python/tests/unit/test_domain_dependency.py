import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.domain import CurrentDomain, clear_domain_cache, current_domain
from app.errors import InvalidRequestException, register_error_handlers
from app.repositories import lookups
from support import FakeSessionFactory, row


@pytest.fixture(autouse=True)
def fresh_cache():
    clear_domain_cache()
    yield
    clear_domain_cache()


@pytest.fixture
def lookup_calls(monkeypatch):
    calls = []

    def find(session, name):
        calls.append(name)
        return row(id=1, name=name) if name == "known" else None

    monkeypatch.setattr(lookups, "find_domain_by_name", find)
    return calls


@pytest.fixture
def client():
    app = FastAPI()
    app.state.session_factory = FakeSessionFactory()
    register_error_handlers(app)

    @app.get("/scoped")
    def scoped(domain: CurrentDomain) -> dict:
        return {"id": domain.id, "name": domain.name}

    return TestClient(app)


@pytest.mark.parametrize("headers", [{}, {"X-Domain": ""}])
def test_missing_or_empty_header_is_400(client, lookup_calls, headers):
    response = client.get("/scoped", headers=headers)

    assert response.status_code == 400
    assert response.json()["detail"] == "Required header 'X-Domain' is not present."


def test_blank_header_is_rejected():
    # httpx refuses to send "  ", so call the dependency directly
    with pytest.raises(InvalidRequestException):
        current_domain(None, "  ")


def test_unknown_domain_is_404_naming_it(client, lookup_calls):
    response = client.get("/scoped", headers={"X-Domain": "nope"})

    assert response.status_code == 404
    assert response.json()["detail"] == "Domain 'nope' not found"


def test_unknown_domain_is_never_cached(client, lookup_calls):
    client.get("/scoped", headers={"X-Domain": "nope"})
    client.get("/scoped", headers={"X-Domain": "nope"})

    assert lookup_calls == ["nope", "nope"]


def test_known_domain_is_looked_up_once(client, lookup_calls):
    first = client.get("/scoped", headers={"X-Domain": "known"})
    second = client.get("/scoped", headers={"X-Domain": "known"})

    assert first.json() == second.json() == {"id": 1, "name": "known"}
    assert lookup_calls == ["known"]
