import os
import re
import secrets
import time
import uuid
from pathlib import Path

import httpx
import pytest
from testcontainers.core.container import DockerContainer
from testcontainers.core.network import Network

REPO_ROOT = Path(__file__).resolve().parents[4]
MIGRATIONS_DIR = REPO_ROOT / "backend/posts/src/main/resources/db/migration"
POSTGRES_IMAGE = "postgres:16-alpine"
FLYWAY_IMAGE = "flyway/flyway:12.4.0-alpine"
DB_NAME = "posts-db"
ALLOWED_ORIGIN = "http://localhost:4200"
BIGOTRY = "imdb/bigotry"
STANDARD = "imdb/standard"
# Ranking tests reserve these post types, so no other test may flag them:
# standard it-was-okay (stays empty), i-enjoyed-it (averages), i-loved-it (order and cap);
# bigotry sexism and no-bigotry.
LEAKY = re.compile(r"select |insert |update |uk_|fk_|_key|violates|hibernate|sql", re.IGNORECASE)
TIMESTAMP = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$")


def backend_name() -> str:
    name = os.environ.get("CONTRACT_BACKEND")
    if name not in ("java", "python"):
        pytest.exit("CONTRACT_BACKEND must be 'java' or 'python' (run scripts/posts-contract-test.sh)", returncode=2)
    return name


def unique(prefix: str = "ct") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:12]}"


def start_postgres(network: Network, password: str) -> DockerContainer:
    container = (
        DockerContainer(POSTGRES_IMAGE)
        .with_network(network)
        .with_network_aliases("postgres")
        .with_env("POSTGRES_DB", DB_NAME)
        .with_env("POSTGRES_USER", "postgres")
        .with_env("POSTGRES_PASSWORD", password)
    )
    container.start()
    wait_for_postgres(container)
    return container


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


def start_backend(network: Network, password: str, image: str) -> DockerContainer:
    container = (
        DockerContainer(image)
        .with_network(network)
        .with_env("SPRING_DATASOURCE_URL", f"jdbc:postgresql://postgres:5432/{DB_NAME}")
        .with_env("SPRING_DATASOURCE_USERNAME", "postgres")
        .with_env("SPRING_DATASOURCE_PASSWORD", password)
        .with_env("APP_CORS_ALLOWED_ORIGINS", ALLOWED_ORIGIN)
    )
    container.ports = {"8080": ("127.0.0.1", None), "8081": ("127.0.0.1", None)}
    container.start()
    wait_until_ready(container)
    return container


def wait_until_ready(container: DockerContainer, timeout: float = 180) -> None:
    url = f"http://{container.get_container_host_ip()}:{container.get_exposed_port(8081)}/actuator/health/readiness"
    deadline = time.time() + timeout
    while time.time() < deadline:
        container.reload()
        if container.status == "exited":
            raise RuntimeError("Backend exited during startup. Container logs:\n" + container_logs(container))
        try:
            if httpx.get(url, timeout=2).status_code == 200:
                return
        except httpx.HTTPError:
            pass
        time.sleep(1)
    raise RuntimeError(f"Backend not ready after {timeout:.0f}s. Container logs:\n{container_logs(container)}")


def container_logs(container: DockerContainer) -> str:
    return b"".join(part for part in container.get_logs() if part).decode()


def base_url(container: DockerContainer) -> str:
    return f"http://{container.get_container_host_ip()}:{container.get_exposed_port(8080)}"


@pytest.fixture(scope="session")
def backend_image() -> str:
    image = os.environ.get("CONTRACT_IMAGE")
    if not image:
        pytest.exit("CONTRACT_IMAGE is required (run scripts/posts-contract-test.sh)", returncode=2)
    return image


@pytest.fixture(scope="session")
def db_password() -> str:
    return secrets.token_hex(16)


@pytest.fixture(scope="session")
def network():
    with Network() as net:
        yield net


@pytest.fixture(scope="session")
def postgres(network, db_password):
    container = start_postgres(network, db_password)
    yield container
    container.stop()


@pytest.fixture(scope="session")
def flyway_migrated(network, postgres, db_password):
    exit_code, logs = run_flyway(network, db_password, "migrate")
    if exit_code != 0:
        pytest.exit(f"Flyway CLI migrate failed (exit {exit_code}):\n{logs}", returncode=2)


@pytest.fixture(scope="session")
def backend(network, postgres, flyway_migrated, db_password, backend_image):
    container = start_backend(network, db_password, backend_image)
    yield container
    container.stop()


@pytest.fixture(scope="session")
def client(backend):
    with httpx.Client(base_url=base_url(backend), timeout=30) as http:
        yield http


def headers(domain: str, user_id: int | None = None) -> dict[str, str]:
    result = {"X-Domain": domain}
    if user_id is not None:
        result["X-User-Id"] = str(user_id)
    return result


def new_user(client: httpx.Client, domain: str = BIGOTRY, **overrides) -> dict:
    name = unique()
    body = {"username": name, "email": f"{name}@example.com", **overrides}
    response = client.post("/dev/users", json=body, headers=headers(domain))
    assert response.status_code == 201, response.text
    return response.json()


def category_id(client: httpx.Client, domain: str = BIGOTRY, name: str = "movie") -> int:
    categories = client.get("/resource-categories", headers=headers(domain)).json()
    return next(c["id"] for c in categories if c["name"] == name)


def new_resource(client: httpx.Client, domain: str = BIGOTRY, **overrides) -> dict:
    name = unique()
    body = {"name": name, "displayName": f"Title {name}", "categoryId": category_id(client, domain), **overrides}
    response = client.post("/resources", json=body, headers=headers(domain))
    assert response.status_code == 201, response.text
    return response.json()


def post_type_id(client: httpx.Client, domain: str = BIGOTRY, name: str = "racism") -> int:
    types = client.get("/post-types", headers=headers(domain)).json()
    return next(t["id"] for t in types if t["name"] == name)


def new_post(client: httpx.Client, user: dict, resource: dict, domain: str = BIGOTRY, **overrides) -> dict:
    """Creates a post through POST /posts and returns the PostCreateResponse."""
    body = {"username": user["username"], "resourceId": resource["id"], "bodyText": "hello", **overrides}
    response = client.post("/posts", json=body, headers=headers(domain))
    assert response.status_code == 201, response.text
    return response.json()


def new_reply(client: httpx.Client, user: dict, parent_id: int, domain: str = BIGOTRY) -> dict:
    response = client.post(
        f"/posts/{parent_id}/replies", json={"userId": user["id"], "bodyText": "reply"}, headers=headers(domain)
    )
    assert response.status_code == 201, response.text
    return response.json()


def add_flag(client: httpx.Client, user: dict, post_id: int, type_id: int, score: int, domain: str = BIGOTRY):
    return client.post(
        f"/posts/{post_id}/flags",
        json={"userId": user["id"], "postTypeId": type_id, "score": score},
        headers=headers(domain),
    )


def user_post_ids(client: httpx.Client, user: dict, domain: str = BIGOTRY) -> list[int]:
    page = client.get(f"/users/{user['id']}/posts", headers=headers(domain)).json()
    return [post["id"] for post in page["content"]]
