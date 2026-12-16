# Implementation notes: Phase 3 (resources, users, rankings)

## Files changed

`backend/posts-python/app/`:
- `models.py`: `Resource`, `AppUser`, read-only `Post` and `PostFlag`; `int` maps to `BigInteger` (the default `Integer` cast bound ids to int4).
- `db.py`: the connection sets `timezone=UTC`, so timestamps serialize with `Z`.
- `repositories/{resources,users,rankings}.py`: queries; the rankings SQL is Java's, read by column position.
- `services/{resources,users,rankings}.py`: rules (category in domain, 404 messages, soft delete, batch enrichment).
- `schemas/{resources,users,rankings}.py`, `schemas/common.py` (`not_blank(max)`, `email(max)`, `Email`).
- `routers/{resources,users,rankings}.py`; `main.py` registers them (`/dev/users` only when the profile list has no `prod`).
- `paging.py`: N1.

Tests (`backend/posts-python/tests/`): `unit/test_resources_api.py`, `test_users_api.py`, `test_rankings_api.py`, `test_email_validator.py`; additions to `test_page_request.py`, `test_api_app.py`; `integration/{seeding,test_resource_repository,test_user_repository,test_rankings_repository}.py`; `support.py` (`fake_domain`).
Contract suite: `pytest.ini` (`resources` marker), markers in six files, the J7 fix in `test_posts.py`.
Docs: `java-api-issues.md` (J7), `backend/posts-python/CLAUDE.md` (services layer line), `spec.md` (T13-T18 ticked).

## Tests added (per requirement)

- R1: repository integration tests (search escaping, scoping, counts, summary, ordering, one count and one summary query per page, rankings top 5/ties/deleted/other domain, user constraints), one end-to-end resource route test against Postgres.
- R2: route unit tests (shapes, camelCase, no `data`, validation messages, 404 messages, prod profile 404, paging args), email validator, N1, TG7 (`test_bad_email_says_it_must_be_well_formed`), NG2, NG3, and the contract runs below.

## Contract tests marked `resources` (44, plus the 20 `lookups` ones)

- `test_errors.py`: conflict_body_is_generic, server_error_body_is_generic, malformed_json_is_400, missing_body_is_400, non_json_content_type_is_415, same_resource_name_is_allowed_in_the_other_domain
- `test_migrations.py`: cli_history_matches_files, java_first_then_cli_validates (skips on Python)
- `test_paging.py`: all 8
- `test_rankings.py`: every_post_type_appears_once, post_type_without_flags_has_empty_resources
- `test_resources.py`: all except counts_include_replies_and_skip_deleted_posts (15)
- `test_shapes.py`: user_shape
- `test_users.py`: all except delete_user_with_posts_is_409 (10)

## Left unmarked for Phase 4

- All of `test_posts.py`, `test_flags.py`, `test_body_errors.py`.
- `test_errors.py`: not_found_is_a_problem..., forbidden_is_a_problem..., validation_error_has_detail..., delete_post_without_user_header, non_numeric_path_id (`/posts/abc`), non_numeric_user_header, score_is_coerced_by_jackson, and the two preflight tests (they only exercise `/posts` through the CORS layer; unmarked because the path is a Phase 4 route).
- `test_rankings.py`: the six tests that create posts or flags.
- `test_resources.py::test_counts_include_replies_and_skip_deleted_posts`, `test_users.py::test_delete_user_with_posts_is_409`.
- `test_shapes.py`: page_of_resources, page_of_posts, post_create, post_single, resource_single, rankings, problem_404, problem_400_validation, problem_403, problem_409 (they need a post or flag to fill the fixture arrays).
- The backend-independent shape-helper tests in `test_shapes.py` (no client) stay unmarked, as in Phase 2.

## Deviations from spec

