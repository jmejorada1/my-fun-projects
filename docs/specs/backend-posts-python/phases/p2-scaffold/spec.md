# Python posts backend, Phase 2: scaffold, lookups and the Compose switch

**Source:** [backend-posts-python.txt](../../backend-posts-python.txt), Phase 2 of the [plan](../../implementation-plan.md#phase-2-scaffold-lookups-and-the-compose-switch)  ·  **Date:** 2026-12-10  ·  **Status:** Approved (2026-12-10, the user's go-ahead for Phases 2–4)

The shared design is in the plan. This spec covers only what this phase
builds.

### Recorded Java behavior this phase must match

From Phase 1's contract suite (archived [notes](../p1-contract/implementation-notes.md#observed-java-behavior)
and `backend/posts-python/tests/contract/fixtures/`). **Where this spec
and a contract test disagree, the test wins.**

- **Problem bodies** carry `title` (the HTTP reason phrase), `status`,
  `detail` and `instance` (the request path), as
  `application/problem+json`. **No `type` field**, except validation
  errors, which add `"type": "about:blank"` and `errors`.
- Missing or empty `X-Domain` → 400, `detail` "Required header
  'X-Domain' is not present."
- Unmatched route, including a trailing slash → 404 problem. `/domains/`
  gives "No static resource domains." ([J2](../../java-api-issues.md)). Copy
  that format: "No static resource " + the path without its leading
  slash, then ".".
- Wrong method → 405 problem, "Method 'DELETE' is not supported.", with
  an `Allow` header.
- Unsupported body content type → 415 problem. Malformed or missing
  JSON body → 400 "Failed to read request". A path or header value of
  the wrong type → 400 "Failed to convert '<name>' with value: '<value>'".
- Paging: `size=0` or `-1` → 20; `page=-1` or `abc` → 0; an unknown
  `sort` property → 500 "An unexpected error occurred"
  ([J1](../../java-api-issues.md)).
- CORS from a disallowed origin, on both simple and preflight requests
  → 403 `text/plain` "Invalid CORS request", with no CORS headers
  ([J3](../../java-api-issues.md)). Starlette's `CORSMiddleware` doesn't do
  this, so a small middleware in front of it does (§4.6).
