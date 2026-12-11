from typing import Annotated

from fastapi import Path
from pydantic import AfterValidator, BaseModel, ConfigDict, Field
from pydantic.alias_generators import to_camel
from pydantic_core import PydanticCustomError


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


def _require_not_blank(value: str | None) -> str:
    if value is None or not value.strip():
        raise PydanticCustomError("not_blank", "must not be blank")
    return value


# Hibernate's @NotBlank rejects null too, so a missing or null value is "must not be blank"
NotBlank = Annotated[str | None, Field(default=None, validate_default=True), AfterValidator(_require_not_blank)]

MAX_LONG = 2**63 - 1
# Java's `Long id`: values outside the long range fail conversion (400)
PathId = Annotated[int, Path(alias="id", ge=-MAX_LONG - 1, le=MAX_LONG)]
