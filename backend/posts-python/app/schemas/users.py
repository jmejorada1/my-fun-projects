from datetime import datetime
from typing import Annotated, Any

from pydantic import Field

from app.schemas.common import ApiModel, email, not_blank


class AppUserCreateRequest(ApiModel):
    username: not_blank(64)
    email: email(255)
    first_name: Annotated[str | None, Field(max_length=128)] = None
    last_name: Annotated[str | None, Field(max_length=128)] = None
    data: dict[str, Any] | None = None


class AppUserResponse(ApiModel):
    id: int
    username: str
    email: str
    first_name: str | None
    last_name: str | None
    created_at: datetime
    updated_at: datetime