- No deviation from the spec's requirements. Additions the spec didn't ask for: `models.py` maps every `int` to `BigInteger` and `db.py` sets `timezone=UTC` (both needed for correctness; the first also fixes the same latent int4 cast in Phase 2's lookup queries).
- The resource list always appends `id` as the last sort key, so a page is stable under `sort=name`. Java has no tie-break.
- `post_counts` and `flag_summaries` also filter on `domain_id` (defence in depth, security finding S2; Java's queries don't).

## Proposed improvements (not implemented)

- `@Size` counts UTF-16 units, Pydantic counts code points: they differ for characters outside the BMP.
- The `Email` validator approximates Hibernate's `@Email` (one `@`, non-empty parts, no whitespace); it accepts consecutive dots and a local part over 64 characters, and doesn't parse quoted local parts.
- Pydantic writes timestamps with 6 fractional digits, Jackson in groups of 3. Both parse the same.

## Fix round 1 (2026-12-11)

- TG1 Fixed: unit test with three resources and per-resource summaries and counts.
- TG2 Fixed: `created_at == updated_at`, bounded and UTC (repository test); e2e tests assert `Z` timestamps close to now and equal across POST and GET; `SHOW timezone` is `UTC`.
- Semgrep Fixed: `# nosemgrep` with a reason on the one `text()` in `tests/integration/seeding.py` (test-only, literal SQL, bound values).
- C1/S1 Fixed: `fullmatch`; `a@b\n`, `a@b\r\n`, `\na@b` are rejected (regression test).
- C2 Fixed: on insert `updated_at` takes the `created_at` value (`models._created_at`); `onupdate` still stamps a new time.
- C3 Fixed: checked first. `lookups.get_category(session, 10**20, 1)` raised `DataError`, so an out-of-range `categoryId` was a 500, not the 404 the earlier notes claimed. `Long` in `schemas/common.py` now gives 400 "Failed to read request" (unit test).
- C4 Fixed: `categoryId=` (empty) means no filter; out-of-range query values are tested (TG4).
- C5 Fixed: the earlier collision claim was wrong. Each `nextval` on an `INCREMENT BY 50` sequence reserves its own block of 50; Hibernate uses the 50 ids below the value it fetched and Python uses only the value itself, so they don't overlap (plan §4.3). The one exception is Hibernate's first allocation on a never-used sequence, which needs both backends running at once.
- TG3 Fixed (all six sort properties run against SQL), TG5 (duplicate email, and allowed in another domain), TG6 (HTTP delete of a user with a committed post: 409, user still there), TG7 (soft delete leaves posts alone), TG8 (email 255 and lastName 128 accepted), TG9 (count corrected to 44).
- S2 Fixed (domain filters added). Dropped the unneeded `.unique()`.
- Round 2: N1 (one sort test with four rows where every property's order differs), N2 (body `categoryId` at 2**63-1 and -2**63 gives 404; 2**63 and -2**63-1 give 400), N3 (unused `type_id` removed), N4 (this section), blank line in `routers/resources.py`.
- Skipped: the `NotBlank`/`Email` aliases used only by tests (still used by two test files; harmless).

## Quality gate

Current, after fix round 2:
- `./scripts/quality/quality-gate.sh --base 5e51cbeede3542e60847f7e18ed8c94042f7170f --threshold 85`: `231 passed, 161 deselected`; `PASS  posts-python: Coverage: 100%`.
- `./scripts/posts-contract-test.sh python -m "lookups or resources"`: `63 passed, 1 skipped, 97 deselected in 9.62s`.
- `./scripts/posts-contract-test.sh java -m "lookups or resources"`: `64 passed, 97 deselected in 50.63s`.
- Round 1: `security-scan.sh --base 5e51cbe...`: `Security scan: PASS` (Semgrep errors=0). Not re-run in round 2 (only tests and a blank line changed).
- Earlier, before round 1, and not re-run since: the full Java contract suite (`161 passed in 47.52s`) and 6 runs of the J7 test against Java (`1 passed` each). Round 1 changed no Java-facing contract test.

## Known limitations

- Phase 4 routes (`/posts`, flags) don't exist: `postCount`, `flagSummary` and rankings are proven only with SQL-seeded data until the full contract run in Phase 4.
- `/dev/users` is unauthenticated, as in Java.
