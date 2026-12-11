# Security Review: Python posts backend, Phase 1 (contract test suite)
**Base:** 240d24b9c609dc35d8423d208faf88ea84d325de · **Date:** 2026-12-10 · **Result:** PASS WITH NOTES

| ID | Severity | Location (file:line) | Issue | Exploit scenario | Suggested fix |
|----|----------|----------------------|-------|------------------|---------------|
| S1 | Low | `/Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/contract/conftest.py:101` | `with_exposed_ports(8080, 8081)` gives docker-py `ports={'8080': None, '8081': None}` (I checked this in the installed `testcontainers/core/container.py:219,267`). Docker then publishes a random host port on **every** interface, not just loopback. This goes against the repo's loopback-by-default posture (SECURITY-CONSIDERATIONS item 11, `BIND_ADDRESS=127.0.0.1`). | While the suite runs (about a minute), any device on the same network can scan the host. It can then reach the throwaway Java API, including the unauthenticated create/list/delete `/dev/users` endpoint, and the actuator on 8081. Impact is limited: the database is ephemeral, gets a random password, and holds only test data. But an outside party could inject rows mid-run and make the suite fail or flake. | Bind the published ports to loopback, e.g. `.with_bind_ports(8080, ("127.0.0.1", None))` and the same for 8081. docker-py accepts a `(host_ip, host_port)` tuple, even though testcontainers types the argument as `int`. Then check that `get_exposed_port` still resolves. |
| S2 | Low | `/Users/johnpmejorada/dev/my-fun-projects/.gitignore:24-26` | The new ignore block covers `.venv/` and `.pytest_cache/` but not `__pycache__/`. The `.pyc` files under `backend/posts-python/tests/contract/__pycache__/` (from cpython-314, pytest 9.2.0) show up in `git ls-files --others --exclude-standard`. | `git add backend/posts-python` would commit compiled bytecode. That bytecode embeds absolute host paths (`/Users/<username>/...`), which leak local account details into the repo, and stale `.pyc` can hide what the source actually does. | Add `__pycache__/` (or `backend/posts-python/**/__pycache__/`) to `.gitignore`, and don't stage the existing `.pyc` files. |
| S3 | Info | `/Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/requirements-dev.txt:1-19`, `/Users/johnpmejorada/dev/my-fun-projects/scripts/posts-contract-test.sh:47`, `conftest.py:18` | Supply-chain pinning is good but not complete. All 19 packages are pinned to exact versions (the transitive set looks complete for Python 3.14), but without `--require-hashes`. `pip install --upgrade pip` installs whatever pip is latest. `postgres:16-alpine` is a floating tag (the same as `docker-compose.yml`). `flyway/flyway:12.4.0-alpine` is pinned to a version tag, not a digest. | A compromised or re-tagged upstream artifact would get into a local dev/test run. That needs an upstream compromise, and the harness runs no production data. | Optional: pin pip (`pip==X`) or skip the upgrade. Consider `pip-compile --generate-hashes` plus `--require-hashes` if CI ever runs this suite. Leave the images as they are, to stay consistent with compose. |

## Scanner results
- Stamp: `base=240d24b9c609dc35d8423d208faf88ea84d325de` matches BASE_REF. `tree=3dac9b9...`.
- Semgrep: `SUMMARY errors=0 warnings=0 info=0`. Nothing to triage.
- osv-scanner: `SUMMARY vulns=0 blocking=0 (CVSS >= 7.0)` on `backend/posts-python/requirements-dev.txt`. Nothing to triage.
- The `MANIFESTS` change in `/Users/johnpmejorada/dev/my-fun-projects/scripts/quality/security-scan.sh:59` correctly adds `backend/posts-python/requirements-dev.txt`, so this manifest is now scanned in diff mode and in `--all` mode. No other change to scan behavior.

## Pre-existing issues (not introduced by this change)
- The Java image still has the default datasource password `P@55w0rd` and `localhost:5432` in `backend/posts/src/main/resources/application.yml:5-7`. This is known (SECURITY-CONSIDERATIONS item 3). The harness overrides both with `SPRING_DATASOURCE_URL`/`_PASSWORD` env vars, which take precedence over `application.yml`. Even without the override, in-container `localhost` doesn't reach the host's Compose Postgres.
- `/dev/users` is unauthenticated (known item 8). S1 only matters because of it.

