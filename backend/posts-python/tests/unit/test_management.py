from fastapi.testclient import TestClient

from app import management
from app.management import create_management


class WorkingSession:
    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return None

    def execute(self, statement):
        return None


class BrokenSession(WorkingSession):
    def execute(self, statement):
        raise RuntimeError("db down")


def client_for(session_class) -> TestClient:
    return TestClient(create_management(session_class))


def test_health_and_liveness_are_up():
    client = client_for(WorkingSession)

    assert client.get("/actuator/health").json() == {"status": "UP"}
    assert client.get("/actuator/health/liveness").status_code == 200


def test_readiness_is_up_when_the_database_answers():
    assert client_for(WorkingSession).get("/actuator/health/readiness").json() == {"status": "UP"}


def test_readiness_is_503_when_the_database_fails():
    response = client_for(BrokenSession).get("/actuator/health/readiness")

    assert response.status_code == 503
    assert response.json() == {"status": "DOWN"}


def test_info_reports_unknown_outside_docker(monkeypatch, tmp_path):
    monkeypatch.setattr(management, "BUILD_DIR", tmp_path / "missing")

    build = client_for(WorkingSession).get("/actuator/info").json()["build"]

    assert build == {"name": "posts-python", "version": "unknown", "time": "unknown"}


def test_info_reads_the_files_the_dockerfile_writes(monkeypatch, tmp_path):
    (tmp_path / "APP_VERSION").write_text("0.1.0\n")
    (tmp_path / "BUILD_TIME").write_text("2026-12-10T00:00:00Z\n")
    monkeypatch.setattr(management, "BUILD_DIR", tmp_path)

    build = client_for(WorkingSession).get("/actuator/info").json()["build"]

    assert (build["version"], build["time"]) == ("0.1.0", "2026-12-10T00:00:00Z")


def test_prometheus_endpoint_serves_the_exposition_format():
    response = client_for(WorkingSession).get("/actuator/prometheus")

    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/plain")


def test_anything_else_is_404():
    assert client_for(WorkingSession).get("/actuator/env").status_code == 404
