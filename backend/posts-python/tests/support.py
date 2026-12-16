from types import SimpleNamespace

from fastapi.testclient import TestClient
from sqlalchemy import URL

from app.config import Settings
from app.main import create_api

ALLOWED_ORIGIN = "http://localhost:4200"


class FakeSession:
    def __init__(self) -> None:
        self.committed = False
        self.rolled_back = False

    def __enter__(self) -> "FakeSession":
        return self

    def __exit__(self, *exc) -> None:
        return None

    def commit(self) -> None:
        self.committed = True

    def rollback(self) -> None:
        self.rolled_back = True


class FakeSessionFactory:
    def __init__(self) -> None:
        self.sessions: list[FakeSession] = []

    def __call__(self) -> FakeSession:
        session = FakeSession()
        self.sessions.append(session)
        return session


def settings(origins: list[str] | None = None, profiles: list[str] | None = None) -> Settings:
    return Settings(
        database_url=URL.create("postgresql+psycopg", host="localhost", database="posts-db"),
        cors_allowed_origins=origins if origins is not None else [ALLOWED_ORIGIN],
        profiles=profiles or [],
    )


def make_client(session_factory=None, configure=None) -> TestClient:
    app = create_api(settings(), session_factory or FakeSessionFactory())
    if configure:
        configure(app)
    return TestClient(app, raise_server_exceptions=False)


def row(**fields) -> SimpleNamespace:
    return SimpleNamespace(**fields)


def fake_domain(monkeypatch, name="imdb/bigotry", domain_id=1) -> None:
    from app.domain import clear_domain_cache
    from app.repositories import lookups

    clear_domain_cache()
    monkeypatch.setattr(lookups, "find_domain_by_name", lambda s, n: row(id=domain_id, name=name) if n == name else None)