- The exact Hibernate validation messages are pinned in the contract
  tests (Phase 1's TG13). The table in §4.4 must produce those strings.

## 1. Summary

The first runnable Python backend: the FastAPI app with everything every
endpoint shares (config, database sessions, `X-Domain` resolution,
`ProblemDetail` errors, paging, CORS, the management server and
metrics), plus the read-only lookup endpoints `/domains`,
`/resource-categories` and `/post-types`. It adds the Dockerfile, the
`COMPOSE_FILE` switch, and the quality tooling for `posts-python`.

Python can run in the stack after this phase, but only the lookups
work. The README says so until Phase 4.

## 2. Requirements Traceability

The requirement IDs are the plan's.

| ID | Requirement (paraphrased) | Covered by |
|---|---|---|
| [R1](../../implementation-plan.md#r1) | A Python posts backend with FastAPI | [T4](#t4)–[T8](#t8) |
| [R2](../../implementation-plan.md#r2) | No frontend changes: same JSON, errors and CORS | [T5](#t5), [T6](#t6), [T8](#t8), [T12](#t12) |
| [R3](../../implementation-plan.md#r3) | Same ports as Java | [T9](#t9), [T10](#t10) |
| [R4](../../implementation-plan.md#r4) | Either backend under Compose | [T10](#t10) |
| [R5](../../implementation-plan.md#r5) | Minimal changes elsewhere | [T10](#t10), [T11](#t11) |

## 3. Out of Scope

- Every endpoint except the six lookups. `/resources`, `/dev/users` and
  `/rankings` are Phase 3; posts and flags are Phase 4.
- ORM models other than `Domain`, `ResourceCategory` and `PostType`.
- CI changes ([Q2](../../implementation-plan.md#q2),
  [Q6](../../implementation-plan.md#q6)).
- Grafana changes ([Q3](../../implementation-plan.md#q3)).
- Mutation testing for `posts-python`. `mutation-report.sh` only knows
  PIT and Stryker, and the loaders aren't covered either.

## 4. Design

### 4.1 Files

```
backend/posts-python/
├── Dockerfile, .dockerignore
├── requirements.txt          — pinned: fastapi, uvicorn, sqlalchemy, psycopg[binary], prometheus-client
├── requirements-dev.txt      — gains `-r requirements.txt` and pytest-cov
├── pytest.ini                — markers: contract, integration, lookups
├── CLAUDE.md                 — new
├── README.md                 — gains "Running it" and the switch
├── app/
│   ├── __init__.py
│   ├── main.py, config.py, db.py, domain.py, errors.py, paging.py
│   ├── models.py, management.py
│   ├── schemas/{__init__,common,lookups}.py
│   ├── repositories/{__init__,lookups}.py
│   └── routers/{__init__,domains,resource_categories,post_types}.py
└── tests/
    ├── unit/                 — no Docker
    ├── integration/          — Testcontainers Postgres, marker `integration`
    └── contract/             — Phase 1's suite; gains the `lookups` marker
docker-compose.posts-python.yml
```

There's no `services/` package yet. The lookups have no business rules
beyond domain scoping, so the routers call the repositories directly.
Services arrive with Phase 3's first real rule, following the root
`CLAUDE.md`'s KISS rule.

### 4.2 Config (`config.py`)

`load_settings(environ)` returns a frozen dataclass. It is called once at
startup, and any error stops the app with a message naming the variable.

| Variable | Rule |
|---|---|
| `SPRING_DATASOURCE_URL` | Default `jdbc:postgresql://localhost:5432/posts-db` (Java's `application.yml` default). Must match `jdbc:postgresql://<host>[:<port>]/<db>`; port defaults to 5432. Query parameters are rejected, not ignored. |
| `SPRING_DATASOURCE_USERNAME` | Default `postgres`. |
| `SPRING_DATASOURCE_PASSWORD` | Default `P@55w0rd`, the same as Java's `application.yml` ([Q7](../../implementation-plan.md#q7)). The one literal carries a `# nosemgrep` comment that names Q7, if Semgrep flags it. |
| `APP_CORS_ALLOWED_ORIGINS` | Default `http://localhost:4200`. Split on commas, trimmed, empty entries dropped. |
| `SPRING_PROFILES_ACTIVE` | Split on commas. The `prod` token (exact match, so `production` doesn't count) turns `/dev/users` off in Phase 3. Stored now so Phase 3 only reads it. |

The SQLAlchemy URL is built with `sqlalchemy.URL.create("postgresql+psycopg",
...)`, never by string formatting, so a password containing `@`, `:` or
`/` works. The default compose password, `P@55w0rd`, contains `@`.

### 4.3 Database (`db.py`, `models.py`, `repositories/`)

- One engine: `pool_size=10`, `max_overflow=0` (HikariCP's default
  maximum), `pool_pre_ping=True`, and
  `connect_args={"options": "-c search_path=posts"}`. The search path
  matches Java's `hikari.schema: posts`, so the native SQL copied in
  later phases runs unchanged.
- `MetaData(schema="posts")` for the ORM models.
- `get_session()`: a FastAPI dependency yielding one `Session` per
  request. It commits after the handler returns and rolls back on any
  exception, so no partial write ever commits. The integration test in
  [T6](#t6) proves it.
- Models, read-only in this phase. Columns are from V1, V7, V8 and V9:
  - `Domain`: `id`, `name`, `display_name`.
  - `ResourceCategory`: `id`, `name`, `display_name`, `domain_id`.
  - `PostType`: `id`, `name`, `domain_id`.

  `data` and the timestamps aren't mapped until a phase needs them.
- `repositories/lookups.py`: `list_domains`, `get_domain`,
  `find_domain_by_name`, and `list_*`/`get_*` for categories and post
  types. Every category and post-type query filters on `domain_id`.
  Lists are ordered by `id`. Java's `findAll` has no `ORDER BY`, so its
  order is whatever Postgres returns. `id` order is deterministic and is
  what Java returns in practice on these small tables.

### 4.4 Errors (`errors.py`)

Exceptions mirror Java's: `NotFoundException` (with `.of(entity, id)`
giving `"<Entity> <id> not found"`), `ForbiddenOperationException` and
`InvalidRequestException`.

Every error response is `application/problem+json`, built by one
`problem(status, detail, request)` helper: `title`, `status`, `detail`,
`instance`, and no `type` except on validation errors:

| Cause | Status | `detail` |
|---|---|---|
| `NotFoundException` | 404 | Its message |
| `ForbiddenOperationException` | 403 | Its message |
| `InvalidRequestException` | 400 | Its message |
| Missing or blank required header | 400 | "Required header '<name>' is not present." |
| `RequestValidationError` (body, path, query, header) | 400 | "Validation failed for one or more fields", plus `errors` |
| Malformed or missing JSON body | 400 | "Failed to read request" |
| Valid JSON of the wrong type in a body (`"score":"abc"`, or an array for an object); no `errors` map, as Jackson fails first | 400 | "Failed to read request" |
| Wrong type in a path or header value | 400 | "Failed to convert '<name>' with value: '<value>'" |
| Unsupported content type | 415 | As the contract tests pin |
| `sqlalchemy.exc.IntegrityError` | 409 | "The request conflicts with an existing resource or constraint" |
| Unmatched route / wrong method | 404 / 405 | "No static resource <path>." / "Method '<M>' is not supported." plus `Allow` |
| Anything else | 500 | "An unexpected error occurred" |

FastAPI's 422 never reaches a client.

The `errors` map is field → message, keyed by the camelCase field name.
The first error per field wins, as in Java's `(a, b) -> a`. Pydantic
error types map to Hibernate Validator's default messages:

| Pydantic error | Message |
|---|---|
| `missing`, or `None` for a plain required field (Java's `@NotNull`) | `must not be null` |
| blank, missing or `null` value of a `NotBlank` field (Hibernate's `@NotBlank` rejects null too) | `must not be blank` |
| `greater_than_equal` | `must be greater than or equal to {ge}` |
| `less_than_equal` | `must be less than or equal to {le}` |
| `string_too_long` | `size must be between 0 and {max_length}` |
| email | `must be a well-formed email address` |
| anything else | `invalid` (Java's fallback) |

Logging matches Java: 4xx at debug without a stack trace, 409 at
warning, and 500 at error with the stack trace. The 500 body never
carries exception text.

### 4.5 Paging (`paging.py`)

Built now and unit-tested, used from Phase 3:

- `PageRequest.from_query(page, size, sort, allowed, default_sort)`.
  `size` absent → 20; above 100 → 100. `sort` is repeatable as
  `prop[,asc|desc]`, and `prop` must be a key of `allowed` (camelCase
  property → column). `size` 0 or negative → 20; `page` negative or
  not a number → 0; an unknown `sort` property raises an unexpected
  error, which becomes the generic 500 ([J1](../../java-api-issues.md)).
- `page_json(items, total, request)` returns Spring's full `Page` JSON:
  every key and nesting level in the `page-resources` fixture
  (`content`, `pageable`, `sort`, `totalElements`, `totalPages`,
  `number`, `size`, `numberOfElements`, `first`, `last`, `empty`).

### 4.6 The API app (`main.py`, `domain.py`, `routers/`)

- `create_api(settings, session_factory)` builds the FastAPI app with
  `redirect_slashes=False`, `docs_url="/swagger-ui.html"`,
  `openapi_url="/v3/api-docs"` and `redoc_url=None`. It also registers
  the error handlers, the metrics middleware, and `CORSMiddleware`
  (`allow_origins` from config, methods GET, POST, PUT, PATCH, DELETE
  and OPTIONS, `allow_headers=["*"]`, no credentials). In front of
  it, a small middleware answers any request whose `Origin` isn't
  allowed with 403 `text/plain` "Invalid CORS request", as Java does
  ([J3](../../java-api-issues.md)).
- `current_domain`: a dependency that reads `X-Domain`. Missing or blank
  → the 400 above. Unknown → `NotFoundException("Domain '<name>' not
  found")`. Found names are cached in a module-level dict as
  `DomainRef(id, name)`; unknown names are never cached (Java's
  `CacheConfig`). Tests can reset the cache.
- Routers, one per Java controller:

  | Route | Domain header | Response |
  |---|---|---|
  | `GET /domains` | No | `[{id, name, displayName}]` |
  | `GET /domains/{id}` | No | One, or 404 `"Domain <id> not found"` |
  | `GET /resource-categories` | Yes | `[{id, name, displayName}]` for the domain |
  | `GET /resource-categories/{id}` | Yes | One, or 404 `"ResourceCategory <id> not found"`, including for another domain's id |
  | `GET /post-types` | Yes | `[{id, name}]` for the domain |
  | `GET /post-types/{id}` | Yes | One, or 404 `"PostType <id> not found"` |

- Response models live in `schemas/` with camelCase aliases
  (`alias_generator=to_camel`, `populate_by_name=True`), and responses
  serialize by alias.

### 4.7 Management server and metrics (`management.py`, `main.py`)

- `create_management(session_factory)` is a separate Starlette app:
  - `GET /actuator/health` → `{"status":"UP"}`.
  - `GET /actuator/health/liveness` → 200 `{"status":"UP"}`.
  - `GET /actuator/health/readiness` → 200 after `SELECT 1` succeeds,
    otherwise 503 `{"status":"DOWN"}`.
  - `GET /actuator/info` → `{"build": {"name": "posts-python",
    "version": <APP_VERSION>, "time": <BUILD_TIME>}}`, read from files
    the Dockerfile writes. Outside Docker the values are `"unknown"`.
  - `GET /actuator/prometheus` → `prometheus_client.generate_latest()`
    with its content type. Anything else → 404.
- The metrics middleware on the API app records
  `http_server_requests_seconds` (a `Histogram`; `_created` series
  turned off) with labels:
  - `application="posts"`;
  - `method`;
  - `uri`: the matched route's template (`/domains/{id}`), or `UNKNOWN`
    when no route matched;
  - `status`;
  - `outcome`: `INFORMATIONAL`, `SUCCESS`, `REDIRECTION`,
    `CLIENT_ERROR`, `SERVER_ERROR` or `UNKNOWN`, by status class;
  - `exception`: `none`, or the exception's class name.

  Buckets are 0.05, 0.1, 0.2, 0.4, 0.8, 1, 2 and 5 seconds, Java's SLO
  list.
- `main()` loads the settings, builds both apps, and runs two
  `uvicorn.Server`s in one event loop: the API on `0.0.0.0:8080` and
  management on `0.0.0.0:8081`. One worker. SIGTERM stops both servers
  and the process exits 0 within 10 s, which `docker compose stop` relies
  on.

### 4.8 Docker image and the Compose switch

- `Dockerfile`: `python:3.14-slim`; `PYTHONDONTWRITEBYTECODE=1`,
  `PYTHONUNBUFFERED=1`. Layers in this order: the requirements copy and
  `pip install --no-cache-dir`, then the `app/` copy. A `RUN` after the
  `app/` copy writes `BUILD_TIME` and `APP_VERSION` (`0.1.0`), so the
  time refreshes whenever the code changes. User and group `posts` with
  UID and GID 1001. `EXPOSE 8080 8081`. `CMD ["python", "-m",
  "app.main"]`. `.dockerignore` excludes `tests/`, `.venv/`,
  `__pycache__/`, `.pytest_cache/` and `coverage.xml`.
- `docker-compose.posts-python.yml`, as in the plan's
  [§4.5](../../implementation-plan.md#45-choosing-the-backend), plus
  `image: posts-python:local` on `posts`. Compose names the image after
  the service by default, so without its own name the Python build would
  overwrite the Java image. Switching back would then need a full Maven
  rebuild.
- `.env.example`: a commented `COMPOSE_FILE=...` line, explaining that
  it switches `posts` to Python, that Python is incomplete until Phase 4,
  and to run `./scripts/db-backup.sh` first.
- The docker scripts need no changes. `docker-reload.sh backend` runs
  `docker compose build posts` and `up -d posts`, which follow
  `COMPOSE_FILE`. `up` starts `posts-migrate` first because of
  `depends_on`. [T10](#t10)'s manual checks confirm this.

### 4.9 Quality tooling

- `scripts/quality/lib-tools.sh` `touched_components`: add
  `^backend/posts-python/` → `posts-python`, except when `CI=true`
  ([Q6](../../implementation-plan.md#q6)). The existing
  `^backend/posts/` pattern doesn't match `posts-python/` (the slash).
- `scripts/quality/quality-gate.sh`: add a `posts-python` argument and
  `gate_posts-python`. It uses `backend/posts-python/.venv`, created or
  refreshed from `requirements-dev.txt` the same way
  `posts-contract-test.sh` does, so both share one venv. It runs
  `pytest -q -m "not contract" --cov=app --cov-report=xml:coverage.xml`.
  With `--unit-only` the selection is `-m "not contract and not
  integration"`. Then `diff_gate posts-python
  backend/posts-python/coverage.xml`. It's added to the `--help`
  component list.
- `security-scan.sh` `MANIFESTS`: add `backend/posts-python/requirements.txt`.
- `.claude/rules/posts-python-query-safety.md`, with `paths:
  backend/posts-python/app/**`. It is the Python version of
  `posts-query-safety.md`: validate at the boundary with Pydantic, bind
  every parameter, scope every query to the request's domain with a
  404 across domains, and sort only by allow-listed columns.
- `.gitignore`: `coverage.xml` and `.coverage` under
  `backend/posts-python/`, if not already covered.

## 5. Security Considerations

- **Domain scoping:** category and post-type lookups filter on
  `domain_id`. Another domain's id gives 404, not the row
  ([T7](#t7), and Phase 1's contract tests).
- **Injection:** only SQLAlchemy expressions; no `text()` in this phase.
  The sort allow-list keeps request text out of `ORDER BY`.
- **Default password:** `P@55w0rd` is a built-in default, the same
  local-dev password Java's `application.yml` already ships
  ([Q7](../../implementation-plan.md#q7), SECURITY-CONSIDERATIONS item
  3). Compose and the contract suite always override it. The URL is
  built with `URL.create`. Settings are never logged, so no URL with a password
  ends up in the logs.
- **Error leakage:** 409 and 500 bodies are generic. FastAPI debug is
  off. The OpenAPI docs are public, as Java's are.
- **Management port:** 8081 is never published by compose (the base
  file maps only 8080). It exposes only health, info and prometheus.
- **CORS:** explicit origins, no credentials, nothing wildcarded but
  headers, as in Java.
- **Container:** non-root UID 1001, no compilers, no dev dependencies.
- **Real data:** this phase only reads. The README's switch steps still
  start with `./scripts/db-backup.sh`.

## 6. Implementation Tasks

- [x] <a id="t4"></a>**T4** — `requirements.txt`,
  `requirements-dev.txt`, `pytest.ini`, `app/config.py`.
  — satisfies [R1](../../implementation-plan.md#r1)
  — tests (unit): `test_config.py`: the cases in §7 "Config".
- [x] <a id="t5"></a>**T5** — `app/errors.py`, `app/schemas/common.py`,
  `app/paging.py`.
  — satisfies [R2](../../implementation-plan.md#r2)
  — tests (unit): `test_errors.py`, `test_validation_messages.py`,
  `test_paging.py` (§7).
- [x] <a id="t6"></a>**T6** — `app/db.py`, `app/models.py`.
  — satisfies [R1](../../implementation-plan.md#r1)
  — tests (integration): `test_session.py`. A handler that writes and
  then raises leaves no row; a handler that returns commits; the search
  path resolves unqualified table names.
- [x] <a id="t7"></a>**T7** — `app/domain.py`,
  `app/repositories/lookups.py`, `app/schemas/lookups.py`, the three
  routers.
  — satisfies [R1](../../implementation-plan.md#r1), [R2](../../implementation-plan.md#r2)
  — tests (unit): `test_domain_dependency.py`; (integration):
  `test_lookup_repositories.py`, both domains plus the cross-domain case.
- [x] <a id="t8"></a>**T8** — `app/main.py` (`create_api`, CORS,
  `redirect_slashes`, the docs paths, wiring the error handlers).
  — satisfies [R1](../../implementation-plan.md#r1), [R2](../../implementation-plan.md#r2)
  — tests (unit, `TestClient` with fake repositories):
  `test_api_app.py`. The lookup routes' JSON, 404 bodies and CORS
  headers; `/domains/` → 404; `/swagger-ui.html` and `/v3/api-docs` →
  200.
- [x] <a id="t9"></a>**T9** — `app/management.py`, the metrics
  middleware, `main()` running both servers, `Dockerfile`,
  `.dockerignore`.
  — satisfies [R3](../../implementation-plan.md#r3)
  — tests (unit): `test_management.py`, `test_metrics.py`,
  `test_main.py` (§7); the image runs as UID 1001 (`docker run --rm
  posts-python:local id -u` → `1001`, checked in the contract fixture or
  by hand and noted).
- [x] (manual checks pending, user) <a id="t10"></a>**T10** — `docker-compose.posts-python.yml`,
  `.env.example`, README "Running with Docker → Choosing the posts
  backend", and `backend/posts-python/README.md`.
  — satisfies [R3](../../implementation-plan.md#r3), [R4](../../implementation-plan.md#r4), [R5](../../implementation-plan.md#r5)
  — tests: `docker compose -f docker-compose.yml -f
  docker-compose.posts-python.yml config` renders; the manual checks
  below.
- [x] <a id="t11"></a>**T11** — Quality tooling (§4.9),
  `backend/posts-python/CLAUDE.md`, the root `CLAUDE.md` component table
  and docker-reload line, README Architecture row, and a
  `MONITORING-ARCHITECTURE.md` note that the JVM and HikariCP panels are
  empty under Python ([Q3](../../implementation-plan.md#q3)).
  — satisfies [R5](../../implementation-plan.md#r5)
  — tests: `bash -n` on the changed scripts; `quality-gate.sh
  posts-python` passes; `CI=true` makes `touched_components` leave
  `posts-python` out (a check in the shell, noted).
- [x] <a id="t12"></a>**T12** — Contract: add the `lookups` marker to
  `tests/contract/test_lookups.py` (module-level `pytestmark`) and to
  the `test_errors.py` tests that call only lookup routes. Then run
  `./scripts/posts-contract-test.sh python -m lookups` and
  `./scripts/posts-contract-test.sh java -m lookups`.
  — satisfies [R2](../../implementation-plan.md#r2)
  — tests: both runs pass.

**Manual checks** (after `./scripts/db-backup.sh`):

1. Add the `COMPOSE_FILE` line to `.env`, then run
   `./scripts/docker-reload.sh backend`. `posts-migrate` exits 0, and
   `docker compose ps` shows `posts` up.
2. `curl -s localhost:$API_PORT/domains` lists the domains, and
   `curl -s -H 'X-Domain: imdb/bigotry' localhost:$API_PORT/post-types`
   lists the post types.
3. Prometheus (`localhost:9090/targets`) shows `posts` up. The Grafana
   HTTP panels show traffic after a few requests.
4. Remove the line and run `./scripts/docker-reload.sh backend`. Java
   starts without a Maven rebuild, on the same data.

**Done when:** `quality-gate.sh` passes for `posts-python` at 85%, the
`lookups` contract runs pass on both backends, `security-scan.sh` is
clean, and the manual checks pass.

## 7. Test Plan

**Config** (unit)

- `jdbc:postgresql://postgres:5432/posts-db` → host `postgres`, port
  5432, database `posts-db`. Without a port → 5432.
- `jdbc:postgresql://h/db?ssl=true` → startup error naming
  `SPRING_DATASOURCE_URL`. `postgres://h/db` (no `jdbc:`) → error.
  `jdbc:postgresql://h:notaport/db` → error.
- `SPRING_DATASOURCE_PASSWORD` unset → `P@55w0rd`. Set to `P@55w0rd:/x` → the
  built URL connects with exactly that password (render with
  `hide_password=False` in the test and compare).
- `APP_CORS_ALLOWED_ORIGINS=" a , ,b "` → `["a", "b"]`. Unset →
  `["http://localhost:4200"]`.
- `SPRING_PROFILES_ACTIVE`: `dev,prod` → prod. `production` → not prod.
  Unset → not prod.

**Errors and validation** (unit)

- Each exception and its status, content type
  `application/problem+json`, and keys equal to the
  `problem-404`/`problem-403`/`problem-409` fixture shapes (reusing
  Phase 1's `shapes.assert_shape`).
- A route raising `RuntimeError("secret")` → 500 whose body doesn't
  contain `secret`.
- `IntegrityError` → 409 with the generic text.
- Validation: a model with `NotBlank` text, `ge=0, le=5` and
  `max_length=32`:
  - `"   "` → `must not be blank`;
  - `-1` → `must be greater than or equal to 0`;
  - `6` → `must be less than or equal to 5`;
  - 33 characters → `size must be between 0 and 32`;
  - a missing field → `must not be null`;
  - two errors on one field → only the first;
  - the status is 400, never 422, and the shape matches
    `problem-400-validation`.

**Paging** (unit)

- No params → page 0, size 20. `size=100` → 100. `size=101` → 100.
  The Phase 1 edge cases → as recorded.
- `sort=id` → ascending id. `sort=id,desc` → descending.
  `sort=id&sort=name,desc` → both, in order. An unknown property → as
  recorded.
- `page_json` for an empty page and for a two-item page both match the
  `page-resources` shape, and `first`, `last`, `totalPages` and
  `numberOfElements` are right for page 0 of 1, page 1 of 3, and an
  empty result.

**Domain dependency** (unit, fake repository)

- No header, or `"  "` → 400. `nope` → 404 with
  `Domain 'nope' not found`.
- The same unknown name twice → the repository is queried twice. The
  same known name twice → queried once.

**Lookups** (unit and integration)

- Each list is scoped to its domain: 10 categories in each IMDB domain,
  with no id overlap. `imdb/bigotry` post types include `racism`,
  `sexism` and `lgbtq-phobic`.
- A category or post type id from the other domain → 404 with the Java
  message. `GET /domains/999999999` → 404.

**Management and metrics** (unit)

- Liveness → 200. Readiness → 200 with a working session factory, 503
  with one that raises.
- `/actuator/prometheus` after `GET /domains/1` contains
  `http_server_requests_seconds_count{` with `uri="/domains/{id}"`,
  `status="200"`, `outcome="SUCCESS"`, `exception="none"` and
  `application="posts"`.
- `GET /nope` → `uri="UNKNOWN"`, `outcome="CLIENT_ERROR"`. A 500 →
  `outcome="SERVER_ERROR"` and `exception="RuntimeError"`.
- The bucket bounds include 0.05 and 5.
- `main` builds the two server configs on 8080 and 8081 (inspected, not
  started).

**Contract** (Docker): [T12](#t12).

## 8. Alternatives & Recommendations

- **No services layer yet.** Recommended (KISS). Adding pass-through
  services now would be a speculative abstraction. Phase 3 adds them
  with the first real rule.
- **Two uvicorn servers in one process**, recommended over
  `prometheus_client.start_http_server`, which serves only metrics, not
  health. Also recommended over two processes, which would need a
  process manager in the image.
- **A separate image name for Python** (`posts-python:local`),
  recommended, so switching back to Java is instant.
- **Ordering lookups by `id`.** Recommended: deterministic, and it
  matches what Java returns in practice.

## 9. Open Questions

None here. All open questions are in the plan's
[§9](../../implementation-plan.md#9-open-questions). This phase adds
[Q7](../../implementation-plan.md#q7), answered: the same default password as Java.
