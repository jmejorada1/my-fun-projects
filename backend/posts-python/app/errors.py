import logging
from http import HTTPStatus
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic.alias_generators import to_camel
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.types import ASGIApp, Receive, Scope, Send

log = logging.getLogger(__name__)

CONFLICT_DETAIL = "The request conflicts with an existing resource or constraint"
UNEXPECTED_DETAIL = "An unexpected error occurred"
VALIDATION_DETAIL = "Validation failed for one or more fields"
READ_DETAIL = "Failed to read request"
CONVERTIBLE_LOCATIONS = ("path", "query", "header")


class NotFoundException(Exception):
    @classmethod
    def of(cls, entity: str, entity_id: Any) -> "NotFoundException":
        return cls(f"{entity} {entity_id} not found")


class ForbiddenOperationException(Exception):
    pass


class InvalidRequestException(Exception):
    pass


def problem(
    status: int,
    detail: str,
    request: Request,
    extra: dict[str, Any] | None = None,
    headers: dict[str, str] | None = None,
) -> JSONResponse:
    body = {
        "title": HTTPStatus(status).phrase,
        "status": status,
        "detail": detail,
        "instance": request.url.path,
        **(extra or {}),
    }
    return JSONResponse(body, status_code=status, media_type="application/problem+json", headers=headers)


def register_error_handlers(app: FastAPI) -> None:
    app.add_exception_handler(NotFoundException, _status_handler(404))
    app.add_exception_handler(ForbiddenOperationException, _status_handler(403))
    app.add_exception_handler(InvalidRequestException, _status_handler(400))
    app.add_exception_handler(RequestValidationError, _validation_handler)
    app.add_exception_handler(StarletteHTTPException, _http_exception_handler)
    app.add_exception_handler(IntegrityError, _integrity_handler)


def _status_handler(status: int):
    async def handle(request: Request, exc: Exception) -> JSONResponse:
        log.debug("%s: %s", type(exc).__name__, exc)
        return problem(status, str(exc), request)

    return handle


async def _http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    if exc.status_code == 404:
        detail = "No static resource " + request.url.path.strip("/") + "."
    elif exc.status_code == 405:
        detail = f"Method '{request.method}' is not supported."
    else:
        detail = str(exc.detail)
    allow = (exc.headers or {}).get("Allow")
    return problem(exc.status_code, detail, request, headers={"Allow": allow} if allow else None)


async def _integrity_handler(request: Request, exc: IntegrityError) -> JSONResponse:
    log.warning("Integrity violation on %s %s", request.method, request.url.path)
    return problem(409, CONFLICT_DETAIL, request)


async def _validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
    errors = exc.errors()
    if any(_is_body_error(error) for error in errors) and _has_non_json_content_type(request):
        return _unsupported_media_type(request)
    if any(_is_unreadable_body(error) for error in errors):
        return problem(400, READ_DETAIL, request)
    missing_header = next((error for error in errors if _is_missing_header(error)), None)
    if missing_header:
        name = _header_name(str(missing_header["loc"][-1]))
        return problem(400, f"Required header '{name}' is not present.", request)
    conversion = next((error for error in errors if _is_conversion_error(error)), None)
    if conversion:
        return problem(400, _conversion_detail(conversion), request)
    return problem(
        400, VALIDATION_DETAIL, request, extra={"type": "about:blank", "errors": validation_messages(errors)}
    )


def _is_body_error(error: dict) -> bool:
    return error["loc"][0] == "body"


def _has_non_json_content_type(request: Request) -> bool:
    content_type = request.headers.get("content-type", "")
    if not content_type:
        return False
    return not content_type.split(";")[0].strip().lower().endswith("json")


def _unsupported_media_type(request: Request) -> JSONResponse:
    content_type = request.headers.get("content-type", "")
    return problem(415, f"Content-Type '{content_type}' is not supported.", request)


def _is_unreadable_body(error: dict) -> bool:
    # Jackson fails on malformed JSON and on wrong-typed values; neither gets an errors map in Java
    if not _is_body_error(error):
        return False
    if error["type"] == "json_invalid":
        return True
    if error["type"] == "missing":
        return tuple(error["loc"]) == ("body",)
    return error.get("input") is not None and error["type"].endswith(("_parsing", "_type"))


def _is_missing_header(error: dict) -> bool:
    return error["loc"][0] == "header" and error["type"] == "missing"


def _is_conversion_error(error: dict) -> bool:
    return error["loc"][0] in CONVERTIBLE_LOCATIONS and error["type"] != "missing"


def _conversion_detail(error: dict) -> str:
    where, name = error["loc"][0], str(error["loc"][-1])
    shown = {"path": to_camel(name), "header": _header_name(name)}.get(where, name)
    return f"Failed to convert '{shown}' with value: '{error['input']}'"


def _header_name(name: str) -> str:
    return "-".join(part.capitalize() for part in name.split("-"))


def validation_messages(errors: list[dict]) -> dict[str, str]:
    messages: dict[str, str] = {}
    for error in errors:
        field = to_camel(str(error["loc"][-1]))
        messages.setdefault(field, _message(error))
    return messages


def _message(error: dict) -> str:
    kind, ctx = error["type"], error.get("ctx", {})
    if kind == "not_blank":
        return "must not be blank"
    if kind == "missing" or error.get("input") is None:
        return "must not be null"
    if kind == "greater_than_equal":
        return f"must be greater than or equal to {ctx['ge']}"
    if kind == "less_than_equal":
        return f"must be less than or equal to {ctx['le']}"
    if kind == "string_too_long":
        return f"size must be between 0 and {ctx['max_length']}"
    if kind == "email":
        return "must be a well-formed email address"
    return "invalid"


class UnexpectedErrorMiddleware:
    """Turns any unhandled exception into the generic 500 inside the CORS middleware, so the
    response still carries CORS headers."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        started = False

        async def tracking_send(message) -> None:
            nonlocal started
            started = started or message["type"] == "http.response.start"
            await send(message)

        try:
            await self.app(scope, receive, tracking_send)
        except Exception:
            if started:
                raise
            log.exception("Unhandled exception on %s %s", scope["method"], scope["path"])
            response = problem(500, UNEXPECTED_DETAIL, Request(scope))
            await response(scope, receive, send)
