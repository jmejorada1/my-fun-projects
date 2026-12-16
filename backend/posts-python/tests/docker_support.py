import time
from pathlib import Path

from testcontainers.core.container import DockerContainer
from testcontainers.core.network import Network

REPO_ROOT = Path(__file__).resolve().parents[3]
MIGRATIONS_DIR = REPO_ROOT / "backend/posts/src/main/resources/db/migration"
POSTGRES_IMAGE = "postgres:16-alpine"
FLYWAY_IMAGE = "flyway/flyway:12.4.0-alpine"
DB_NAME = "posts-db"


def container_logs(container: DockerContainer) -> str:
    return b"".join(part for part in container.get_logs() if part).decode()


def wait_for_postgres(container: DockerContainer, timeout: float = 60) -> None:
    deadline = time.time() + timeout
    while time.time() < deadline:
        code, _ = container.exec(["pg_isready", "-U", "postgres", "-d", DB_NAME, "-h", "localhost"])
        if code == 0:
            return
        time.sleep(0.5)
    raise RuntimeError("Postgres did not become ready:\n" + container.get_logs()[0].decode())


def run_flyway(network: Network, password: str, command: str) -> tuple[int, str]:
    """Runs one Flyway CLI command to completion and returns (exit code, logs)."""
    container = (
        DockerContainer(FLYWAY_IMAGE)
        .with_network(network)
        .with_env("FLYWAY_PASSWORD", password)
        .with_volume_mapping(str(MIGRATIONS_DIR), "/flyway/sql", "ro")
        .with_command(
            [
                f"-url=jdbc:postgresql://postgres:5432/{DB_NAME}",
                "-user=postgres",
                "-schemas=posts",
                "-defaultSchema=posts",
                "-createSchemas=true",
                "-locations=filesystem:/flyway/sql",
                command,
            ]
        )
    )
    container.start()
    try:
        exit_code = container.get_wrapped_container().wait(timeout=180)["StatusCode"]
        return exit_code, container_logs(container)
    finally:
        container.stop()
