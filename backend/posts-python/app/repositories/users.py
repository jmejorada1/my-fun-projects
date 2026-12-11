from typing import Sequence

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import AppUser


def save(session: Session, user: AppUser) -> AppUser:
    session.add(user)
    session.flush()
    return user


def list_users(session: Session, domain_id: int) -> Sequence[AppUser]:
    return session.scalars(select(AppUser).where(AppUser.domain_id == domain_id).order_by(AppUser.id)).all()


def get_user(session: Session, user_id: int, domain_id: int) -> AppUser | None:
    query = select(AppUser).where(AppUser.id == user_id, AppUser.domain_id == domain_id)
    return session.scalars(query).first()


def find_by_username(session: Session, username: str, domain_id: int) -> AppUser | None:
    query = select(AppUser).where(AppUser.username == username, AppUser.domain_id == domain_id)
    return session.scalars(query).first()


def delete(session: Session, user: AppUser) -> None:
    session.delete(user)
    session.flush()
