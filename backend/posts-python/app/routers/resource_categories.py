from fastapi import APIRouter

from app.db import SessionDep
from app.domain import CurrentDomain
from app.errors import NotFoundException
from app.repositories import lookups
from app.schemas.common import PathId
from app.schemas.lookups import ResourceCategoryResponse

router = APIRouter(prefix="/resource-categories")


@router.get("")
def list_categories(session: SessionDep, domain: CurrentDomain) -> list[ResourceCategoryResponse]:
    rows = lookups.list_categories(session, domain.id)
    return [ResourceCategoryResponse.model_validate(row, from_attributes=True) for row in rows]


@router.get("/{id}")
def get_category(category_id: PathId, session: SessionDep, domain: CurrentDomain) -> ResourceCategoryResponse:
    category = lookups.get_category(session, category_id, domain.id)
    if category is None:
        raise NotFoundException.of("ResourceCategory", category_id)
    return ResourceCategoryResponse.model_validate(category, from_attributes=True)
