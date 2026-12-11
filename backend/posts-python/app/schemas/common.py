import re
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


def not_blank(max_length: int | None = None):
    # Hibernate's @NotBlank rejects null too, so a missing or null value is "must not be blank".
    # The length limit sits inside the type so it is checked before the after-validators.
    return Annotated[
        str | None, Field(default=None, max_length=max_length, validate_default=True), AfterValidator(_require_not_blank)
    ]


NotBlank = not_blank()

# Approximates Hibernate's @Email: one @, non-empty local part and domain, no whitespace
EMAIL_PATTERN = re.compile(r"[^@\s]+@[^@\s]+")


def _require_well_formed_email(value: str) -> str:
    if not EMAIL_PATTERN.fullmatch(value):
        raise PydanticCustomError("email", "must be a well-formed email address")
    return value


def email(max_length: int | None = None):
    return Annotated[not_blank(max_length), AfterValidator(_require_well_formed_email)]


Email = email()

MAX_LONG = 2**63 - 1


def _require_long(value: int) -> int:
    # Jackson fails to read a number outside the long range; the *_parsing type makes it "Failed to read request"
    if not -MAX_LONG - 1 <= value <= MAX_LONG:
        raise PydanticCustomError("long_parsing", "out of the long range")
    return value


Long = Annotated[int, AfterValidator(_require_long)]
# Java's `Long id`: values outside the long range fail conversion (400)
PathId = Annotated[int, Path(alias="id", ge=-MAX_LONG - 1, le=MAX_LONG)]
