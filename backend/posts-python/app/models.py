from datetime import datetime, timezone
from typing import Any

from sqlalchemy import BigInteger, ForeignKey, MetaData
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    metadata = MetaData(schema="posts")
    # The ids are BIGINT; an Integer would cast bound ids to int4 and fail on large ones
    type_annotation_map = {int: BigInteger}


class Domain(Base):
    __tablename__ = "domain"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    display_name: Mapped[str]


class ResourceCategory(Base):
    __tablename__ = "resource_category"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    display_name: Mapped[str]
    domain_id: Mapped[int]


class PostType(Base):
    __tablename__ = "post_type"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str]
    domain_id: Mapped[int]


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _created_at(context) -> datetime:
    """On insert, updated_at takes the created_at value, as Spring's auditing does."""
    return context.get_current_parameters()["created_at"]


class Resource(Base):
    __tablename__ = "resource"

    id: Mapped[int] = mapped_column(primary_key=True)
    domain_id: Mapped[int]
    name: Mapped[str]
    display_name: Mapped[str]
    category_id: Mapped[int] = mapped_column(ForeignKey("resource_category.id"))
    data: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(default=_now)
    updated_at: Mapped[datetime] = mapped_column(default=_created_at, onupdate=_now)
    deleted_at: Mapped[datetime | None]

    category: Mapped[ResourceCategory] = relationship(lazy="joined")


class AppUser(Base):
    __tablename__ = "app_user"

    id: Mapped[int] = mapped_column(primary_key=True)
    domain_id: Mapped[int]
    username: Mapped[str]
    email: Mapped[str]
    first_name: Mapped[str | None]
    last_name: Mapped[str | None]
    data: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    created_at: Mapped[datetime] = mapped_column(default=_now)
    updated_at: Mapped[datetime] = mapped_column(default=_created_at, onupdate=_now)


class Post(Base):
    """Read-only for now: only the columns the resource counts and rankings read."""

    __tablename__ = "post"

    id: Mapped[int] = mapped_column(primary_key=True)
    resource_id: Mapped[int]
    domain_id: Mapped[int]
    deleted_at: Mapped[datetime | None]


class PostFlag(Base):
    """Read-only for now, like Post."""

    __tablename__ = "post_flag"

    id: Mapped[int] = mapped_column(primary_key=True)
    post_id: Mapped[int]
    post_type_id: Mapped[int]
    score: Mapped[int]
    domain_id: Mapped[int]
    deleted_at: Mapped[datetime | None]
