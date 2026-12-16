import time

from prometheus_client import Histogram, disable_created_metrics
from starlette.types import ASGIApp, Message, Receive, Scope, Send

BUCKETS = (0.05, 0.1, 0.2, 0.4, 0.8, 1.0, 2.0, 5.0)
METHODS = frozenset({"GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS", "TRACE"})
OUTCOMES = {1: "INFORMATIONAL", 2: "SUCCESS", 3: "REDIRECTION", 4: "CLIENT_ERROR", 5: "SERVER_ERROR"}

disable_created_metrics()

REQUESTS = Histogram(
    "http_server_requests_seconds",
    "HTTP server requests",
    ["application", "method", "uri", "status", "outcome", "exception"],
    buckets=BUCKETS,
)


def outcome_of(status: int) -> str:
    return OUTCOMES.get(status // 100, "UNKNOWN")


class MetricsMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        status = 500
        exception = "none"

        async def capture_status(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        start = time.perf_counter()
        try:
            await self.app(scope, receive, capture_status)
        except Exception as exc:
            exception = type(exc).__name__
            raise
        finally:
            self.record(scope, status, exception, time.perf_counter() - start)

    @staticmethod
    def record(scope: Scope, status: int, exception: str, seconds: float) -> None:
        route = scope.get("route")
        REQUESTS.labels(
            application="posts",
            method=scope["method"] if scope["method"] in METHODS else "UNKNOWN",
            uri=route.path if route else "UNKNOWN",
            status=str(status),
            outcome=outcome_of(status),
            exception=exception,
        ).observe(seconds)