## Checked and clean
- **Secrets:** no committed credentials anywhere in `backend/posts-python/` or the runner script. The DB password is `secrets.token_hex(16)` per session (`conftest.py:136`) and per isolated test (`test_migrations.py:41`), and is only passed as container env. Flyway/Spring failure logs don't echo it. Fixtures record only key/type shapes (`shapes.py:8-26`), never values, so no response data is persisted.
- **Isolation from the real Compose DB / `.env`:** each session creates its own user-defined Docker `Network()`. The `postgres` alias resolves only on that network, and Compose's network isn't attached. The Postgres container publishes no host port. Nothing reads `.env` or calls `docker compose`. Image tags `posts-contract-{java,python}:local` don't collide with the images Compose builds. The README's claim that it "never touches the Compose stack or `.env`" holds.
- **Container/mount safety:** the only bind mount is the migrations directory, `:ro` (`conftest.py:71`). `REPO_ROOT = parents[4]` correctly resolves to the repo root. No privileged containers, no host networking, and the Docker socket isn't mounted by the suite (only by testcontainers' own Ryuk reaper, `testcontainers/ryuk:0.8.1`, its standard behavior). Containers are stopped in `finally`/fixture teardown, and Ryuk covers crashes.
- **Shell script input handling (`scripts/posts-contract-test.sh`):** the backend argument is whitelisted through `case` (`java|python`, otherwise exit 1). Every expansion is quoted. Pytest passthrough uses `"$@"`. It uses `set -euo pipefail`, guards against sourcing, and never starts Docker itself. `CONTRACT_IMAGE`/`CONTRACT_BACKEND` reach only pytest/testcontainers, not a shell.
- **Record mode (`shapes.py:64-77`):** the write path is `FIXTURES_DIR / f"{name}.json"` with `name` taken only from literals in the tests, so there's no path traversal. It refuses to record unless the backend is `java`.
- **CORS tests:** they assert that a foreign origin gets no `Access-Control-Allow-Origin` and a 403. The harness's `APP_CORS_ALLOWED_ORIGINS` is a fixed `http://localhost:4200` on the throwaway container only.
- **`.claude/rules/`:** none of the rule globs match the changed files (all target `backend/posts/src/...` or `frontend/...`), so no rule applies.
- **Compare pass:** `implementation-notes.md` makes no security claim the code contradicts, and lists every in-scope new file. Its `.gitignore` entry matches the diff but doesn't mention `__pycache__` (S2). Nothing in the notes gave a concrete reason to drop or downgrade S1–S3.

---

# Security Review: Python posts backend, Phase 1 (contract test suite), VERIFY after fix round 1
**Base:** 240d24b9c609dc35d8423d208faf88ea84d325de · **Date:** 2026-12-10 · **Result:** PASS

| ID | Severity | Location (file:line) | Issue | Status | Evidence |
|----|----------|----------------------|-------|--------|----------|
| S1 | Low | `/Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/contract/conftest.py:99` | Backend ports 8080/8081 were published on all host interfaces | **Verified** (Resolved) | `with_exposed_ports(8080, 8081)` is gone. `start_backend` now sets `container.ports = {"8080": ("127.0.0.1", None), "8081": ("127.0.0.1", None)}` before `start()`, so docker-py binds random host ports on loopback only. `start_backend` is the only place any port is published, and both the session fixture and `test_java_first_then_cli_validates` use it. `get_exposed_port` still resolves: the notes report `158 passed`. |
| S2 | Low | `/Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/.gitignore:1-4` | `__pycache__/` was not ignored, so `.pyc` files with absolute local paths could be committed | **Verified** (Resolved) | New per-directory `.gitignore` with `.venv/`, `__pycache__/`, `*.pyc`, `.pytest_cache/`. The root `.gitignore` is back to unchanged (`git diff <BASE_REF> -- .gitignore` is empty). `tests/contract/__pycache__/` has been regenerated by the latest run but no longer appears in `git ls-files --others --exclude-standard`. |
| S3 | Info | `/Users/johnpmejorada/dev/my-fun-projects/scripts/posts-contract-test.sh:44-49`, `requirements-dev.txt`, `conftest.py:15` | Supply-chain pinning was incomplete | **Verified** for the actionable part. The rest is **Accepted-as-is** | `pip install --upgrade pip` is removed, so the runner installs only the 19 exact-pinned packages. Still open, by choice and as I suggested: no `--require-hashes`, and `postgres:16-alpine` stays a floating tag (it matches `docker-compose.yml`). Both were optional. Neither blocks. |

**New issues introduced by the fixes:** none.

## Scanner results
- Stamp: `base=240d24b9c609dc35d8423d208faf88ea84d325de` matches BASE_REF. `tree=7a4927c4...` (re-run after the fixes).
- Semgrep: `SUMMARY errors=0 warnings=0 info=0`. Nothing to triage.
- osv-scanner: `SUMMARY vulns=0 blocking=0 (CVSS >= 7.0)` on `backend/posts-python/requirements-dev.txt`. Nothing to triage.

## Pre-existing issues (not introduced by this change)
No change from the first report: the Java default datasource password in `application.yml` (known item 3, overridden by the harness) and the unauthenticated `/dev/users` (known item 8).

## Checked and clean
I re-checked these fix-touched areas for regressions:
- **Migrations mount:** still `:ro` (`conftest.py:69`).
- **`backend_name()` (`conftest.py:28-32`):** `CONTRACT_BACKEND` is now whitelisted to `java|python`, or the run exits with code 2. `shapes.record` (`shapes.py:76-78`) uses it, so record mode can't run against an unvalidated backend name. The write path is still built only from literal fixture names.
- **`container_logs` and the readiness early exit (`conftest.py:105-122`):** only local container logs go into exception text. The DB password is random per run, and Spring/Flyway don't print it.
- **`LEAKY` (`conftest.py:24`):** a test-only assertion regex that looks for SQL or constraint leakage in error bodies. It strengthens the data-exposure checks and adds no risk.
- **Runner script:** argument whitelist, quoting and `"$@"` passthrough are unchanged. No new inputs.
- **Isolation:** still a per-session Docker network, no Postgres host port, and no use of `.env` or Compose.
- I read the notes after the code: the "Fix round 1 (2026-12-10)" entries for S1, S2 (via C1) and S3 match what the code does.
