from app.schemas.common import ApiModel
from app.schemas.lookups import PostTypeResponse


class RankingResourceSummary(ApiModel):
    id: int
    name: str
    display_name: str


class RankedResourceResponse(ApiModel):
    resource: RankingResourceSummary
    average_score: float
    flag_count: int


class PostTypeRankingResponse(ApiModel):
    post_type: PostTypeResponse
    resources: list[RankedResourceResponse]
