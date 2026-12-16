from fastapi import APIRouter

from app.db import SessionDep
from app.domain import CurrentDomain
from app.errors import NotFoundException
from app.repositories import lookups
from app.schemas.common import PathId
from app.schemas.lookups import PostTypeResponse

router = APIRouter(prefix="/post-types")


@router.get("")
def list_post_types(session: SessionDep, domain: CurrentDomain) -> list[PostTypeResponse]:
    rows = lookups.list_post_types(session, domain.id)
    return [PostTypeResponse.model_validate(row, from_attributes=True) for row in rows]


@router.get("/{id}")
def get_post_type(post_type_id: PathId, session: SessionDep, domain: CurrentDomain) -> PostTypeResponse:
    post_type = lookups.get_post_type(session, post_type_id, domain.id)
    if post_type is None:
        raise NotFoundException.of("PostType", post_type_id)
    return PostTypeResponse.model_validate(post_type, from_attributes=True)
