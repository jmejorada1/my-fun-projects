from typing import Annotated

from fastapi import APIRouter, Query, Response
from pydantic import BeforeValidator

from app.db import SessionDep
from app.domain import CurrentDomain
from app.paging import PageRequest, page_json
from app.repositories.resources import SORTABLE
from app.schemas.common import Long, PathId
from app.schemas.resources import ResourceCreateRequest, ResourceResponse
from app.services import resources

router = APIRouter(prefix="/resources")


def _empty_as_none(value: str | None) -> str | None:
    # Spring converts an empty value for an optional Long to null
    return None if value == "" else value


CategoryIdQuery = Annotated[Long | None, BeforeValidator(_empty_as_none), Query(alias="categoryId")]


@router.post("", status_code=201)
def create_resource(request: ResourceCreateRequest, session: SessionDep, domain: CurrentDomain) -> ResourceResponse:
    return resources.create(session, domain, request)


@router.get("")
def list_resources(
    session: SessionDep,
    domain: CurrentDomain,
    category_id: CategoryIdQuery = None,
    search: str | None = None,
    page: str | None = None,
    size: str | None = None,
    sort: Annotated[list[str], Query()] = [],
) -> dict:
    page_request = PageRequest.from_query(page, size, sort, SORTABLE)
    items, total = resources.list_page(session, domain, category_id, search, page_request)
    return page_json([item.model_dump(by_alias=True, mode="json") for item in items], total, page_request)


@router.get("/{id}")
def get_resource(resource_id: PathId, session: SessionDep, domain: CurrentDomain) -> ResourceResponse:
    return resources.get(session, domain, resource_id)


@router.delete("/{id}", status_code=204)
def delete_resource(resource_id: PathId, session: SessionDep, domain: CurrentDomain) -> Response:
    resources.soft_delete(session, domain, resource_id)
    return Response(status_code=204)
