import secrets

import pytest
from sqlalchemy import URL
from testcontainers.core.container import DockerContainer
from testcontainers.core.network import Network

from app.config import Settings
from app.db import create_session_factory
from docker_support import DB_NAME, POSTGRES_IMAGE, run_flyway, wait_for_postgres

pytestmark = pytest.mark.integration


@pytest.fixture(scope="session")
def database_url():
    password = secrets.token_hex(16)
    with Network() as network:
        container = (
            DockerContainer(POSTGRES_IMAGE)
            .with_network(network)
            .with_network_aliases("postgres")
            .with_env("POSTGRES_DB", DB_NAME)
            .with_env("POSTGRES_USER", "postgres")
            .with_env("POSTGRES_PASSWORD", password)
            .with_exposed_ports(5432)
        )
        with container:
            wait_for_postgres(container)
            exit_code, logs = run_flyway(network, password, "migrate")
            assert exit_code == 0, logs
            yield URL.create(
                "postgresql+psycopg",
                username="postgres",
                password=password,
                host=container.get_container_host_ip(),
                port=int(container.get_exposed_port(5432)),
                database=DB_NAME,
            )


@pytest.fixture(scope="session")
def session_factory(database_url):
    settings = Settings(database_url=database_url, cors_allowed_origins=["http://localhost:4200"], profiles=[])
    return create_session_factory(settings)
