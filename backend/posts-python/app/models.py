from sqlalchemy import MetaData
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    metadata = MetaData(schema="posts")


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
