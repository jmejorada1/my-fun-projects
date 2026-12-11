from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import text

from app.db import SessionDep
from app.models import Domain
from app.errors import register_error_handlers
from pg_fixtures import database_url, pytestmark, session_factory  # noqa: F401


def build_client(session_factory) -> TestClient:
    app = FastAPI()
    app.state.session_factory = session_factory
    register_error_handlers(app)

    @app.post("/write/{name}")
    def write(name: str, session: SessionDep) -> dict:
        session.execute(text("insert into domain (name, display_name) values (:name, 'x')"), {"name": name})
        return {}

    @app.post("/write-then-fail/{name}")
    def write_then_fail(name: str, session: SessionDep) -> dict:
        session.execute(text("insert into domain (name, display_name) values (:name, 'x')"), {"name": name})
        raise RuntimeError("boom")

    @app.post("/duplicate-at-commit")
    def duplicate_at_commit(session: SessionDep) -> dict:
        session.add(Domain(name="imdb", display_name="again"))
        return {}

    return TestClient(app, raise_server_exceptions=False)


def domain_count(session_factory, name: str) -> int:
    with session_factory() as session:
        return session.execute(text("select count(*) from domain where name = :n"), {"n": name}).scalar_one()


def test_handler_that_returns_commits(session_factory):
    assert build_client(session_factory).post("/write/committed").status_code == 200

    assert domain_count(session_factory, "committed") == 1


def test_handler_that_raises_leaves_no_row(session_factory):
    assert build_client(session_factory).post("/write-then-fail/rolled-back").status_code == 500

    assert domain_count(session_factory, "rolled-back") == 0


def test_unqualified_table_names_resolve_through_the_search_path(session_factory):
    with session_factory() as session:
        assert session.execute(text("select count(*) from domain")).scalar_one() >= 1


def test_failure_at_commit_is_a_409_and_saves_nothing(session_factory):
    response = build_client(session_factory).post("/duplicate-at-commit")

    assert response.status_code == 409
    assert response.json()["detail"] == "The request conflicts with an existing resource or constraint"
    assert domain_count(session_factory, "imdb") == 1
