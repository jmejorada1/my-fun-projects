from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Sequence

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Post, PostFlag, PostType, Resource
from app.paging import PageRequest

SORTABLE = {
    "id": Resource.id,
    "name": Resource.name,
    "displayName": Resource.display_name,
    "categoryId": Resource.category_id,
    "createdAt": Resource.created_at,
    "updatedAt": Resource.updated_at,
}


@dataclass(frozen=True)
class FlagSummaryRow:
    resource_id: int
    post_type_name: str
    average_score: float
    flag_count: int


def escape_like_pattern(search: str) -> str:
    return search.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def save(session: Session, resource: Resource) -> Resource:
    session.add(resource)
    session.flush()
    return resource


def find_active(session: Session, resource_id: int, domain_id: int) -> Resource | None:
    query = select(Resource).where(
        Resource.id == resource_id, Resource.domain_id == domain_id, Resource.deleted_at.is_(None)
    )
    return session.scalars(query).first()


def soft_delete(session: Session, resource: Resource) -> None:
    resource.deleted_at = datetime.now(timezone.utc)
    session.flush()


def search(
    session: Session, domain_id: int, category_id: int | None, text: str | None, page: PageRequest
) -> tuple[Sequence[Resource], int]:
    filters = [Resource.domain_id == domain_id, Resource.deleted_at.is_(None)]
    if category_id is not None:
        filters.append(Resource.category_id == category_id)
    if text is not None:
        pattern = "%" + escape_like_pattern(text) + "%"
        filters.append(func.lower(Resource.display_name).like(func.lower(pattern), escape="\\"))
    total = session.scalar(select(func.count()).select_from(Resource).where(*filters)) or 0
    query = (
        select(Resource)
        .where(*filters)
        .order_by(*page.clauses(), Resource.id)
        .offset(page.offset)
        .limit(page.size)
    )
    return session.scalars(query).all(), total


def post_counts(session: Session, resource_ids: Sequence[int], domain_id: int) -> dict[int, int]:
    query = (
        select(Post.resource_id, func.count())
        .where(Post.domain_id == domain_id, Post.resource_id.in_(resource_ids), Post.deleted_at.is_(None))
        .group_by(Post.resource_id)
    )
    return {resource_id: count for resource_id, count in session.execute(query)}


def flag_summaries(session: Session, resource_ids: Sequence[int], domain_id: int) -> list[FlagSummaryRow]:
    query = (
        select(Post.resource_id, PostType.name, func.avg(PostFlag.score), func.count())
        .select_from(PostFlag)
        .join(Post, Post.id == PostFlag.post_id)
        .join(PostType, PostType.id == PostFlag.post_type_id)
        .where(
            PostFlag.domain_id == domain_id,
            PostFlag.deleted_at.is_(None),
            Post.deleted_at.is_(None),
            Post.resource_id.in_(resource_ids),
        )
        .group_by(Post.resource_id, PostType.id, PostType.name)
        .order_by(Post.resource_id, PostType.id)
    )
    return [FlagSummaryRow(rid, name, float(avg), count) for rid, name, avg, count in session.execute(query)]
