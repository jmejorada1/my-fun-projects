from fastapi import APIRouter

from app.db import SessionDep
from app.domain import CurrentDomain
from app.schemas.rankings import PostTypeRankingResponse
from app.services import rankings

router = APIRouter(prefix="/rankings")


@router.get("")
def get_rankings(session: SessionDep, domain: CurrentDomain) -> list[PostTypeRankingResponse]:
    return rankings.get_rankings(session, domain)
