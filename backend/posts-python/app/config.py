import re
from dataclasses import dataclass
from typing import Mapping

from sqlalchemy import URL

DEFAULT_JDBC_URL = "jdbc:postgresql://localhost:5432/posts-db"
JDBC_URL = re.compile(r"^jdbc:postgresql://(?P<host>[^/:?]+)(:(?P<port>[^/?]*))?/(?P<database>[^/?]+)$")


class ConfigError(Exception):
    pass


@dataclass(frozen=True)
class Settings:
    database_url: URL
    cors_allowed_origins: list[str]
    profiles: list[str]

    @property
    def prod(self) -> bool:
        return "prod" in self.profiles


def load_settings(environ: Mapping[str, str]) -> Settings:
    return Settings(
        database_url=database_url(environ),
        cors_allowed_origins=split_list(environ.get("APP_CORS_ALLOWED_ORIGINS", "http://localhost:4200")),
        profiles=split_list(environ.get("SPRING_PROFILES_ACTIVE", "")),
    )


def split_list(value: str) -> list[str]:
    return [item.strip() for item in value.split(",") if item.strip()]


def database_url(environ: Mapping[str, str]) -> URL:
    host, port, database = parse_jdbc_url(environ.get("SPRING_DATASOURCE_URL", DEFAULT_JDBC_URL))
    return URL.create(
        "postgresql+psycopg",
        username=environ.get("SPRING_DATASOURCE_USERNAME", "postgres"),
        # Q7: the same local-dev default as Java's application.yml
        password=environ.get("SPRING_DATASOURCE_PASSWORD", "P@55w0rd"),  # nosemgrep
        host=host,
        port=port,
        database=database,
    )


def parse_jdbc_url(url: str) -> tuple[str, int, str]:
    match = JDBC_URL.match(url)
    if not match:
        raise ConfigError(
            "SPRING_DATASOURCE_URL must look like jdbc:postgresql://<host>[:<port>]/<db> "
            "(query parameters are not supported)"
        )
    port = match.group("port")
    if port is None:
        return match.group("host"), 5432, match.group("database")
    if not port.isdigit():
        raise ConfigError("SPRING_DATASOURCE_URL has a port that is not a number")
    return match.group("host"), int(port), match.group("database")
