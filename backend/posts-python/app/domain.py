from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Header

from app.db import SessionDep
from app.errors import InvalidRequestException, NotFoundException
from app.repositories import lookups


@dataclass(frozen=True)
class DomainRef:
    id: int
    name: str


_cache: dict[str, DomainRef] = {}


def clear_domain_cache() -> None:
    _cache.clear()


def current_domain(session: SessionDep, x_domain: Annotated[str | None, Header()] = None) -> DomainRef:
    if x_domain is None or not x_domain.strip():
        raise InvalidRequestException("Required header 'X-Domain' is not present.")
    cached = _cache.get(x_domain)
    if cached:
        return cached
    domain = lookups.find_domain_by_name(session, x_domain)
    if domain is None:
        raise NotFoundException(f"Domain '{x_domain}' not found")
    ref = DomainRef(domain.id, domain.name)
    _cache[x_domain] = ref
    return ref


CurrentDomain = Annotated[DomainRef, Depends(current_domain)]
