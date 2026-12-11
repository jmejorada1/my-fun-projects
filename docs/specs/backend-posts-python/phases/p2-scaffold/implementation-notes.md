# Implementation notes: Phase 2 (scaffold, lookups, Compose switch)

## Files changed

Under `backend/posts-python/`:
- `requirements.txt`, `requirements-dev.txt`, `pytest.ini`, `.gitignore`, `.dockerignore`, `Dockerfile`, `CLAUDE.md`, `README.md`: setup, pins (runtime pins include transitive packages), image, docs.
- `app/config.py`: `load_settings`, JDBC URL parsing, `URL.create`.
- `app/db.py`, `app/models.py`: engine (pool 10, search_path `posts`), per-request session, three read-only models.
- `app/errors.py`: exceptions, `problem()`, handlers, validation message table, `UnexpectedErrorMiddleware`.
- `app/paging.py`, `app/schemas/{common,lookups}.py`.
- `app/domain.py`, `app/repositories/lookups.py`, `app/routers/{domains,resource_categories,post_types}.py`.
- `app/metrics.py` (new, not in spec §4.1): `MetricsMiddleware` and the histogram.
- `app/management.py`, `app/main.py`: management app, `create_api`, origin check, two uvicorn servers.
- `tests/support.py`, `tests/unit/*`, `tests/integration/*`: new tests.
- `tests/contract/test_lookups.py`, `test_errors.py`: `lookups` marker only.

Elsewhere: `docker-compose.posts-python.yml`, `.env.example`, `README.md`, `CLAUDE.md`, `MONITORING-ARCHITECTURE.md`, `scripts/quality/{lib-tools,quality-gate,security-scan}.sh`, `.claude/rules/posts-python-query-safety.md`, `spec.md` (ticks).

## Tests added

- R1/R2 config: `test_config.py`. Errors and validation table: `test_problem_errors.py`, `test_validation_messages.py`. Paging: `test_page_request.py`. Domain dependency: `test_domain_dependency.py`. Routes, CORS, docs paths, session commit/rollback: `test_api_app.py`.
- R3 management and metrics: `test_management.py`, `test_metrics.py`, `test_main.py`.
- Integration (Testcontainers + Flyway): `test_session.py` (commit, rollback, search path), `test_lookup_repositories.py` (both domains, cross-domain 404s, end-to-end routes).
- R2 contract: `lookups` marker on 8 `test_errors.py` tests and all of `test_lookups.py`.
- UID 1001 checked by hand: `docker run --rm --entrypoint id posts-contract-python:local -u` printed `1001`. SIGTERM: `docker stop` took 0.4 s, exit code 0.
- `CI=true` check: `touched_components` returns `posts` only; without it, `posts posts-python`.

## Deviations from spec

