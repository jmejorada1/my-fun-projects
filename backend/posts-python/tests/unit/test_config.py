import pytest

from app.config import ConfigError, load_settings


def url_of(environ):
    return load_settings(environ).database_url


def test_jdbc_url_is_parsed_into_host_port_and_database():
    url = url_of({"SPRING_DATASOURCE_URL": "jdbc:postgresql://postgres:5432/posts-db"})

    assert (url.host, url.port, url.database) == ("postgres", 5432, "posts-db")


def test_missing_port_defaults_to_5432():
    assert url_of({"SPRING_DATASOURCE_URL": "jdbc:postgresql://h/db"}).port == 5432


def test_defaults_match_javas_application_yml():
    url = url_of({})

    assert (url.host, url.port, url.database, url.username) == ("localhost", 5432, "posts-db", "postgres")
    assert url.password == "P@55w0rd"


@pytest.mark.parametrize(
    "bad", ["jdbc:postgresql://h/db?ssl=true", "postgres://h/db", "jdbc:postgresql://h:notaport/db"]
)
def test_unsupported_jdbc_url_names_the_variable(bad):
    with pytest.raises(ConfigError, match="SPRING_DATASOURCE_URL"):
        load_settings({"SPRING_DATASOURCE_URL": bad})


def test_password_with_special_characters_is_kept_exactly():
    url = url_of({"SPRING_DATASOURCE_PASSWORD": "P@55w0rd:/x"})

    assert "P@55w0rd:/x" in url.render_as_string(hide_password=False).replace("%40", "@").replace("%3A", ":").replace("%2F", "/")
    assert url.password == "P@55w0rd:/x"


def test_cors_origins_are_split_trimmed_and_cleaned():
    assert load_settings({"APP_CORS_ALLOWED_ORIGINS": " a , ,b "}).cors_allowed_origins == ["a", "b"]


def test_cors_origins_default_to_the_dev_frontend():
    assert load_settings({}).cors_allowed_origins == ["http://localhost:4200"]


@pytest.mark.parametrize("profiles,expected", [("dev,prod", True), ("production", False), ("", False)])
def test_prod_profile_needs_an_exact_match(profiles, expected):
    assert load_settings({"SPRING_PROFILES_ACTIVE": profiles}).prod is expected


def test_prod_is_false_when_profiles_are_unset():
    assert load_settings({}).prod is False


def test_username_is_configurable():
    assert url_of({"SPRING_DATASOURCE_USERNAME": "app"}).username == "app"
