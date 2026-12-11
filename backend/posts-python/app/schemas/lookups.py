from app.schemas.common import ApiModel


class DomainResponse(ApiModel):
    id: int
    name: str
    display_name: str


class ResourceCategoryResponse(ApiModel):
    id: int
    name: str
    display_name: str


class PostTypeResponse(ApiModel):
    id: int
    name: str
