from sqlalchemy.orm import Session

from app.domain import DomainRef
from app.errors import NotFoundException
from app.models import AppUser
from app.repositories import users
from app.schemas.users import AppUserCreateRequest, AppUserResponse


def create(session: Session, domain: DomainRef, request: AppUserCreateRequest) -> AppUserResponse:
    # No uniqueness pre-check, which would race; the constraint violation becomes a 409.
    user = AppUser(
        domain_id=domain.id,
        username=request.username,
        email=request.email,
        first_name=request.first_name,
        last_name=request.last_name,
        data=request.data,
    )
    return _to_response(users.save(session, user))


def list_users(session: Session, domain: DomainRef) -> list[AppUserResponse]:
    return [_to_response(user) for user in users.list_users(session, domain.id)]


def get(session: Session, domain: DomainRef, user_id: int) -> AppUserResponse:
    return _to_response(_get_user(session, domain, user_id))


def find_by_username(session: Session, domain: DomainRef, username: str) -> AppUserResponse:
    user = users.find_by_username(session, username, domain.id)
    if user is None:
        raise NotFoundException(f"AppUser with username '{username}' not found")
    return _to_response(user)


def delete(session: Session, domain: DomainRef, user_id: int) -> None:
    users.delete(session, _get_user(session, domain, user_id))


def _get_user(session: Session, domain: DomainRef, user_id: int) -> AppUser:
    user = users.get_user(session, user_id, domain.id)
    if user is None:
        raise NotFoundException.of("AppUser", user_id)
    return user


def _to_response(user: AppUser) -> AppUserResponse:
    return AppUserResponse.model_validate(user, from_attributes=True)
