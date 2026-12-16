# Python posts backend, Phase 1: contract test suite

**Source:** [backend-posts-python.txt](../../backend-posts-python.txt), Phase 1 of the [plan](../../implementation-plan.md#phase-1-contract-test-suite-against-java)  ·  **Date:** 2026-12-10  ·  **Status:** Approved

The shared design is in the plan. This spec covers only what this phase builds.

## 1. Summary

A black-box HTTP test suite for the posts API, in
`backend/posts-python/tests/contract/`. It starts a throwaway Postgres,
runs the Java project's Flyway migrations with the Flyway CLI, starts a
backend image, and checks the API's behavior: routes, status codes,
JSON shapes, errors, paging, domain scoping and CORS. In this phase it
must pass against the Spring Boot backend. Later phases run it against
the Python backend to prove the frontends can't tell the two apart.

No backend code changes. A test that fails against Java is a wrong
test, unless it exposes a Java bug, which goes to
[Q4](../../implementation-plan.md#q4).

## 2. Requirements Traceability

The requirement IDs are the plan's.

| ID | Requirement (paraphrased) | Covered by |
|---|---|---|
| [R2](../../implementation-plan.md#r2) | No frontend changes: an executable definition of the contract the frontends depend on | [T1](#t1), [T2](#t2), [T3](#t3) |
| [R4](../../implementation-plan.md#r4) | Either backend can be deployed: the Flyway CLI and the Java app's Flyway share one schema history | [T1](#t1) (migration compatibility test) |

## 3. Out of Scope

- Any Python backend code, Dockerfile or compose change (Phases 2–4).
- The `posts-python` quality-gate component. This phase adds only test
  code, which the coverage gate doesn't measure
  ([T6](../../implementation-plan.md#t6) adds it).
- Running the suite in CI. It runs locally and in the feature
  pipeline only ([Q2](../../implementation-plan.md#q2)).
- The `diary/cya` domain. The suite uses only `imdb/bigotry` and
  `imdb/standard`, which the migrations seed.

## 4. Design

### 4.1 Files

```
backend/posts-python/
├── README.md                 — what this directory is (work in progress), how to run the suite
├── requirements-dev.txt      — pinned: pytest, httpx, testcontainers
├── pytest.ini                — testpaths = tests, markers: contract
└── tests/contract/
    ├── conftest.py           — containers, client, helpers
    ├── shapes.py             — JSON shape comparison and record mode
    ├── fixtures/             — shapes recorded from the Java backend (*.json)
    ├── test_migrations.py
    ├── test_errors.py        — X-Domain, ProblemDetail, routing, CORS
    ├── test_lookups.py       — /domains, /resource-categories, /post-types
    ├── test_resources.py
    ├── test_users.py         — /dev/users
    ├── test_posts.py
    ├── test_flags.py
    ├── test_rankings.py
    ├── test_paging.py
    └── test_shapes.py
scripts/posts-contract-test.sh
```

### 4.2 Harness (`conftest.py`)

Session-scoped, in this order:

1. A Testcontainers `Network`.
2. `postgres:16-alpine` with network alias `postgres`,
   `POSTGRES_DB=posts-db`, `POSTGRES_USER=postgres`, and a password
   generated per run with `secrets.token_hex`. Never a hardcoded
   password.
3. `flyway/flyway:12.4.0-alpine` (the version `backend/posts` resolves,
   checked with `./mvnw dependency:list`). It mounts
   `backend/posts/src/main/resources/db/migration` read-only at
   `/flyway/sql`, with the arguments from the plan's
   [§4.5](../../implementation-plan.md#45-choosing-the-backend):
   `-url=jdbc:postgresql://postgres:5432/posts-db -user=postgres
   -schemas=posts -defaultSchema=posts -createSchemas=true
   -locations=filesystem:/flyway/sql migrate`, with the password from
   `FLYWAY_PASSWORD`. The fixture waits for it to exit and fails the
   session on a nonzero exit code, showing its logs.
4. The backend image named by the `CONTRACT_IMAGE` environment variable
   (required; the session fails with a clear message without it). Env:
   `SPRING_DATASOURCE_URL=jdbc:postgresql://postgres:5432/posts-db`,
   `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD`,
   `APP_CORS_ALLOWED_ORIGINS=http://localhost:4200`. Ports 8080 and
   8081 are mapped to free host ports. The fixture waits up to 180 s
   for `GET :8081/actuator/health/readiness` to return 200, and on
   timeout prints the container logs. Java runs its own Flyway on top
   of the CLI's history, so a clean start also proves the
   CLI-then-Java direction.
5. An `httpx.Client` on the API's base URL, plus helpers:
   - `headers(domain)` returns `{"X-Domain": domain}`.
   - `new_user(domain)` creates a user through `POST /dev/users`.
   - `new_resource(domain)` creates a resource through
     `POST /resources` in the domain's `movie` category.
   - `new_post(...)` creates a post.

   Names are unique per call (`ct-` plus 12 hex characters), so tests
   are independent and can run in any order. `resource.name` has a
   limit of 32 characters.

`CONTRACT_BACKEND` (`java` or `python`) is only read by tests that
apply to one backend.

### 4.3 Shape fixtures (`shapes.py`, `fixtures/`)

`assert_shape(name, body)` compares a response body with
`fixtures/<name>.json`. It checks the same keys at every level and the
same JSON type for each value (object, array, string, number, boolean,
null), using an array's first element as its element shape. Values
aren't compared. Behavior tests check the values that matter.

With `CONTRACT_RECORD=1` and `CONTRACT_BACKEND=java`, it writes the
fixture instead of comparing. Fixtures are only ever recorded from
Java. Record mode with `CONTRACT_BACKEND=python` fails.

These are the fixtures to record:

| Name | Request |
|---|---|
| `page-resources` | `GET /resources?size=1` with at least one resource |
| `page-posts` | `GET /resources/{id}/posts` with one flagged post that has a reply |
| `post-create` | `POST /posts` with a flag |
| `post-single` | `GET /posts/{id}` |
| `resource-single` | `GET /resources/{id}` |
| `rankings` | `GET /rankings` with one flag |
| `problem-404` | `GET /posts/999999999` |
| `problem-400-validation` | `POST /posts` with blank `bodyText` |
| `problem-400-header` | `GET /post-types` without `X-Domain` |
| `problem-403` | `PATCH /posts/{id}` by another user |
| `problem-409` | a duplicate `POST /resources` |
| `user` | `POST /dev/users` |

### 4.4 Observed Java behavior

Some cases aren't documented anywhere, so the test asserts what Java
actually does, and the Python backend will copy it
([Q4](../../implementation-plan.md#q4)). For each one, the implementer:

- records the observed status and body in `implementation-notes.md`
  under "Observed Java behavior";
- if it looks wrong (a 500 for bad input, a misleading message, a
  status that doesn't fit), adds an entry to
  [java-api-issues.md](../../java-api-issues.md) in the format that file
  describes, and a one-line comment in the test pointing to the entry.
  The Java code isn't changed.

The cases:

- `sort=nonexistentField` on a paged endpoint.
- `size=0`, `size=-1`, `page=-1`.
- A simple (non-preflight) request whose `Origin` isn't allowed. Spring
  may answer 403, whereas Starlette's middleware would answer 200
  without the header.
- `GET /domains/` (trailing slash).
- `DELETE /domains` (method not allowed).
- `/posts/abc` (path type mismatch) and `X-User-Id: abc`.
- A malformed JSON body.
- `score: 5.5` and `score: "5"` (Jackson's coercion rules).

### 4.5 Runner (`scripts/posts-contract-test.sh`)

```
./scripts/posts-contract-test.sh [java|python] [pytest args...]   # default java
```

The script:

1. Checks that `docker info` works. If it doesn't, it says so and exits
   1. It never starts Docker itself.
2. Builds the image from `backend/posts` or `backend/posts-python` as
   `posts-contract-<backend>:local`. For `python` before Phase 2, it
   exits 1 with "backend/posts-python has no Dockerfile yet".
3. Creates `backend/posts-python/.venv` from `requirements-dev.txt` if
   it's missing or the file changed, as `quality-gate.sh` does for the
   loaders.
4. Runs `pytest -m contract tests/contract` with `CONTRACT_BACKEND` and
   `CONTRACT_IMAGE` set, passing the extra args through.

The script follows the existing scripts' conventions: `set -euo
pipefail`, run from the repo root, and the refuse-to-be-sourced guard
from `docker-wait-for-posts.sh`.

### 4.6 Tooling

- `security-scan.sh`: add `backend/posts-python/requirements-dev.txt`
  to `MANIFESTS`, so osv-scanner checks the new dependencies.
- `.gitignore`: `backend/posts-python/.venv/` and `.pytest_cache/`, if
  the existing patterns don't already cover them.

## 5. Security Considerations

- **Never the real database.** The suite only talks to containers it
  starts itself. It doesn't read `.env`, `API_PORT` or any host port of
  the running stack, so it can't write test data into the diary's real
  data.
- **No secrets in the repo.** The Postgres password is generated per
  run.
- **Read-only mounts.** The migration directory is mounted `:ro`. The
  suite must never write there (see `.claude/rules/flyway-migrations.md`).
- **Domain scoping is a security property.** The cross-domain tests in
  §7 are what will catch an IDOR in the Python backend. They cover
  every aggregate, for reads and writes.
- **Dependencies** are pinned to exact versions and scanned ([T3](#t3)).

## 6. Implementation Tasks

- [x] <a id="t1"></a>**T1** — `backend/posts-python/requirements-dev.txt`,
  `pytest.ini`, `tests/contract/conftest.py`, `test_migrations.py`.
  The harness from §4.2, and the migration compatibility test: with
  `CONTRACT_BACKEND=java` only, on its own fresh Postgres, start Java
  first, then run the Flyway CLI `validate` and `migrate` → both exit
  0, and `flyway_schema_history` has the same rows as before. On the
  main session database, every history row has `success = true` and
  the versions match the `V*.sql` files.
  — satisfies [R2](../../implementation-plan.md#r2), [R4](../../implementation-plan.md#r4)
  — tests: `test_migrations.py::test_cli_history_matches_files`,
  `::test_java_first_then_cli_validates`, plus the session start
  itself.
- [x] <a id="t2"></a>**T2** — `tests/contract/shapes.py`, `fixtures/`,
  and the `test_*.py` files in §4.1. Every case in §7, the shape
  fixtures recorded from Java (§4.3), and the observed behavior from
  §4.4 written in `implementation-notes.md`, with the cases that look
  wrong added to `docs/specs/backend-posts-python/java-api-issues.md`.
  — satisfies [R2](../../implementation-plan.md#r2)
  — tests: the cases themselves, plus unit tests of `assert_shape`
  (missing key, extra key, type change, null vs value, empty array →
  each a clear failure message).
- [x] <a id="t3"></a>**T3** — `scripts/posts-contract-test.sh`,
  `MANIFESTS` in `security-scan.sh`, `.gitignore`,
  `backend/posts-python/README.md`. The README says this directory will
  hold the Python backend, links the plan, and explains how to run and
  re-record the suite.
  — satisfies [R2](../../implementation-plan.md#r2)
  — tests: `./scripts/posts-contract-test.sh java` passes;
  `./scripts/posts-contract-test.sh python` exits 1 with the "no
  Dockerfile yet" message; `bash -n` on the script.

**Done when:** `./scripts/posts-contract-test.sh java` passes from a
clean checkout (after the first Java image build, which takes a few
minutes), `security-scan.sh` is clean, and `quality-gate.sh` reports
nothing to gate.

## 7. Test Plan

All of these need Docker. Each is one or more pytest functions marked
`contract`.

**Headers and errors** (`test_errors.py`)

- `GET /post-types` without `X-Domain` → 400 problem. With
  `X-Domain: "  "` → 400. With `X-Domain: nope` → 404 problem whose
  `detail` names the domain.
- `GET /domains` and `GET /domains/{id}` without `X-Domain` → 200.
- Every error response has content type `application/problem+json` and
  `type`, `title`, `status`, `detail`; `instance` if Java sends it
  (shape fixtures).
- 409 and 500 bodies never contain SQL, table or constraint names.
- `DELETE /posts/{id}` without `X-User-Id` → 400.
- An allowed `Origin: http://localhost:4200` →
  `Access-Control-Allow-Origin: http://localhost:4200`. A preflight
  `OPTIONS /posts` with that origin and
  `Access-Control-Request-Headers: X-Domain,X-User-Id,Content-Type` →
  allowed. The same preflight from `http://evil.example` → no
  `Access-Control-Allow-Origin`.
- The §4.4 cases, as observed.

**Lookups** (`test_lookups.py`)

- `GET /domains` includes `imdb/bigotry` and `imdb/standard`.
  `GET /domains/999999999` → 404.
- `GET /resource-categories` in each domain → 10 categories, each with
  the `id` belonging to that domain. A category id from `imdb/bigotry`,
  fetched with `X-Domain: imdb/standard` → 404.
- `GET /post-types` in `imdb/bigotry` includes `racism`, `sexism` and
  `lgbtq-phobic`. The same cross-domain 404 applies.

**Resources** (`test_resources.py`)

- Create → 201 with `postCount` 0 and an empty `flagSummary`.
- `name` of 32 characters → 201; 33 → 400 with `errors.name`. Blank
  `displayName` → 400. `displayName` of 512 characters → 201; 513 →
  400. Missing `categoryId` → 400.
- `categoryId` from the other domain → 404. A duplicate `name` in the
  same domain → 409 with the generic text. The same `name` in the other
  domain → whatever Java does (record it in §4.4's notes).
- `GET /resources?search=` is case-insensitive and matches part of the
  name. `search=50%` matches only a resource whose `displayName`
  contains the literal `50%`, and `search=a_b` only a literal `a_b`.
- `categoryId` filter: only that category's resources.
- After a post, a reply and two flags, `postCount` and `flagSummary`
  count the reply too, and a soft-deleted post isn't counted.
- `DELETE /resources/{id}` → 204. Then `GET` → 404, and it's gone from
  the list. From the other domain → 404.

**Users** (`test_users.py`)

- Create → 201. `username` of 64 characters → 201; 65 → 400. `email`
  `not-an-email` → 400. A duplicate username → 409.
- `GET /dev/users/by-username/{name}` finds it, and → 404 from the other
  domain. `DELETE` a user with no posts → 204; a user with posts → 409.

**Posts** (`test_posts.py`)

- `POST /posts` without a flag → 201 with `flag: null`. With
  `postTypeId` and `score` → 201 with the flag. With only one of them →
  400. `score` 0 and 5 → 201; -1 and 6 → 400 with `errors.score`.
  Blank `bodyText` → 400 with `errors.bodyText`. Unknown `username` →
  404. A `postTypeId` from the other domain → 404, and no post is
  created (the transaction rolls back: the resource's `postCount` is
  unchanged).
- With `parentPostId`: the reply takes the parent's `resourceId`, even
  when the body sends another one.
- `POST /resources/{id}/posts` and `POST /posts/{id}/replies` → 201.
  A `userId` from the other domain → 404.
- `GET /posts/{id}` → `flags`, `replyCount` and `resourceDisplayName`
  as Java returns them for a single post (shape fixture).
- `GET /resources/{id}/posts` lists only top-level posts, each with its
  `flags`, `replyCount` (direct, active replies) and
  `resourceDisplayName`.
- `GET /posts/{id}/replies` lists direct replies only, not
  grandchildren.
- `GET /users/{id}/posts` includes replies, newest first.
- `PATCH` by the author → 200 with the new `bodyText` and a later
  `updatedAt`. By another user → 403. Blank `bodyText` → 400.
- `DELETE` by the author on a post with replies two levels deep → 204.
  Then the post, child and grandchild each → 404, and the parent's
  lists and counts drop them. By another user → 403. Twice → 404.
- Every timestamp matches
  `^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,9})?Z$`.
- Cross-domain: get, reply, PATCH, DELETE and list replies on a post
  from the other domain → 404.

**Flags** (`test_flags.py`)

- `POST /posts/{id}/flags` → 200. Again with the same `postTypeId` and
  a new score → 200 with the same `id` and the new score. The list
  shows one flag.
- `score` 0 and 5 → 200; -1 and 6 → 400. Missing `userId` → 400.
- `DELETE /posts/{id}/flags/{flagId}` by the post's author → 204. By
  another user → 403. Twice → 404. On a post from the other domain →
  404.
- Flags on a deleted post: list → 404.

**Rankings** (`test_rankings.py`)

Rankings are domain-wide, so these tests use a fresh domain state, or
assert only on the resources they created.

- Each post type in the domain appears once, including types with no
  flags (empty `resources`).
- At most 5 resources per post type, ordered by `averageScore`, then
  `flagCount`, both descending.
- A deleted post's flags and a deleted resource aren't ranked.

**Paging** (`test_paging.py`)

- No params → `size` 20, `number` 0. `size=500` → `size` 100.
  `page=999` → empty `content`, correct `totalElements` and
  `totalPages`.
- `sort=id` → ascending ids; `sort=id,desc` → descending.
- The §4.4 paging cases, as observed.

**Shapes** (`test_shapes.py`): every fixture in §4.3.

**Migrations** (`test_migrations.py`): the cases in [T1](#t1).

## 8. Alternatives & Recommendations

- **Explicit assertions plus shape fixtures**, recommended, instead of
  diffing whole recorded responses. Whole-response diffs break on ids,
  timestamps and ordering, and need a normalizer that grows into its
  own project.
- **Testcontainers**, recommended, instead of running against the
  Compose stack. It keeps the suite away from real data, runs the same
  in CI, and can start a Java and a Python stack in turn without port
  clashes. The cost is a few minutes for the first Java image build.
- **The suite lives under `backend/posts-python`** even though it also
  tests Java, because that's where its virtualenv and tooling go
  ([Q5](../../implementation-plan.md#q5)).

## 9. Open Questions

None here. All of this feature's open questions, including the two
this phase raises ([Q4](../../implementation-plan.md#q4) and
[Q5](../../implementation-plan.md#q5)), are in the plan's
[§9](../../implementation-plan.md#9-open-questions).
