from sqlalchemy.orm import Session

from app.domain import DomainRef
from app.repositories import lookups, rankings
from app.schemas.lookups import PostTypeResponse
from app.schemas.rankings import PostTypeRankingResponse, RankedResourceResponse, RankingResourceSummary


def get_rankings(session: Session, domain: DomainRef) -> list[PostTypeRankingResponse]:
    by_type: dict[int, list[RankedResourceResponse]] = {}
    for row in rankings.top_ranked_by_post_type(session, domain.id):
        ranked = RankedResourceResponse(
            resource=RankingResourceSummary(
                id=row.resource_id, name=row.resource_name, display_name=row.resource_display_name
            ),
            average_score=row.average_score,
            flag_count=row.flag_count,
        )
        by_type.setdefault(row.post_type_id, []).append(ranked)
    return [
        PostTypeRankingResponse(
            post_type=PostTypeResponse.model_validate(post_type, from_attributes=True),
            resources=by_type.get(post_type.id, []),
        )
        for post_type in lookups.list_post_types(session, domain.id)
    ]
