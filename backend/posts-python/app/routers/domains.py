from fastapi import APIRouter

from app.db import SessionDep
from app.errors import NotFoundException
from app.repositories import lookups
from app.schemas.common import PathId
from app.schemas.lookups import DomainResponse

router = APIRouter(prefix="/domains")


@router.get("")
def list_domains(session: SessionDep) -> list[DomainResponse]:
    return [DomainResponse.model_validate(d, from_attributes=True) for d in lookups.list_domains(session)]


@router.get("/{id}")
def get_domain(domain_id: PathId, session: SessionDep) -> DomainResponse:
    domain = lookups.get_domain(session, domain_id)
    if domain is None:
        raise NotFoundException.of("Domain", domain_id)
    return DomainResponse.model_validate(domain, from_attributes=True)
