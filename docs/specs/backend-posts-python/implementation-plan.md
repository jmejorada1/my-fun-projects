# Python posts backend — Implementation Plan

**Source:** [backend-posts-python.txt](backend-posts-python.txt)  ·  **Date:** 2026-12-10  ·  **Status:** Draft. All open questions ([Q1–Q7](#9-open-questions)) answered (2026-12-10).

Everything for this feature lives in this folder:

| File | What it is |
|---|---|
| [backend-posts-python.txt](backend-posts-python.txt) | The original requirement, and the file `/feature-pipeline` takes as input |
| `implementation-plan.md` | This file: the design, the phases, and **every open question** ([§9](#9-open-questions)) |
| [spec.md](spec.md) | The spec for the **current phase** only, which is what the pipeline implements. Now: Phase 3 |
| [java-api-issues.md](java-api-issues.md) | Java API behavior that looks wrong, found by the contract suite, to fix in Java later ([Q4](#q4)). Stays here across phases |
| `phases/p<N>-<name>/` | A finished phase's spec and pipeline reports, moved here once it merges ([§6](#running-each-phase-with-feature-pipeline)) |

## 1. Summary

Build a second implementation of the `posts` API in Python with
FastAPI, in `backend/posts-python`. It serves the same HTTP contract on
the same ports, reads the same environment variables and uses the same
database schema, so either backend can run under Docker Compose by
changing one line in `.env`. The Spring Boot API stays the default and
the reference implementation, and it is the only backend on Kubernetes.
Neither the frontends nor the Java code change.

The requirement's questions, answered:

| Question | Answer |
|---|---|
| FastAPI, or something better? | FastAPI. It fits a JSON API with request validation and OpenAPI docs, and it is the most widely used Python option. Alternatives are in [§8](#8-alternatives-and-recommendations). |
| Without modifying the frontend? | Yes. The frontends see the same URLs, JSON, status codes and error bodies. A contract test suite proves it against both backends ([Phase 1](#phase-1-contract-test-suite-against-java)). |
| Same port as the Java backend? | Yes. In Compose the Python image replaces the `posts` service's image, so it keeps the name `posts`, port 8080 (`API_PORT` on the host) and management port 8081 ([§4.5](#45-choosing-the-backend)). |
| Option to deploy either one? | Yes, on Docker Compose, with one `COMPOSE_FILE` line in `.env` ([§4.5](#45-choosing-the-backend)). Kubernetes runs Java only. |
| Minimal changes elsewhere? | None to the frontends, the Java code, `docker-compose.yml`, the Prometheus config, the docker scripts or the Kubernetes setup. The full list of what does change is in [§4.8](#48-what-changes-outside-backendposts-python). |

### Decisions already made (2026-12-10)

- FastAPI, with the stack in [§4.2](#42-stack).
- Docker Compose only. The Python backend doesn't run on Kubernetes.
- One `/feature-pipeline` run per phase, all in this folder. Claude
  writes each phase's `spec.md` from this plan, and the pipeline runs
  with `--from=implement`
  ([checklist](#running-each-phase-with-feature-pipeline)).
- Flyway CLI image `flyway/flyway:12.4.0-alpine`, the version the Java
  app resolves ([§4.4](#44-schema-and-migrations)).
- **Python is for learning and evaluation.** Java stays the main
  backend. Python matches the Java API as it is now and isn't kept in
  step with later changes ([Q1](#q1)).
- **No Python in CI.** The contract suite and the Python tests run
  locally and in the feature pipeline only ([Q2](#q2), [Q6](#q6)).
- The Grafana dashboard isn't changed ([Q3](#q3)).
- Java quirks are copied, not fixed, and logged in
  [java-api-issues.md](java-api-issues.md) ([Q4](#q4)).
- The contract suite lives in `backend/posts-python/tests/contract/`
  ([Q5](#q5)).

## 2. Requirements Traceability

| ID | Requirement (paraphrased) | Covered by |
|---|---|---|
| <a id="r1"></a>R1 | A new posts backend in Python, preferably FastAPI | [§4.2](#42-stack), [Phases 2–4](#phase-overview) |
| <a id="r2"></a>R2 | No frontend changes | [§4.1](#41-the-contract-to-match), [Phase 1](#phase-1-contract-test-suite-against-java) ([T1–T3](#t1)), contract run in [T21](#t21) |
| <a id="r3"></a>R3 | Runs on the same port as the Java backend | [§4.5](#45-choosing-the-backend), [T9](#t9), [T10](#t10) |
| <a id="r4"></a>R4 | Either backend can be deployed (Docker Compose) | [§4.4](#44-schema-and-migrations), [§4.5](#45-choosing-the-backend), [T1](#t1), [T10](#t10) |
| <a id="r5"></a>R5 | Minimal to zero changes to other parts | [§4.8](#48-what-changes-outside-backendposts-python) |

## 3. Out of Scope

- Kubernetes. The manifests and `k8s-*.sh` scripts stay Java-only.
- Any change to the API contract, including the known quirks it keeps
  for now (the ownership caveat, the auth placeholder). The Python
  backend copies them.
- Running both backends at once behind one URL. Only one `posts` runs
  at a time.
- Moving schema ownership away from Flyway, or adding Alembic.
- JVM and HikariCP dashboard panels for Python ([Q3](#q3)).
- Future posts API work, such as the diary's revisions and attachments.
  Python is a snapshot of the API as it is now ([Q1](#q1)).
- CI. Nothing about Python runs in GitHub Actions ([Q2](#q2),
  [Q6](#q6)).

## 4. Design

### 4.1 The contract to match

The Java API's behavior is the spec. Where this plan and the running
Java API disagree, the Java API wins, and the contract suite
([Phase 1](#phase-1-contract-test-suite-against-java)) records what it
actually does. The details that are easy to get wrong:

| Area | Java behavior to match | Python default that would break it |
|---|---|---|
| Routes | The table in [architecture.md §5](../../../backend/posts/docs/architecture.md#5-rest-api-surface), plus `/dev/users` (off when the `prod` profile is active) | — |
| JSON | camelCase fields, nulls included, `Instant` as ISO-8601 UTC with `Z` | snake_case; `+00:00` offsets |
| Validation errors | `400` `application/problem+json`, `detail` "Validation failed for one or more fields", plus an `errors` map of field → message. The frontends' `error.interceptor.ts` reads `detail` and `errors` | FastAPI returns `422` with a `detail` array |
| Other errors | `ProblemDetail` with `type`, `title`, `status`, `detail`, `instance`: 404 for an unknown entity or `X-Domain`, 403 for ownership, 409 for constraint violations (generic text), 500 for anything else (generic text) | FastAPI's `{"detail": ...}` |
| `X-Domain` | Missing or blank: 400. Unknown: 404. Not needed on `GET /domains` and `GET /domains/{id}` | — |
| Pagination | `page` (0-based), `size` (default 20, at most 100), repeated `sort=prop[,asc\|desc]`. The response is Spring's full `Page` JSON (`content`, `totalElements`, `totalPages`, `number`, `size`, `first`, `last`, `numberOfElements`, `empty`, `sort`, `pageable`). The frontends read `content`, `totalElements`, `totalPages`, `number` and `size` | — |
| Default sorts | `GET /users/{id}/posts` sorts by `createdAt` descending. The diary sends `sort=id` | — |
| Single-post responses | `flags`, `replyCount` and `resourceDisplayName` are only filled by the list endpoints | — |
| Trailing slashes | `/posts/` is a 404 | FastAPI redirects it (307) |
| CORS | Origins from `APP_CORS_ALLOWED_ORIGINS`; methods GET, POST, PUT, PATCH, DELETE, OPTIONS; all headers | Starlette answers a disallowed simple request with 200 and no CORS header; Spring may answer 403 |
| Unknown JSON fields | Ignored | Pydantic ignores them too, so this matches |
| Docs | `/swagger-ui.html`, `/v3/api-docs` | `/docs`, `/openapi.json` |

Each row is captured from the running Java API in [T2](#t2). The exact
validation messages (Hibernate Validator's defaults, such as "must not
be blank") are among them.

### 4.2 Stack

- **Python 3.14**, the version CI already installs.
  `python:3.14-slim` base image.
- **FastAPI** and **Pydantic v2** for routing, validation and OpenAPI.
  Request and response models use camelCase aliases.
- **SQLAlchemy 2.0 (ORM, synchronous)** with **psycopg 3**. The ORM is
  the closest match to the Java code's JPA layer. Synchronous code is
  simpler, and FastAPI runs `def` endpoints in a thread pool, which is
  plenty for this load. The four native SQL queries are copied as-is
  from the Java repositories: the flag upsert, the recursive soft delete
  of a subtree, the rankings, and the resource search with escaped LIKE
  patterns.
- **uvicorn** runs two servers in one process: the API on 8080 and
  management on 8081 ([§4.6](#46-observability)).
- **prometheus-client** for metrics.
- **pytest**, **pytest-cov**, **testcontainers** and **httpx** for tests.
- Pinned `requirements.txt` and `requirements-dev.txt`, the same
  pattern as `backend/imdb-data-python`. No Poetry or uv.

### 4.3 Layout

The layers mirror the Java packages, so a change on one side has an
obvious counterpart on the other:

```
backend/posts-python/
├── Dockerfile, requirements.txt, requirements-dev.txt, pytest.ini
├── CLAUDE.md, README.md
├── app/
│   ├── main.py          — builds the API and management apps, runs both servers
│   ├── config.py        — the environment contract (§4.5)
│   ├── db.py            — engine, one session and transaction per request
│   ├── domain.py        — X-Domain dependency and cache (CurrentDomainArgumentResolver + DomainService.requireByName)
│   ├── errors.py        — NotFound/Forbidden/InvalidRequest, ProblemDetail handlers (GlobalExceptionHandler)
│   ├── paging.py        — page/size/sort parsing, Spring Page JSON
│   ├── models.py        — SQLAlchemy mapped classes (entity/)
│   ├── schemas/         — Pydantic request/response models (dto/)
│   ├── repositories/    — every domain-owned query filtered by domain_id (repository/)
│   ├── services/        — business rules, one per Java service (service/)
│   ├── routers/         — one per Java controller (web/)
│   └── management.py    — health, info, prometheus, request metrics
└── tests/
    ├── unit/            — no Docker
    ├── integration/     — Testcontainers Postgres
    └── contract/        — black-box HTTP suite, runs against either backend
```

Domain resolution copies the Java approach. A FastAPI dependency reads
`X-Domain` and returns a `DomainRef(id, name)`. Found names are cached
in process. Unknown names aren't, since domains only change by
migration and a restart.

Transactions match `@Transactional`. Each request gets one session.
It commits on success and rolls back on any exception, so a post
created together with a flag is one transaction, as in
`PostService.createPost`. `created_at` and `updated_at` are set by the
application, as JPA auditing does.

Inserts take ids from the column's `nextval` default. The sequences
step by 50, because that's how Hibernate's pooled optimizer reserves
ids in blocks, so Python's ids jump by 50 per row. They can't collide
with Java's: only one backend runs at a time, and Java reserves a fresh
block, above every id Python used, each time it starts.

### 4.4 Schema and migrations

**The schema stays owned by the Java project's Flyway migrations**
(`backend/posts/src/main/resources/db/migration`). The Python backend
never creates or alters tables.

When Python is the backend, a one-shot `posts-migrate` service runs
the Flyway CLI image `flyway/flyway:12.4.0-alpine` against those same
SQL files, mounted read-only. `posts` starts only after it exits
successfully. Settings match the Java app's `spring.flyway.*`:
`schemas=posts`, `defaultSchema=posts`, `createSchemas=true`.

Both write the same `posts.flyway_schema_history` table, and Flyway's
checksums come from the file contents. So:

- A database migrated by Java can switch to Python, and back, with no
  migration and no data change.
- `scripts/docker-wait-for-posts.sh` works unchanged, since it only
  checks that the history table exists.
- A new migration is added once, in the Java project, and both backends
  pick it up.

The image tag matches the Flyway version Java uses: `./mvnw
dependency:list` resolves `flyway-core` 12.4.0 (checked 2026-12-10).
When Spring Boot upgrades Flyway, bump the tag in the same PR.

Python test databases apply the same SQL files directly, in version
order (none of them use Flyway placeholders). The contract suite uses
the real Flyway container instead, to test the production path.

### 4.5 Choosing the backend

A new override file, `docker-compose.posts-python.yml`, changes only
the `posts` service and adds `posts-migrate`:

```yaml
services:
  posts-migrate:
    image: flyway/flyway:12.4.0-alpine
    command: [-url=jdbc:postgresql://postgres:5432/posts-db, -user=postgres,
              -schemas=posts, -defaultSchema=posts, -createSchemas=true,
              -locations=filesystem:/flyway/sql, migrate]
    environment:
      FLYWAY_PASSWORD: ${POSTGRES_PASSWORD:-P@55w0rd}
    volumes:
      - ./backend/posts/src/main/resources/db/migration:/flyway/sql:ro
    depends_on:
      postgres: { condition: service_healthy }
  posts:
    build:
      context: ./backend/posts-python
    depends_on:
      posts-migrate: { condition: service_completed_successfully }
```

To switch, add this line to `.env`. Compose reads `COMPOSE_FILE` from
`.env`, so every script and every raw `docker compose` command follows
it:

```
COMPOSE_FILE=docker-compose.yml:docker-compose.posts-python.yml
```

Then run `./scripts/docker-reload.sh backend`. Delete the line and
reload again to switch back. The service name, ports, `BIND_ADDRESS`,
`depends_on` and CORS origins all come from `docker-compose.yml`
untouched.

**The environment contract.** The Python app reads the same variables
compose already gives the Java one, so the compose file needs no
different settings:

| Variable | Python use |
|---|---|
| `SPRING_DATASOURCE_URL` | `jdbc:postgresql://host:port/db`, parsed into a psycopg URL. A JDBC URL with options it can't map is a startup error |
| `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` | DB credentials |
| `APP_CORS_ALLOWED_ORIGINS` | Comma-separated origins |
| `SPRING_PROFILES_ACTIVE` | `/dev/users` is off when it contains `prod` |

The `SPRING_` names on a Python service read oddly, but they keep the
compose file identical for both backends. The alternative is in
[§8](#8-alternatives-and-recommendations).

**Kubernetes** stays Java-only. `k8s-run.sh` always builds
`backend/posts`, whatever `.env` says, because `COMPOSE_FILE` only
affects Compose. Kubernetes' `SERVER_SERVLET_CONTEXTPATH` (`/api`) is
therefore not part of the Python env contract.

### 4.6 Observability

The management server on 8081 serves:

- `/actuator/health` returns `{"status":"UP"}`.
  `/actuator/health/liveness` checks the process.
  `/actuator/health/readiness` also runs `SELECT 1`.
- `/actuator/info` returns the build name, version and time, baked in
  at image build time.
- `/actuator/prometheus` returns the Prometheus text format.

Prometheus already scrapes `posts:8081/actuator/prometheus`, so its
config doesn't change.

The Grafana dashboard's HTTP panels query
`http_server_requests_seconds_{bucket,count}`. The Python middleware
records a histogram under that same name, with Micrometer's labels:
`application="posts"`, `method`, `uri` as the route template (such as
`/posts/{postId}`, never the raw path), `status`, `outcome` and
`exception`. Its buckets are the Java SLO buckets (50 ms to 5 s), so
`histogram_quantile()` works. The JVM and HikariCP panels show no data
under Python ([Q3](#q3)).

As in the Java app, 8081 is never published to the host and has no
auth. Network isolation is the control.

### 4.7 Docker image

`python:3.14-slim`. Requirements are installed in their own layer
before the app is copied. The image runs as a non-root `posts` user
with UID and GID 1001, the same IDs the Java image uses, exposes 8080
and 8081, and has no compilers or dev dependencies in the final stage.

### 4.8 What changes outside `backend/posts-python`

| Area | Change | Phase |
|---|---|---|
| Frontends | None | — |
| Java backend, migrations | None. The SQL files are read in place | — |
| `docker-compose.yml`, `deploy/` | None | — |
| Kubernetes manifests, `k8s-*.sh` | None | — |
| `docker-compose.posts-python.yml` | New file | [2](#phase-2-scaffold-lookups-and-the-compose-switch) |
| `.env.example` | One commented `COMPOSE_FILE` line, with its explanation | [2](#phase-2-scaffold-lookups-and-the-compose-switch) |
| `scripts/docker-*.sh` | None | — |
| `scripts/posts-contract-test.sh` | New | [1](#phase-1-contract-test-suite-against-java) |
| `scripts/quality/` | `security-scan.sh` `MANIFESTS`: `requirements-dev.txt` in Phase 1, `requirements.txt` in Phase 2. The `posts-python` component in `quality-gate.sh` and `lib-tools.sh` in Phase 2, skipped in CI ([Q6](#q6)) | 1, 2 |
| `.github/workflows/quality.yml` | None ([Q2](#q2)) | — |
| `.claude/rules/` | A Python version of `posts-query-safety.md` for `backend/posts-python/app/**` | [2](#phase-2-scaffold-lookups-and-the-compose-switch) |
| Docs | README, root `CLAUDE.md` component table, `MONITORING-ARCHITECTURE.md` (what's missing under Python) | Each phase |

## 5. Security Considerations

The Python backend has to keep the Java API's posture exactly. It must
not quietly weaken it:

- **Domain scoping.** Every query on domain-owned data filters on
  `domain_id`. A lookup by id in another domain is a 404, never the row
  from the other domain. The contract suite checks this for every
  aggregate ([§7](#7-test-plan)).
- **Injection.** Only bound parameters: SQLAlchemy expressions or
  `text()` with `:name` binds. No f-strings or `%` formatting in SQL.
  The resource search escapes `\`, `%` and `_` exactly as
  `ResourceRepository.escapeLikePattern` does. Sorting is an allow-list
  of column names, never a request value pasted into `ORDER BY`.
- **Mass assignment.** Request models list their fields explicitly.
  Ids, `domain_id` and timestamps never come from the body.
- **Error leakage.** 409 and 500 bodies use the same generic text as
  Java. The cause is logged, not returned. FastAPI's debug mode is off.
- **Ownership.** The `userId` and `X-User-Id` checks are copied as they
  are. They aren't real security, and both backends say so
  ([architecture.md §5](../../../backend/posts/docs/architecture.md#5-rest-api-surface)).
- **Management port.** Same exposure as Java: never published to the
  host. Only `health`, `info` and `prometheus` exist.
- **Real diary data.** The `diary/cya` domain holds real data on
  Compose. Switching to a new backend is a risk to that data, so the
  switch steps in the README start with `./scripts/db-backup.sh`. The
  contract suite always runs on a throwaway Testcontainers database,
  never the stack's.
- **Supply chain.** Dependencies are pinned to exact versions and
  scanned by osv-scanner through `security-scan.sh`.

## 6. Phases and tasks

Each phase is one pipeline run, one branch and one PR. It passes
`./scripts/quality/quality-gate.sh` and `security-scan.sh`, leaves Java
as the default backend, and keeps the stack working.

### Phase overview

| Phase | Adds | Tasks | Python usable? | Status |
|---|---|---|---|---|
| [1. Contract test suite, against Java](#phase-1-contract-test-suite-against-java) | The black-box suite that defines "same behavior" | [T1–T3](#t1) | — | **Done** (2026-12-10) |
| [2. Scaffold, lookups and the Compose switch](#phase-2-scaffold-lookups-and-the-compose-switch) | App skeleton, errors, paging, management server, `/domains`, `/resource-categories`, `/post-types`, the override file | [T4–T12](#t4) | Read-only lookups | **Done** (2026-12-10); live `.env` switch check pending (you) |
| [3. Resources, users and rankings](#phase-3-resources-users-and-rankings) | `/resources`, `/dev/users`, `/rankings` | [T13–T18](#t13) | Browsing | **Done** (2026-12-11): [spec.md](spec.md) and reviews still in the spec folder; archive before Phase 4 |
| [4. Posts and flags, feature complete](#phase-4-posts-and-flags-feature-complete) | Every post and flag endpoint, the full contract run | [T19–T21](#t19) | **Yes, fully** | Not started |

### Running each phase with /feature-pipeline

The pipeline implements everything in `spec.md` in one run, and it
names its folder and branch after the requirements file. Every phase
uses the same input file, so every phase runs in this folder, on the
branch `feature/backend-posts-python`. All phases stay on that one
branch, with one commit per phase (decided 2026-12-10). Two things
must be reset between phases, or the next run picks up the old ones:
`spec.md` and `.base-ref` (the commit the pipeline diffs against).

**Checklist for each phase:**

1. **Answer the open questions** in [§9](#9-open-questions) that the
   phase needs. Each question says which phase it affects.
2. **Review `spec.md`** and change its `Status:` line from `Draft` to
   `Approved`.
3. **Commit the docs** on `feature/backend-posts-python`. The pipeline
   records the current commit as its base, so docs committed beforehand
   aren't part of its review.
4. **Make sure Docker Desktop is running.** The contract suite and the
   Testcontainers tests need it.
5. **Run the pipeline**, skipping its spec stage so the reviewed spec
   is used as written:

   ```
   /feature-pipeline docs/specs/backend-posts-python/backend-posts-python.txt --from=implement
   ```

   Don't run it without `--from=implement`. Stage 1 would re-plan the
   phase and overwrite `spec.md`. The pipeline also copies the input
   file to `requirements.txt` in this folder. That copy is expected.
6. **Review the result.** The pipeline never commits. Check its
   summary and the reports in this folder, then commit the phase on
   `feature/backend-posts-python` (never `.base-ref`). One PR at the
   end covers all phases.
7. **After the phase is committed,** ask Claude:
   *"Prepare the next phase of docs/specs/backend-posts-python."*
   Claude will:
   - move `spec.md`, `requirements.txt`, `implementation-notes.md` and
     the review reports into `phases/p<N>-<name>/`;
   - delete `.base-ref`;
   - update this plan's Status column, and anything learned that
     changes later phases;
   - write the next phase's `spec.md`, or, if a draft already exists in
     `phases/p<N>-<name>/`, finalize it with what the last phase
     recorded and move it to `spec.md`. New questions go in
     [§9](#9-open-questions).

### Phase 1: Contract test suite, against Java

**Goal:** an executable definition of the API contract that passes
against the Java backend, before any Python exists. A test that fails
against Java is a wrong test. The detail is in the archived [Phase 1 spec](phases/p1-contract/spec.md).

- <a id="t1"></a>**T1** — The harness in
  `backend/posts-python/tests/contract/`: pytest with httpx. Session
  fixtures use Testcontainers: a network, Postgres 16, the Flyway CLI
  container with the migration files, then the backend image named by
  `CONTRACT_IMAGE`. Also a migration compatibility test (Java first,
  then the CLI). Satisfies [R2](#r2) and [R4](#r4).
- <a id="t2"></a>**T2** — The behavior tests in [§7](#7-test-plan),
  and shape fixtures recorded from Java (`Page`, each `ProblemDetail`,
  the validation error). They pin down the
  [§4.1](#41-the-contract-to-match) rows, the Hibernate messages, and
  the undocumented cases (an invalid `sort` property, `size=0`, a
  disallowed CORS origin). Each one that looks wrong goes in
  [java-api-issues.md](java-api-issues.md) ([Q4](#q4)). Satisfies
  [R2](#r2).
- <a id="t3"></a>**T3** — `scripts/posts-contract-test.sh
  [java|python]` builds the image and runs the suite.
  `requirements-dev.txt` goes in `security-scan.sh`'s `MANIFESTS`,
  plus a first posts-python README. Satisfies [R2](#r2).

**Done when:** `./scripts/posts-contract-test.sh java` passes, covering
every endpoint in [§7](#7-test-plan).

### Phase 2: Scaffold, lookups and the Compose switch

The detail is in the archived [Phase 2 spec](phases/p2-scaffold/spec.md).

- <a id="t4"></a>**T4** — `config.py`: the environment contract
  ([§4.5](#45-choosing-the-backend)), JDBC URL parsing, the same
  default DB password as Java ([Q7](#q7)). Satisfies [R1](#r1).
- <a id="t5"></a>**T5** — `errors.py`, `paging.py`: `ProblemDetail`
  for every error, 422 turned into 400 with Hibernate-style `errors`
  messages, Spring's `Page` JSON and paging limits. Satisfies [R2](#r2).
- <a id="t6"></a>**T6** — `db.py`, `models.py`: one session and
  transaction per request, `search_path=posts`. Satisfies [R1](#r1).
- <a id="t7"></a>**T7** — `X-Domain` resolution and cache, and the
  lookup routes `/domains`, `/resource-categories` and `/post-types`,
  scoped by domain. Satisfies [R1](#r1) and [R2](#r2).
- <a id="t8"></a>**T8** — The API app: CORS, `redirect_slashes=False`,
  docs at `/swagger-ui.html` and `/v3/api-docs`. Satisfies [R1](#r1)
  and [R2](#r2).
- <a id="t9"></a>**T9** — `management.py`: health, info, prometheus,
  the `http_server_requests_seconds` middleware ([§4.6](#46-observability));
  both servers in one process; the Dockerfile ([§4.7](#47-docker-image)).
  Satisfies [R3](#r3).
- <a id="t10"></a>**T10** — `docker-compose.posts-python.yml` with
  `posts-migrate` and its own image name, the `.env.example` line, and
  README "Running with Docker → Choosing the posts backend". Satisfies
  [R3](#r3), [R4](#r4) and [R5](#r5).
- <a id="t11"></a>**T11** — Quality tooling: `posts-python` in
  `quality-gate.sh` and `touched_components`, left out when `CI=true`
  ([Q6](#q6)); `requirements.txt` in `MANIFESTS`; the new
  `.claude/rules/` file; `backend/posts-python/CLAUDE.md` and the root
  docs. Satisfies [R5](#r5).
- <a id="t12"></a>**T12** — A `lookups` marker on the contract tests
  for these routes, passing on both backends. Satisfies [R2](#r2).

**Manual checks:** with the `.env` line set, `./scripts/docker-run.sh`
starts the Python `posts` on `API_PORT`; `curl
localhost:$API_PORT/domains` works; Prometheus shows the `posts` target
up. Remove the line, run `./scripts/docker-reload.sh backend`, and Java
is back on the same database.

**Done when:** the contract tests for the lookup endpoints pass on
both backends, and the switch works both ways on a database that
already has data. Until Phase 4, the README marks Python as incomplete.

### Phase 3: Resources, users and rankings

The detail is in the [Phase 3 spec](spec.md). Counts, flag summaries
and rankings are proven with integration tests that seed posts and
flags in SQL, since Python can't write them until Phase 4.

- <a id="t13"></a>**T13** — Models and repositories for resources and
  users, including the batch `postCount` and `flagSummary` queries and
  the escaped search. Satisfies [R1](#r1).
- <a id="t14"></a>**T14** — `/resources` (create, paged list with
  `categoryId` and `search`, get, soft delete), with the services layer.
  Satisfies [R1](#r1) and [R2](#r2).
- <a id="t15"></a>**T15** — `/dev/users`, off under `prod`, with an
  `@Email`-like validator. Satisfies [R1](#r1) and [R2](#r2).
- <a id="t16"></a>**T16** — `/rankings`, with the native query copied
  from `PostFlagRepository.findTopRankedResourcesByPostType`. Satisfies
  [R1](#r1) and [R2](#r2).
- <a id="t17"></a>**T17** — Phase 2 review follow-ups: the default-sort
  fallback, and small test gaps. Satisfies [R2](#r2).
- <a id="t18"></a>**T18** — Contract suite maintenance: fix the flaky
  PATCH timestamp test and record J7, add a `resources` marker, and run
  both backends. Satisfies [R2](#r2).

**Manual checks:** on Python, the IMDB app's dashboard search, the
category filter and the rankings panel show the same results as on
Java for the same seeded data (`./scripts/docker-run.sh bigotry-data`).

### Phase 4: Posts and flags, feature complete

- <a id="t19"></a>**T19** — Every `/posts` route: create (with an
  optional flag in the same transaction), the top-level alternate
  endpoint, replies, get, the three paginated lists (flags, reply
  counts and titles in batches), PATCH, and DELETE with the recursive
  soft delete. Satisfies [R1](#r1).
- <a id="t20"></a>**T20** — `/posts/{id}/flags`: the upsert against
  the partial unique index (the same `ON CONFLICT` SQL), the active
  list, and removal with the ownership check. Satisfies [R1](#r1).
- <a id="t21"></a>**T21** — Full contract run on both backends, plus a
  side-by-side manual run of the IMDB app and the Angular diary on
  Python. Satisfies [R2](#r2) and [R4](#r4).

**Manual checks** (on Python, after `./scripts/db-backup.sh`): create,
reply to, flag, edit and delete posts in the IMDB app, in both
domains. Log in to the Angular diary and record an entry. Switch back
to Java, and everything written by Python reads back the same.

**Done when:** the whole contract suite passes locally on both
backends, and the README drops the "incomplete" note.

## 7. Test Plan

**Contract suite** (Testcontainers, needs Docker; runs against both
backends). The full case list is in [Phase 1 spec §7](phases/p1-contract/spec.md#7-test-plan).
In short:

- `X-Domain` missing, blank or unknown; the endpoints that don't need
  it.
- Cross-domain access for every aggregate, for reads and writes → 404.
- Validation boundaries: `score` 0/5 vs -1/6, `name` 32 vs 33
  characters, `username` 64 vs 65, blank text, bad email, and the
  `postTypeId`/`score` pair.
- Ownership (403), duplicates (409), soft deletes (the recursive
  subtree, the flag upsert).
- Paging defaults and limits, sorting, the LIKE escaping in search,
  rankings.
- Response shapes recorded from Java, `Z` timestamps, CORS.

**Python unit tests** (no Docker): config parsing, error mapping,
paging and sort parsing, the LIKE escaping, the metrics labels, and
service rules with repositories faked.

**Python integration tests** (Testcontainers Postgres, the migrations
applied in order): every repository query, including both domains and
the cross-domain case; the upsert under a repeated call; the recursive
delete.

**Migration compatibility:** CLI first, then Java (every contract
session); Java first, then the CLI `validate` and `migrate`
([T1](#t1)).

## 8. Alternatives and Recommendations

- **Framework.** FastAPI is recommended. Litestar is close in features
  but less widely used. Django REST Framework would bring an ORM and a
  migration system that fight Flyway. Flask needs add-ons for
  validation and OpenAPI.
- **Async.** Synchronous SQLAlchemy is recommended (KISS). Async
  (asyncpg) helps under high concurrency this app doesn't have, and
  costs harder testing and a second style of code.
- **SQL layer.** The SQLAlchemy ORM is recommended over raw psycopg.
  It is the counterpart of JPA, so the layers line up. The native
  queries stay as raw SQL in both.
- **Migrations.** The Flyway CLI on the Java files is recommended.
  Alembic would be a second schema history that has to be kept in
  step by hand. Having the Python app apply the SQL itself would mean
  re-implementing Flyway's history table and checksums.
- **Switching.** `COMPOSE_FILE` in `.env` is recommended, since nothing
  else changes. Alternatives: a script flag (`docker-run.sh --python`),
  which every compose script would need, and which raw `docker compose`
  commands wouldn't see; or compose profiles, which would mean editing
  `docker-compose.yml` and changing the default `up`.
- **Env names.** Reusing the `SPRING_*` names is recommended, so the
  compose file is identical. The alternative is neutral names (such as
  `POSTS_DB_URL`) set for both backends. That touches the compose file
  and the Java config.
- **Contract tests.** Explicit assertions plus shape fixtures are
  recommended over diffing whole recorded responses, which break on ids,
  timestamps and ordering. Testcontainers is recommended over running
  against the Compose stack: it stays away from real data and runs the
  same in CI.
- **Point out:** Python isn't kept in step with Java ([Q1](#q1)), and
  nothing checks it in CI ([Q2](#q2)), so it will fall behind as the
  posts API changes. New endpoints simply won't exist. A new migration
  can do worse: a new `NOT NULL` column without a default breaks
  Python's inserts into that table, because `posts-migrate` still
  applies every Java migration. Before relying on Python again after
  Java changes, run `./scripts/posts-contract-test.sh python` to see
  what broke.

## 9. Open Questions

**All of this feature's unresolved questions are here**, including the
ones phase specs raise. Each has the default that will be used if it
isn't answered, and the phase it affects. To answer one, replace the
placeholder after its **Answer:** with your decision (or "default").
Then ask Claude to apply the answers, and it will update the plan and
spec to match.

- <a id="q1"></a>**Q1. Keeping the two backends in step.** Affects:
  every posts API change after this feature, starting with the React
  diary's revisions (V20), attachments (V21) and renaming people.
  Should each posts API change land in both backends in the same PR,
  or should Python be a snapshot of the current API that may fall
  behind? Default: the same PR for both, enforced by the contract
  suite in CI ([Q2](#q2)).

  **Answer:** We do not need to keep backends in step. Just implement the python backend up to the current state as the java functionality. The java backend will still be the main backend (for now).

- <a id="q2"></a>**Q2. The contract suite in CI.** Affects:
  [Phase 4](#phase-4-posts-and-flags-feature-complete) (a CI job, now
  dropped).
  It builds both images and adds roughly 10 minutes to PRs that touch
  either backend. Run it in CI, or only locally and in the feature
  pipeline? Default: in CI, only on PRs touching `backend/posts/` or
  `backend/posts-python/`.

  **Answer:** Lets not include python in CI for now. I just want to run it locally. Python is just for learning/evaluation purposes for now.

- <a id="q3"></a>**Q3. The Grafana dashboard under Python.** Affects:
  [Phase 2](#phase-2-scaffold-lookups-and-the-compose-switch). The
  stack's Grafana (`http://localhost:${GRAFANA_PORT}`, default 3000)
  has one pre-built dashboard, "posts — JVM & HTTP overview"
  ([`posts-overview.json`](../../../deploy/docker/grafana/provisioning/dashboards/posts-overview.json)),
  with six charts:

  | Chart | Under Python |
  |---|---|
  | HTTP request rate by status | Works: Python emits the same metric |
  | HTTP p50 / p95 / p99 latency | Works |
  | 5xx error rate | Works |
  | HikariCP active connections | Empty: HikariCP is Java's DB connection pool |
  | JVM heap used | Empty: Java memory |
  | GC pause time | Empty: Java garbage collection |

  Should the dashboard also get Python versions of the last three
  (process memory, Python garbage collection, and SQLAlchemy pool
  connections)? Most of these metrics come free with
  `prometheus-client`; the pool needs one small custom gauge. It means
  editing `posts-overview.json`, the one change under `deploy/`.
  Default: no. Leave the three charts empty under Python and say so in
  `MONITORING-ARCHITECTURE.md`.

  **Answer:** Default.

- <a id="q4"></a>**Q4. Java behavior that looks like a bug.** Affects:
  [Phase 1](#phase-1-contract-test-suite-against-java) and every later
  phase. The suite records cases nobody has defined
  ([spec.md §4.4](phases/p1-contract/spec.md#44-observed-java-behavior)), such as an
  invalid `sort` property, which may give a 500. If Java does something
  wrong, should Python copy it, or should it be fixed in both? Default:
  the tests assert what Java does, Python copies it, and each such case
  is listed in `implementation-notes.md` and in the design-spec's open
  questions for a later decision. Java isn't changed in this feature.

  **Answer:** Do default. but document what Java does wrong in a new markdown file, and let me know what that markdown file is (so we can fix the Java version later).

- <a id="q5"></a>**Q5. Where the contract suite lives.** Affects:
  [Phase 1](#phase-1-contract-test-suite-against-java). It tests both
  backends but lives in `backend/posts-python/tests/contract/`, because
  that's where its virtualenv and tooling go. Keep it there, or give it
  its own `backend/posts-contract-tests/`? Default: keep it there.
  Moving it later is a rename plus one path in the script.

  **Answer:** keep it there.

- <a id="q6"></a>**Q6. What "no Python in CI" covers.** Affects:
  [Phase 1](#phase-1-contract-test-suite-against-java) and
  [Phase 2](#phase-2-scaffold-lookups-and-the-compose-switch). It
  follows from [Q2](#q2). CI runs two scripts on every PR, and both
  would pick up Python changes unless told not to:
  - `quality-gate.sh` runs the tests of each component a PR touches.
    Default: it gates `posts-python` locally, so the feature pipeline
    still enforces 85% coverage, but skips it when `CI=true` (set by
    GitHub Actions). CI never runs Python tests. The contract suite
    isn't part of the gate at all.
  - `security-scan.sh` runs Semgrep on changed files and osv-scanner on
    dependency files. It doesn't run any Python. Default: keep scanning
    the Python code and its `requirements*.txt` in CI too, since it
    costs little and catches leaked secrets and vulnerable dependencies.
    The alternative is to exclude `backend/posts-python/` from the CI
    scan.

  **Answer:** keep default

- <a id="q7"></a>**Q7. A default database password.** Affects:
  [Phase 2](#phase-2-scaffold-lookups-and-the-compose-switch) ([T4](#t4)).
  Java's `application.yml` has the compose password (`P@55w0rd`) as a
  built-in default, so it starts without any env vars. Should Python
  copy that default, or require `SPRING_DATASOURCE_PASSWORD`? Compose
  always sets it, so this only matters when you run Python by hand
  outside Docker (you would `export` it first). Default: require it,
  with no password in the code. Semgrep would flag a hardcoded one.

  **Answer:** Use the same default password as Java: `P@55w0rd`.
