import asyncio
import contextlib
import logging
import os
import signal
from typing import Iterator

import uvicorn
from fastapi import FastAPI
from fastapi.openapi.docs import get_swagger_ui_html
from fastapi.responses import HTMLResponse
from sqlalchemy.orm import Session, sessionmaker
from starlette.middleware.cors import CORSMiddleware
from starlette.responses import PlainTextResponse
from starlette.datastructures import Headers
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from app.config import Settings, load_settings
from app.db import create_session_factory
from app.errors import UnexpectedErrorMiddleware, register_error_handlers
from app.management import create_management
from app.metrics import MetricsMiddleware
from app.routers import domains, post_types, rankings, resource_categories, resources, users

CORS_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]
API_PORT = 8080
MANAGEMENT_PORT = 8081
SHUTDOWN_SECONDS = 5


SECURITY_HEADERS = [
    (b"x-content-type-options", b"nosniff"),
    (b"x-xss-protection", b"0"),
    (b"cache-control", b"no-cache, no-store, max-age=0, must-revalidate"),
    (b"pragma", b"no-cache"),
    (b"expires", b"0"),
    (b"x-frame-options", b"DENY"),
]
SWAGGER_UI_VERSION = "5.36.0"
SWAGGER_CDN = f"https://cdn.jsdelivr.net/npm/swagger-ui-dist@{SWAGGER_UI_VERSION}"


class SecurityHeadersMiddleware:
    """The headers Spring Security sends by default on every Java response."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        async def send_with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                message["headers"] = [*message.get("headers", []), *SECURITY_HEADERS]
            await send(message)

        await self.app(scope, receive, send_with_headers)


class OriginCheckMiddleware:
    """Answers a request from an origin that isn't allowed with Java's plain-text 403 (J3)."""

    def __init__(self, app: ASGIApp, allowed_origins: list[str]) -> None:
        self.app = app
        self.allowed_origins = allowed_origins

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] == "http" and not self.is_allowed(scope):
            await PlainTextResponse("Invalid CORS request", status_code=403)(scope, receive, send)
            return
        await self.app(scope, receive, send)

    def is_allowed(self, scope: Scope) -> bool:
        origin = Headers(scope=scope).get("origin")
        return origin is None or origin in self.allowed_origins


def create_api(settings: Settings, session_factory: sessionmaker[Session]) -> FastAPI:
    app = FastAPI(
        redirect_slashes=False,
        docs_url=None,
        openapi_url="/v3/api-docs",
        redoc_url=None,
    )
    app.state.session_factory = session_factory

    @app.get("/swagger-ui.html", include_in_schema=False)
    def swagger_ui() -> HTMLResponse:
        return get_swagger_ui_html(
            openapi_url="/v3/api-docs",
            title="posts API",
            swagger_js_url=f"{SWAGGER_CDN}/swagger-ui-bundle.js",
            swagger_css_url=f"{SWAGGER_CDN}/swagger-ui.css",
        )

    register_error_handlers(app)
    for module in (domains, resource_categories, post_types, resources, rankings):
        app.include_router(module.router)
    if not settings.prod:
        app.include_router(users.router)
    app.add_middleware(MetricsMiddleware)
    app.add_middleware(UnexpectedErrorMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_allowed_origins,
        allow_methods=CORS_METHODS,
        allow_headers=["*"],
        allow_credentials=False,
    )
    app.add_middleware(OriginCheckMiddleware, allowed_origins=settings.cors_allowed_origins)
    app.add_middleware(SecurityHeadersMiddleware)
    return app


def server_configs(settings: Settings, session_factory: sessionmaker[Session]) -> list[uvicorn.Config]:
    api = create_api(settings, session_factory)
    management = create_management(session_factory)
    return [
        uvicorn.Config(api, host="0.0.0.0", port=API_PORT, workers=1, timeout_graceful_shutdown=SHUTDOWN_SECONDS),
        uvicorn.Config(
            management,
            host="0.0.0.0",
            port=MANAGEMENT_PORT,
            workers=1,
            access_log=False,
            timeout_graceful_shutdown=SHUTDOWN_SECONDS,
        ),
    ]


class StoppableServer(uvicorn.Server):
    """Leaves signal handling to serve(), so one SIGTERM stops every server."""

    @contextlib.contextmanager
    def capture_signals(self) -> Iterator[None]:
        yield


async def serve(servers: list[uvicorn.Server]) -> None:
    def stop() -> None:
        for server in servers:
            server.should_exit = True

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, stop)
    await asyncio.gather(*(server.serve() for server in servers))


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    settings = load_settings(os.environ)
    configs = server_configs(settings, create_session_factory(settings))
    asyncio.run(serve([StoppableServer(config) for config in configs]))


if __name__ == "__main__":
    main()
