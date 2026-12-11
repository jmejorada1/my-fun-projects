# Implementation notes: Python posts backend, Phase 1

## Files changed

- `backend/posts-python/requirements-dev.txt`: pinned pytest, httpx, testcontainers and their dependencies (`pip freeze`).
- `backend/posts-python/pytest.ini`: `testpaths`, `contract` marker.
- `backend/posts-python/.gitignore`: `.venv/`, `__pycache__/`, `*.pyc`, `.pytest_cache/` (mirrors `backend/imdb-data-python`).
- `backend/posts-python/README.md`: what the directory is, how to run and re-record the suite.
- `backend/posts-python/tests/contract/conftest.py`: Testcontainers harness (network, Postgres, Flyway CLI, backend image), request helpers.
- `backend/posts-python/tests/contract/shapes.py`: `assert_shape` and record mode.
- `backend/posts-python/tests/contract/fixtures/*.json`: 12 shapes recorded from Java.
- `backend/posts-python/tests/contract/test_*.py`: migrations, errors, lookups, resources, users, posts, flags, rankings, paging, shapes (with `assert_shape` unit tests).
- `scripts/posts-contract-test.sh`: runner.
- `scripts/quality/security-scan.sh`: `requirements-dev.txt` added to `MANIFESTS`.
- `docs/specs/backend-posts-python/java-api-issues.md`: J1 to J6.

## Tests added

158 tests after fix round 1 (136 before), all passing against Java.

