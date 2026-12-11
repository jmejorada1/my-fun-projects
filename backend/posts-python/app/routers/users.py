from fastapi import APIRouter, Response

from app.db import SessionDep
from app.domain import CurrentDomain
from app.schemas.common import PathId
from app.schemas.users import AppUserCreateRequest, AppUserResponse
from app.services import users

router = APIRouter(prefix="/dev/users")


@router.post("", status_code=201)
def create_user(request: AppUserCreateRequest, session: SessionDep, domain: CurrentDomain) -> AppUserResponse:
    return users.create(session, domain, request)


@router.get("")
def list_users(session: SessionDep, domain: CurrentDomain) -> list[AppUserResponse]:
    return users.list_users(session, domain)


@router.get("/by-username/{username}")
def find_by_username(username: str, session: SessionDep, domain: CurrentDomain) -> AppUserResponse:
    return users.find_by_username(session, domain, username)


@router.get("/{id}")
def get_user(user_id: PathId, session: SessionDep, domain: CurrentDomain) -> AppUserResponse:
    return users.get(session, domain, user_id)


@router.delete("/{id}", status_code=204)
def delete_user(user_id: PathId, session: SessionDep, domain: CurrentDomain) -> Response:
    users.delete(session, domain, user_id)
    return Response(status_code=204)
