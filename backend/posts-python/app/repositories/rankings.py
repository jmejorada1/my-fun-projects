from typing import NamedTuple

from sqlalchemy import text
from sqlalchemy.orm import Session

# Copied from PostFlagRepository.findTopRankedResourcesByPostType; read by position, not by alias.
TOP_RANKED_SQL = text("""
    WITH scored AS (
        SELECT
            pf.post_type_id,
            p.resource_id,
            AVG(pf.score) AS avg_score,
            COUNT(*) AS flag_count
        FROM post_flag pf
        JOIN post p ON p.id = pf.post_id AND p.deleted_at IS NULL
        WHERE pf.domain_id = :domainId AND pf.deleted_at IS NULL
        GROUP BY pf.post_type_id, p.resource_id
    ),
    ranked AS (
        SELECT
            scored.*,
            ROW_NUMBER() OVER (
                PARTITION BY post_type_id ORDER BY avg_score DESC, flag_count DESC
            ) AS rn
        FROM scored
    )
    SELECT
        ranked.post_type_id AS postTypeId,
        pt.name AS postTypeName,
        ranked.resource_id AS resourceId,
        r.name AS resourceName,
        r.display_name AS resourceDisplayName,
        ranked.avg_score AS avgScore,
        ranked.flag_count AS flagCount
    FROM ranked
    JOIN post_type pt ON pt.id = ranked.post_type_id
    JOIN resource r ON r.id = ranked.resource_id AND r.deleted_at IS NULL
    WHERE ranked.rn <= 5
    ORDER BY ranked.post_type_id, ranked.rn
""")


class RankingRow(NamedTuple):
    post_type_id: int
    post_type_name: str
    resource_id: int
    resource_name: str
    resource_display_name: str
    average_score: float
    flag_count: int


def top_ranked_by_post_type(session: Session, domain_id: int) -> list[RankingRow]:
    result = session.execute(TOP_RANKED_SQL, {"domainId": domain_id})
    return [RankingRow(*row[:5], float(row[5]), row[6]) for row in result]
