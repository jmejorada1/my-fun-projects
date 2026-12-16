from typing import Sequence

from sqlalchemy.orm import Session

from app.domain import DomainRef
from app.errors import NotFoundException
from app.models import Resource
from app.paging import PageRequest
from app.repositories import lookups, resources
from app.schemas.lookups import ResourceCategoryResponse
from app.schemas.resources import ResourceCreateRequest, ResourceFlagSummaryEntry, ResourceResponse


def create(session: Session, domain: DomainRef, request: ResourceCreateRequest) -> ResourceResponse:
    category = lookups.get_category(session, request.category_id, domain.id)
    if category is None:
        raise NotFoundException.of("ResourceCategory", request.category_id)
    # No uniqueness pre-check, which would race; the constraint violation becomes a 409.
    resource = Resource(
        domain_id=domain.id,
        name=request.name,
        display_name=request.display_name,
        category=category,
        data=request.data,
    )
    resources.save(session, resource)
    return _to_response(resource, 0, [])


def get(session: Session, domain: DomainRef, resource_id: int) -> ResourceResponse:
    resource = _get_active(session, domain, resource_id)
    return _enrich(session, domain, [resource])[0]


def list_page(
    session: Session, domain: DomainRef, category_id: int | None, search: str | None, page: PageRequest
) -> tuple[list[ResourceResponse], int]:
    found, total = resources.search(session, domain.id, category_id, search, page)
    return _enrich(session, domain, found), total


def soft_delete(session: Session, domain: DomainRef, resource_id: int) -> None:
    resources.soft_delete(session, _get_active(session, domain, resource_id))


def _get_active(session: Session, domain: DomainRef, resource_id: int) -> Resource:
    resource = resources.find_active(session, resource_id, domain.id)
    if resource is None:
        raise NotFoundException.of("Resource", resource_id)
    return resource


def _enrich(session: Session, domain: DomainRef, found: Sequence[Resource]) -> list[ResourceResponse]:
    if not found:
        return []
    ids = [resource.id for resource in found]
    counts = resources.post_counts(session, ids, domain.id)
    summaries: dict[int, list[ResourceFlagSummaryEntry]] = {}
    for row in resources.flag_summaries(session, ids, domain.id):
        entry = ResourceFlagSummaryEntry(
            post_type_name=row.post_type_name, average_score=row.average_score, flag_count=row.flag_count
        )
        summaries.setdefault(row.resource_id, []).append(entry)
    return [_to_response(r, counts.get(r.id, 0), summaries.get(r.id, [])) for r in found]


def _to_response(resource: Resource, post_count: int, flag_summary: list[ResourceFlagSummaryEntry]) -> ResourceResponse:
    return ResourceResponse(
        id=resource.id,
        name=resource.name,
        display_name=resource.display_name,
        category=ResourceCategoryResponse.model_validate(resource.category, from_attributes=True),
        created_at=resource.created_at,
        updated_at=resource.updated_at,
        post_count=post_count,
        flag_summary=flag_summary,
    )
