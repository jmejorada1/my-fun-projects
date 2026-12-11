import re
import secrets

import pytest
from testcontainers.core.network import Network

from conftest import (
    DB_NAME,
    MIGRATIONS_DIR,
    backend_name,
    run_flyway,
    start_backend,
    start_postgres,
)

pytestmark = pytest.mark.contract

HISTORY_QUERY = "SELECT version, checksum, success FROM posts.flyway_schema_history ORDER BY installed_rank"


def history_rows(postgres) -> list[str]:
    code, output = postgres.exec(["psql", "-U", "postgres", "-d", DB_NAME, "-At", "-c", HISTORY_QUERY])
    assert code == 0, output
    return output.decode().strip().splitlines()


def file_versions() -> list[str]:
    versions = [re.match(r"V(\d+)__", p.name).group(1) for p in MIGRATIONS_DIR.glob("V*.sql")]
    return sorted(versions, key=int)


@pytest.mark.resources
def test_cli_history_matches_files(postgres, backend):
    rows = [row.split("|") for row in history_rows(postgres) if row.split("|")[0]]

    assert [row[0] for row in rows] == file_versions()
    assert all(row[2] == "t" for row in rows)


@pytest.mark.resources
def test_java_first_then_cli_validates(backend_image):
    if backend_name() != "java":
        pytest.skip("Java-first migration order only applies to the Java backend")
    password = secrets.token_hex(16)
    with Network() as network:
        postgres = start_postgres(network, password)
        try:
            java = start_backend(network, password, backend_image)
            try:
                before = history_rows(postgres)
                validate_code, validate_logs = run_flyway(network, password, "validate")
                migrate_code, migrate_logs = run_flyway(network, password, "migrate")
                after = history_rows(postgres)
            finally:
                java.stop()
        finally:
            postgres.stop()

    assert validate_code == 0, validate_logs
    assert migrate_code == 0, migrate_logs
    assert before == after
    assert len([row for row in before if row.split("|")[0]]) == len(file_versions())
