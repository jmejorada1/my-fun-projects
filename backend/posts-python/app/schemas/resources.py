from datetime import datetime
from typing import Any

from app.schemas.common import ApiModel, Long, not_blank
from app.schemas.lookups import ResourceCategoryResponse


class ResourceCreateRequest(ApiModel):
    name: not_blank(32)
    display_name: not_blank(512)
    category_id: Long
    data: dict[str, Any] | None = None


class ResourceFlagSummaryEntry(ApiModel):
    post_type_name: str
    average_score: float
    flag_count: int


class ResourceResponse(ApiModel):
    id: int
    name: str
    display_name: str
    category: ResourceCategoryResponse
    created_at: datetime
    updated_at: datetime
    post_count: int
    flag_summary: list[ResourceFlagSummaryEntry]
