# CLAUDE.md — posts API (Python)

FastAPI / Python 3.14 reimplementation of `backend/posts`, built in
phases. Java is the reference: the contract suite in `tests/contract/` is
the source of truth, so where a doc and a contract test disagree, the test
wins. The design is in
[the plan](../../docs/specs/backend-posts-python/implementation-plan.md).
Check the code for what exists now.

## Commands (run from `backend/posts-python`)

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt
.venv/bin/python -m pytest -m "not contract"                 # unit + integration
.venv/bin/python -m pytest -m "not contract and not integration"   # unit only, no Docker
../../scripts/posts-contract-test.sh python [pytest args]     # black-box suite, Docker
../../scripts/quality/quality-gate.sh posts-python [--unit-only]
```

- Test file names must be unique across `tests/` (no `__init__.py`).
- Don't add a `conftest.py` under `tests/unit` or `tests/integration`:
  the contract suite's `conftest.py` is imported by name (`from conftest
  import ...`), and a second one would shadow it. Shared helpers go in
  `tests/support.py`, `tests/docker_support.py` or
  `tests/integration/pg_fixtures.py`.
- Integration tests start Postgres and run the Java project's Flyway
  migrations through Testcontainers. Docker must be running.
- Never change a contract test's assertions to make Python pass, and
  never re-record fixtures from Python. Java quirks are copied on purpose
  ([java-api-issues.md](../../docs/specs/backend-posts-python/java-api-issues.md)).

## Code style

PEP 8 with type hints on function signatures. Handlers are plain `def`
(sync SQLAlchemy runs in FastAPI's thread pool). Lookup routers call
repositories directly; routes with rules (resources, users, rankings) go
through `app/services/`.
Config comes only from the `SPRING_*` and `APP_CORS_*` variables compose
already sets for Java; see `app/config.py`.