1. Unit test files renamed `test_problem_errors.py` and `test_page_request.py`: pytest (no `__init__.py`) can't import two files named `test_errors.py` / `test_paging.py`.
2. The gate and the docs run `pytest --ignore=tests/contract -m "not contract..."`: `tests/contract/test_migrations.py` calls `backend_name()` at import, which exits the run without `CONTRACT_BACKEND`.
3. `app/metrics.py` split out of `main.py`/`management.py` for clarity.
4. Added `UnexpectedErrorMiddleware` (inside CORS) so 500s keep CORS headers. The metrics middleware sits inside it, so it still sees the exception class.
5. 415 `detail` is "Content-Type '<type>' is not supported." (Spring's wording; the contract test pins only the status). It's 415 only when a Content-Type is sent, so a missing body without one stays 400.
6. Path parameters on lookup routes are aliased to `id`, so metric labels read `/domains/{id}` and conversion errors name `'id'`, as Java does.
7. Header conversion errors name the header in `X-User-Id` form (FastAPI reports `x-user-id`).
8. Validation: the `email` row maps a custom `email` error type. Phase 3 needs an `Email` validator raising it (no `email-validator` dependency added now).
9. Uvicorn's management server uses `access_log=False` instead of a lower log level: log levels on `uvicorn.error` are global and silenced the API's startup logs.
10. The security-scan flagged `bool(header)` (Semgrep nan-injection, false positive); rewritten as an explicit early return.

## Proposed improvements

- Ship a `psycopg` pool-size env var if the default 10 proves low (needs a decision; Java hardcodes it too).
- Make `test_migrations.py` import-safe without `CONTRACT_BACKEND` so unit runs needn't `--ignore` (touches Phase 1 tests, so left alone).

## Quality gate

- `./scripts/quality/quality-gate.sh --base b84b9fba6ed434c1fe2000257af5ac753f98dcf0 --threshold 85`: `PASS  posts-python: Coverage: 98%` (112 tests, integration included).
- `./scripts/posts-contract-test.sh python -m lookups`: `16 passed, 142 deselected in 10.20s`.
- `./scripts/posts-contract-test.sh java -m lookups`: `16 passed, 142 deselected in 23.98s`.
- `./scripts/quality/security-scan.sh --base <BASE_REF>`: `Security scan: PASS` (Semgrep 0, osv 0).
- `docker compose -f docker-compose.yml -f docker-compose.posts-python.yml config` renders; `posts` gets `image: posts-python:local`, both depends_on entries, and the base ports.

## Known limitations

- The live manual checks (switch via `.env`, Prometheus target, switch back) were not run: the user's stack is up. Left to the user.
- Only the lookups work; every other route is a 404 until Phases 3 and 4.
- Lookup lists are ordered by id (Java has no ORDER BY).

## Fix round 1 (2026-12-11)

Verified against the running Java API where a behavior was assumed: wrong-typed JSON bodies, missing `bodyText`, `sort=id,name` (200), `sort=id,bogus` (500), `sort=,desc` (200), id above Long range (400), and the default security headers.

- **S1** Fixed: `metrics.METHODS` allow-list, anything else is `UNKNOWN`; unit test with `MKCOL`/`BREW`.
- **S2** Fixed: `SecurityHeadersMiddleware` (outermost) sends Java's six default headers; unit test. SECURITY-CONSIDERATIONS item 6 corrected.
- **S3** Fixed: own `/swagger-ui.html` route pinned to `swagger-ui-dist@5.36.0` (no SRI hashes); unit test.
- **S4 / C9** Fixed: `backend/posts-python` and `docker-compose.posts-python.yml` added to `security-scan.sh --all` SOURCES.
- **S5** Fixed: page above `2**31-1` falls back to 0; unit test.
- **S6** Fixed: the port error no longer echoes the value.
- **S7** Fixed: origin read with `Headers(scope=scope).get("origin")`.
- **C1** Fixed: `readiness` is a sync `def`.
- **C2** Fixed: `NotBlank` rejects missing and `null` as "must not be blank"; "must not be null" stays for plain required fields. Tests and spec §4.4 rows updated; a new Java-passing contract test (`test_body_errors.py`) pins it.
- **C3** Fixed: body errors with a `_parsing`/`_type` error on a non-null input (and non-object root) give 400 "Failed to read request" with no `errors`. Confirmed on Java through new contract tests in `tests/contract/test_body_errors.py` (pass on Java; they need Phase 4 routes on Python). Spec §4.4 has a new row.
- **C4 / TG4** Fixed: any missing required header gives "Required header '<Name>' is not present." with no `type`/`errors`; unit test.
- **C5** Fixed: both scripts also refresh the venv when `requirements.txt` changes.
- **C6** Deferred (Low): same-origin `Origin` handling and the disallowed-preflight-method difference. Revisit in Phase 4 when POST routes exist.
- **C7 / TG9** Fixed: sort parsing follows Spring (every comma token is a property, trailing `asc`/`desc` is the direction); unit cases. No contract test added: Phase 3 can pin it on a paged route.
- **C8** Fixed: Docker helpers moved to `tests/docker_support.py`; the contract `conftest.py` imports them (no assertion changed). Dropped the `--ignore=tests/contract` workaround after making `test_migrations.py` skip inside the test body (the reviewer's recommendation); the gate is back to `-m "not contract"`. CLAUDE.md caveat reduced to "no conftest in unit/integration".
- **C10** Fixed: T10 marked "manual checks pending, user" in spec.md.
- **TG1** Fixed: integration test of no overlap between domains' post types, and a unit fake that honors the domain id plus a header-driven list test.
- **TG2** Fixed: `lookups` marker added to the four `test_shapes.py` tests (20 selected; Python and Java both pass).
- **TG3** Fixed: exact-JSON tests for `/resource-categories/{id}` and `/domains/{id}`.
- **TG5** Fixed: first-wins tested through `validation_messages` with two errors on one field.
- **TG6** Fixed: integration test where a commit-time unique violation gives 409 and no new row.
- **TG7** Fixed in part: the `email` branch has a unit test on the custom error type; a real validator is Phase 3.
- **TG8** Fixed: unit preflight test checks all six methods and the allow-origin echo.
- **TG10** Fixed: ids outside the long range give 400 "Failed to convert 'id'..." (`PathId`); unit test.
- **TG13** Fixed: configured username test.
- **TG11, TG12** Deferred (Low): signal-handler assertion and metric before/after deltas.
- Not done: Dockerfile layer order and dropping `workers=1` (both harmless).

Quality gate: `PASS  posts-python: Coverage: 98%` (131 tests). Contract: `python -m lookups` 20 passed, 141 deselected in 10.63s; `java -m lookups` 20 passed, 141 deselected in 22.37s; `java -k "test_body_errors or test_migrations"` 5 passed. Security scan not run, as asked. A full Java contract run also showed one existing failure, `test_posts.py::test_author_can_update_body` (a timestamp-precision comparison), unrelated to this change.