- R2: every `test_*.py` above; the cases in spec §7 map one to one to the file named there.
- R4: `test_migrations.py::test_cli_history_matches_files` (also the session start: Flyway CLI migrate, then Java's own Flyway on top), `::test_java_first_then_cli_validates`.
- `assert_shape` unit tests (missing key, extra key, type change, null vs value, empty array both ways, missing fixture, record mode refused for python) are in `test_shapes.py`.

## Observed Java behavior

| Case | Status and body |
|---|---|
| `sort=nonexistentField` | 500 problem, "An unexpected error occurred" ([J1](../../java-api-issues.md)) |
| `size=0`, `size=-1` | 200, falls back to `size` 20 |
| `page=-1`, `page=abc` | 200, falls back to `number` 0 |
| Simple request, `Origin: http://evil.example` | 403 `text/plain` "Invalid CORS request", no CORS header ([J3](../../java-api-issues.md)) |
| Preflight from the disallowed origin | 403, same body |
| `GET /domains/` | 404 problem, "No static resource domains." ([J2](../../java-api-issues.md)) |
| `DELETE /domains` | 405 problem, "Method 'DELETE' is not supported.", `Allow: GET` |
| `/posts/abc` | 400 problem, "Failed to convert 'postId' with value: 'abc'" |
| `X-User-Id: abc` | 400 problem, "Failed to convert 'X-User-Id' with value: 'abc'" |
| Malformed JSON, or no body | 400 problem, "Failed to read request" |
| Body with `Content-Type: text/plain` | 415 problem |
| `score: 5.5`, `"5"`, `3.0` | 201, stored as 5, 5, 3 ([J4](../../java-api-issues.md)) |
| Same resource `name` in the other domain | 201 (uniqueness is per domain) |
| Same username in the other domain | 201 |
| Resource `search` | Matches `displayName` only, not `name`, case-insensitively, with `%` and `_` escaped |
| Whitespace `X-Domain` | Not testable with httpx (rejects the header); an empty value gives 400 "Required header 'X-Domain' is not present." |

Other things seen:

- Problem bodies have no `type` field, except validation errors, which carry `"type": "about:blank"`. The fixtures pin both.
- Flyway's history has an extra row with a null version (the schema-creation row), so the migration tests compare versioned rows to the `V*.sql` files and compare the whole table before and after.
- `POST /posts` returns the new flag in `flag`; `post.flags` is `[]` and `post.resourceDisplayName` is null there.
- Preflight and simple-request rejection both return 403.

## Deviations from spec

1. `X-Domain` blank test sends an empty value instead of `"  "`, because httpx refuses whitespace-only header values (the server answers 400 for both).
2. Spec §7 says the resource search matches "part of the name"; Java matches `displayName`. The tests assert that.
3. `page-resources` fixture is recorded with `size=1` plus a `search` for the test's own resource, so the first element is guaranteed to have a non-empty `flagSummary`.
4. Spec §7 says every error has `type`. Java omits it on every problem body except validation errors (`"about:blank"`), so the suite requires `title`, `status`, `detail` and `instance`, and fails if a non-validation error carries `type`.

## Proposed improvements

- Rankings are domain-wide and the suite shares one database, so ranking tests use post types no other test flags where they assert absence or emptiness. A per-test domain would be cleaner but needs a new seeded domain, which means a migration. Not worth it for a learning snapshot.

## Quality gate

- `./scripts/posts-contract-test.sh java`: `136 passed in 54.65s`.
- `./scripts/posts-contract-test.sh python`: exits 1, "backend/posts-python has no Dockerfile yet."
- `bash -n scripts/posts-contract-test.sh`: ok.
- `quality-gate.sh` and `security-scan.sh`: see the final report.

## Known limitations

- Suite order independence isn't enforced by a random-order plugin; names are unique per call, so it should hold.
- The first run pulls `postgres:16-alpine` and `flyway/flyway:12.4.0-alpine`.

## Fix round 1 (2026-12-10)

Result: `./scripts/posts-contract-test.sh java` ends with `158 passed in 44.07s`.

- C1: Fixed. `backend/posts-python/.gitignore` added, the two root lines removed (root `.gitignore` is back to unchanged), existing `__pycache__` and `.pytest_cache` files deleted.
- TG1: Fixed. `test_posts.py::test_creating_posts_across_domains_is_404_and_creates_nothing` (4 cases: foreign resource, parent, username, top-level on foreign resource), also checks no post was created in either domain.
- TG2: Fixed. `test_flags.py::test_post_type_of_other_domain_is_404_on_a_same_domain_post`.
- TG3: Fixed. `test_flags.py::test_flag_removal_ignores_the_post_in_the_path`: A gets 403 and the flag survives, B gets 204 through the mismatched path. Logged as J5.
- TG4: Fixed. `test_posts.py::test_data_round_trips_on_all_three_create_endpoints`.
- TG5: Fixed. Average 2.5 / count 2 in `flagSummary` and `/rankings` (`test_rankings.py`).
- TG6 (and C4): Fixed. The two-flag resource is created later than the one-flag resource and must rank first. The ordering and cap test moved to standard `i-loved-it` so the whole top 5 is deterministic.
- TG7: Fixed. `test_paging.py::test_pages_split_a_filtered_list_without_gaps_or_repeats`.
- TG8: Fixed. `test_user_posts_sort_param_overrides_the_default_order`.
- TG9: Fixed. Deleted reply leaves `replyCount`, replies list, user posts and `postCount`; removed flag leaves `flagSummary` and rankings; writes on a deleted post are 404.
- TG10: Fixed. `test_reply_and_user_lists_fill_the_list_only_fields`.
- TG11: Fixed. State asserted after non-owner PATCH, cross-domain PATCH/reply/delete, user delete refusals and the foreign-category create.
- TG12: Fixed. Generic 409 body and `LEAKY` check on the duplicate username and the FK delete (`LEAKY` moved to `conftest.py`).
- TG13: Fixed. Exact `errors` text asserted for resource name/displayName/categoryId, user username/email, post score/bodyText, flag score/userId. Java sends "size must be between 0 and N", "must not be blank", "must not be null", "must be greater than or equal to 0", "must be less than or equal to 5", "must be a well-formed email address".
- TG14: Fixed. Shape fixtures `lookup-domains`, `lookup-categories`, `lookup-post-types` (recorded from Java) plus display-name value checks. Note: `/post-types` has no `displayName`; the fixture pins that.
- S1: Fixed. Ports are published on `127.0.0.1` only.
- S2: Fixed with C1.
- S3: Fixed by dropping the pip upgrade from the runner.
- C2: Fixed. `CONTRACT_BACKEND` must be `java` or `python`; `shapes.record` uses `conftest.backend_name()`.
- C3: Fixed. The readiness wait fails with the logs as soon as the container exits.
- C5: Fixed. `pytestmark = pytest.mark.contract` per module; hook, `sys.path.insert` and duplicate decorators removed.
- C6, TG16: Fixed. Deviation 4 added, "same origin" wording corrected, the preflight test asserts 403 and the body, J3's "Pinned by" updated.
- TG15: Fixed. 403 and entity-404 and missing-header 400 details pinned; non-validation problems must not carry `type`.
- TG17: Fixed. Timestamps parsed with `datetime.fromisoformat`.
- TG18: Fixed where cheap: unknown JSON fields ignored, search doesn't match `name`, writes on a deleted post 404, flag `userId` unchecked (J6), reserved post types commented in `conftest.py`. Deferred: `size=500` content length (needs more than 100 rows).
- Code review improvements: Deferred. `docker build` progress and `security-scan.sh --all` `SOURCES` (Phase 2).
