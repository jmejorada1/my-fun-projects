from typing import Sequence

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Domain, PostType, ResourceCategory


def list_domains(session: Session) -> Sequence[Domain]:
    return session.scalars(select(Domain).order_by(Domain.id)).all()


def get_domain(session: Session, domain_id: int) -> Domain | None:
    return session.get(Domain, domain_id)


def find_domain_by_name(session: Session, name: str) -> Domain | None:
    return session.scalars(select(Domain).where(Domain.name == name)).first()


def list_categories(session: Session, domain_id: int) -> Sequence[ResourceCategory]:
    query = select(ResourceCategory).where(ResourceCategory.domain_id == domain_id).order_by(ResourceCategory.id)
    return session.scalars(query).all()


def get_category(session: Session, category_id: int, domain_id: int) -> ResourceCategory | None:
    query = select(ResourceCategory).where(
        ResourceCategory.id == category_id, ResourceCategory.domain_id == domain_id
    )
    return session.scalars(query).first()


def list_post_types(session: Session, domain_id: int) -> Sequence[PostType]:
    return session.scalars(select(PostType).where(PostType.domain_id == domain_id).order_by(PostType.id)).all()


def get_post_type(session: Session, post_type_id: int, domain_id: int) -> PostType | None:
    query = select(PostType).where(PostType.id == post_type_id, PostType.domain_id == domain_id)
    return session.scalars(query).first()
