import uuid

from sqlalchemy import text


def _insert(session, sql: str, **params) -> int:
    # Test-only seeding: every caller passes a literal statement and binds its values
    statement = text(sql + " RETURNING id")  # nosemgrep: python.sqlalchemy.security.audit.avoid-sqlalchemy-text.avoid-sqlalchemy-text
    new_id = session.execute(statement, params).scalar_one()
    session.flush()
    return new_id


def unique(prefix: str = "t") -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}"


class Seed:
    """Raw-SQL seeding for the tables Python can't write yet (posts, flags), in an isolated domain."""

    def __init__(self, session) -> None:
        self.session = session
        self.domain_name = unique("dom")
        self.domain_id = _insert(
            session, "INSERT INTO domain (name, display_name) VALUES (:n, 'Test')", n=self.domain_name
        )
        self.category_id = self.category("movie")

    def category(self, name: str) -> int:
        return _insert(
            self.session,
            "INSERT INTO resource_category (name, display_name, domain_id) VALUES (:n, :n, :d)",
            n=name,
            d=self.domain_id,
        )

    def post_type(self, name: str) -> int:
        return _insert(
            self.session, "INSERT INTO post_type (name, domain_id) VALUES (:n, :d)", n=name, d=self.domain_id
        )

    def resource(self, display_name: str = "Title", category_id: int | None = None, name: str | None = None) -> int:
        return _insert(
            self.session,
            "INSERT INTO resource (name, display_name, category_id, domain_id) VALUES (:n, :dn, :c, :d)",
            n=name or unique("r"),
            dn=display_name,
            c=category_id or self.category_id,
            d=self.domain_id,
        )

    def user(self) -> int:
        name = unique("u")
        return _insert(
            self.session,
            "INSERT INTO app_user (username, email, domain_id) VALUES (:n, :e, :d)",
            n=name,
            e=f"{name}@example.com",
            d=self.domain_id,
        )

    def post(self, resource_id: int, user_id: int, deleted: bool = False) -> int:
        return _insert(
            self.session,
            "INSERT INTO post (resource_id, user_id, body_text, domain_id, deleted_at) "
            "VALUES (:r, :u, 'hello', :d, CASE WHEN :x THEN now() END)",
            r=resource_id,
            u=user_id,
            d=self.domain_id,
            x=deleted,
        )

    def flag(self, post_id: int, post_type_id: int, score: int, deleted: bool = False) -> int:
        return _insert(
            self.session,
            "INSERT INTO post_flag (post_id, post_type_id, score, domain_id, deleted_at) "
            "VALUES (:p, :t, :s, :d, CASE WHEN :x THEN now() END)",
            p=post_id,
            t=post_type_id,
            s=score,
            d=self.domain_id,
            x=deleted,
        )

    def flagged_resource(self, post_type_id: int, scores: list[int], display_name: str = "Title") -> int:
        """A resource with one post per score, each flagged once under the type."""
        resource_id, user_id = self.resource(display_name), self.user()
        for score in scores:
            self.flag(self.post(resource_id, user_id), post_type_id, score)
        return resource_id
