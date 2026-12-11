import logging
from pathlib import Path

from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from sqlalchemy import text
from sqlalchemy.orm import Session, sessionmaker
from starlette.applications import Starlette
from starlette.requests import Request
from starlette.responses import JSONResponse, Response
from starlette.routing import Route

log = logging.getLogger(__name__)

BUILD_DIR = Path("/app/build")
UNKNOWN = "unknown"


def read_build_value(name: str) -> str:
    try:
        return (BUILD_DIR / name).read_text().strip() or UNKNOWN
    except OSError:
        return UNKNOWN


def create_management(session_factory: sessionmaker[Session]) -> Starlette:
    async def health(request: Request) -> Response:
        return JSONResponse({"status": "UP"})

    def readiness(request: Request) -> Response:
        try:
            with session_factory() as session:
                session.execute(text("SELECT 1"))
        except Exception:
            log.warning("Readiness check failed", exc_info=True)
            return JSONResponse({"status": "DOWN"}, status_code=503)
        return JSONResponse({"status": "UP"})

    async def info(request: Request) -> Response:
        build = {"name": "posts-python", "version": read_build_value("APP_VERSION"), "time": read_build_value("BUILD_TIME")}
        return JSONResponse({"build": build})

    async def prometheus(request: Request) -> Response:
        return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)

    return Starlette(
        routes=[
            Route("/actuator/health", health),
            Route("/actuator/health/liveness", health),
            Route("/actuator/health/readiness", readiness),
            Route("/actuator/info", info),
            Route("/actuator/prometheus", prometheus),
        ]
    )
