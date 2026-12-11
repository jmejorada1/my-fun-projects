# Test Review: Python posts backend, Phase 2 (scaffold, lookups, Compose switch)
**Base:** b84b9fba6ed434c1fe2000257af5ac753f98dcf0 · **Date:** 2026-12-10 · **Result:** CHANGES REQUIRED

| ID | Severity | Category | Location (file:line) | Gap | Bug it would let through | Suggested test |
|----|----------|----------|----------------------|-----|--------------------------|----------------|
| TG1 | High | missing-edge-case | backend/posts-python/app/repositories/lookups.py:33, tests/integration/test_lookup_repositories.py:60, tests/unit/test_api_app.py:21 | Nothing proves that `GET /post-types` is scoped to the domain. The integration test only checks that bigotry's list *includes* racism/sexism/lgbtq-phobic, which is still true of an unscoped list. The unit fake `list_post_types` ignores `d`. The contract tests check post types by id across domains but never the list. | If the `PostType.domain_id == domain_id` filter is dropped from `list_post_types`, or the router passes the wrong domain id, `imdb/standard` clients get the bigotry flag types (and the reverse). Every unit, integration and contract test still passes. | Integration: `list_post_types(standard_id)` has no ids in common with `list_post_types(bigotry_id)`, and none of its names is `racism`. Unit: make the fake return rows by `d`, then assert the router passes `domain.id` (for example, a second domain row with `id=2` gives a different list). |
| TG2 | Medium | missing-edge-case | tests/contract/test_shapes.py:176,204,208,212 | The `lookups` marker leaves out four contract tests that call only lookup routes: `test_problem_400_header_shape`, `test_lookup_domains_shape`, `test_lookup_categories_shape` and `test_lookup_post_types_shape`. The "16 passed" run is exactly 8 in `test_lookups.py` plus 8 in `test_errors.py`, so Python's lookup JSON was never compared with the Java-recorded fixtures. | Python's lookup responses or its missing-header problem body could drift from the recorded Java shape (an extra key, a `type` field, a type change) and the Phase 2 contract run wouldn't notice. R2 rests on that run. | Add `@pytest.mark.lookups` to those four tests and re-run `posts-contract-test.sh python -m lookups` and `java -m lookups`. |
| TG3 | Medium | missing-edge-case | tests/unit/test_api_app.py:36,50; tests/contract/test_lookups.py:40 | `GET /resource-categories/{id}` success is tested nowhere except a status-200 check in the contract suite. `GET /domains/{id}` only has `displayName` checked. | The single-item routes could return the wrong schema (for example, no `displayName`, snake_case keys, or an extra `domainId`) and no test would fail. That breaks R2's "same JSON". | Unit: `client.get("/resource-categories/10", headers=BIGOTRY).json() == {"id": 10, "name": "movie", "displayName": "Movie"}`, and `/domains/1` compared as an exact dict. |
| TG4 | Medium | missing-edge-case | backend/posts-python/app/errors.py:86-97 (spec §4.4 row "Missing or blank required header") | Only `X-Domain` has a test, and it goes through the custom `current_domain` dependency. Nothing tests a missing required `Header()` parameter. FastAPI reports that as `{"type":"missing","loc":("header","x-user-id")}`, which is neither a body error nor a `_parsing` error, so it falls through to the validation body. | A missing `X-User-Id` (Phase 4 delete/patch) would get "Validation failed for one or more fields" with `type` and `errors`, not Java's "Required header 'X-User-Id' is not present.". The Phase 1 contract test for this only checks the status. | In `test_validation_messages.py`, add a route with `x_user_id: Annotated[int, Header()]` (required) and call it without the header. Expect 400, detail `Required header 'X-User-Id' is not present.`, and no `type` or `errors` keys. |
| TG5 | Medium | weak-assertion | tests/unit/test_validation_messages.py:78-81 | `test_only_the_first_error_per_field_is_kept` sends `score="abc"`, which produces exactly one pydantic error, so it never exercises first-wins. | If `messages.setdefault(...)` were changed to `messages[field] = ...` (last wins, unlike Java's `(a, b) -> a`), this §7 case would still pass. | Call `validation_messages` directly with two errors on the same loc, for example `greater_than_equal` then `less_than_equal` on `("body","score")`, and assert `{"score": "must be greater than or equal to 0"}`. |
| TG6 | Medium | missing-edge-case | backend/posts-python/app/db.py:33, tests/integration/test_session.py | No test covers a failure at commit time. The comment says `scope="function"` exists so that "a failed commit is still an error response", but the tests only cover a handler that raises and one that returns cleanly. | If the dependency scope goes back to the default, a commit that fails (an ORM `session.add` whose unique violation only shows up at flush or commit, as Phase 3/4 writes will) is reported after a 200 has already been sent: the client sees success and nothing is saved. | Integration: a handler that does `session.add(Domain(name=<existing name>, display_name="x"))` without flushing should return 409 with the generic detail, not 200, and the row count should be unchanged. |
| TG7 | Low | missing-edge-case | backend/posts-python/app/errors.py:156, tests/unit/test_validation_messages.py | The `email` branch of `_message` has no test. The notes (deviation 8) say a Phase 3 custom validator will raise this type, so this is Low for now. Pydantic's own `EmailStr` raises `value_error`, not `email`. | If Phase 3 uses `EmailStr`, or the branch is mistyped, Java's "must be a well-formed email address" becomes "invalid". | When Phase 3 adds the validator, add a test that `email="nope"` gives `must be a well-formed email address`. |
| TG8 | Low | missing-edge-case | tests/unit/test_api_app.py:100-112; tests/contract/test_errors.py:117,135 | The unit preflight test checks only `PATCH` and `x-domain`. The two contract preflight tests that check all six methods, the allowed-origin echo, `X-User-Id` and `Content-Type` aren't in the lookups run. They target `/posts`, but Python's CORS middleware answers preflights before routing, so they would pass now. | Dropping `PUT`, `DELETE` or `OPTIONS` from `CORS_METHODS`, or losing the allow-origin echo on preflight, goes unnoticed until Phase 4. | Extend the unit test to assert all six methods, `access-control-allow-origin == ALLOWED_ORIGIN`, and `x-user-id`/`content-type` in the allowed headers. Assert no ACAO header on the disallowed preflight too. |
| TG9 | Low | missing-edge-case | backend/posts-python/app/paging.py:68-73, tests/unit/test_page_request.py | No test for a sort spec whose last segment isn't a direction. As I understand Spring's `SortHandlerMethodArgumentResolver`, it treats `sort=id,name` as two ascending properties and `sort=id,foo` as an unknown property (500). Python's `partition` reads `name`/`foo` as an ascending direction. Please confirm against Java before Phase 3. | `?sort=id,name` sorts only by id, and `?sort=id,bogus` returns 200 where Java returns 500 (J1). | Record Java's behavior for `sort=id,name` and `sort=id,bogus` in a contract test in `test_paging.py`, then add matching unit cases. |
| TG10 | Low | missing-edge-case | backend/posts-python/app/routers/domains.py:20 (and the other `{id}` routes) | No test for an id above Long range. Java's `@PathVariable Long id` rejects `9223372036854775808` with 400 "Failed to convert 'id'…". Pydantic `int` accepts it, so Python probably returns 404. | 404 where Java returns 400, on every id route. | Unit or contract: `GET /domains/9223372036854775808` → 400 with `Failed to convert 'id' with value: '9223372036854775808'`. |
| TG11 | Low | weak-assertion | tests/unit/test_main.py:16-21 | `test_stoppable_server_leaves_signal_handling_alone` has no assertion, and it passes with uvicorn's default `capture_signals` too. The notes' manual `docker stop` (0.4 s, exit 0) covers the behavior, so this is Low. | Removing the override, so each server installs its own SIGTERM handler, wouldn't fail the test. | Inside `with server.capture_signals():`, assert `signal.getsignal(signal.SIGTERM)` is unchanged from before. |
| TG12 | Low | weak-assertion | tests/unit/test_metrics.py:21-49 | The assertions check that a matching series exists in the process-global registry, not that it grew. `test_api_app.py` runs first and already records `/domains/{id}` 200 and `UNKNOWN` 404 series. | A metrics test can pass on series recorded by earlier tests, so it doesn't prove its own request was recorded. | Read `REGISTRY.get_sample_value("http_server_requests_seconds_count", labels)` before and after the request and assert it went up by 1. |
| TG13 | Low | missing-edge-case | tests/unit/test_config.py | `SPRING_DATASOURCE_USERNAME` is only tested at its default. Compose and the contract harness both use `postgres`, so hard-coding the username would pass everything. | A configured non-default DB user would be ignored. | `url_of({"SPRING_DATASOURCE_USERNAME": "app"}).username == "app"`. |

## Edge-case inventory
**config.load_settings**
- host/port/db parsed → test_config.py:test_jdbc_url_is_parsed_into_host_port_and_database
- no port → 5432 → test_missing_port_defaults_to_5432
- `?ssl=true`, no `jdbc:`, `notaport` → error naming the variable → test_unsupported_jdbc_url_names_the_variable
- empty port `h:/db` → not tested (same `isdigit` branch; fine)
- password default `P@55w0rd` → test_defaults_match_javas_application_yml (`url.password`)
- password `P@55w0rd:/x` kept exactly → test_password_with_special_characters_is_kept_exactly (`url.password ==` plus the rendered check)
- username override → MISSING (TG13)
- CORS split/trim/drop, default → test_cors_origins_*
- profiles `dev,prod` / `production` / empty / unset → test_prod_profile_needs_an_exact_match, test_prod_is_false_when_profiles_are_unset

**errors.py**
- 404/403/409/400 status, problem+json, detail, instance, fixture shape (no `type`) → test_problem_errors.py:test_exception_becomes_a_problem_json
- 500 generic without "secret" → test_unexpected_error_is_a_generic_500_without_exception_text
- 409 body has no SQL → test_conflict_body_does_not_leak_sql
- title phrase → test_title_is_the_http_reason_phrase
- unmatched route / trailing slash → test_unmatched_route_is_404_in_javas_static_resource_wording, test_api_app:test_trailing_slash_is_404_not_a_redirect
- 405 plus Allow → test_wrong_method_is_405_with_allow_header
- missing X-Domain → test_domain_dependency.py; any other missing required header → MISSING (TG4)
- validation: blank, -1, 6, 33 chars, missing, explicit null, fallback `invalid`, 400 plus shape → test_validation_messages.py
- first error per field wins → weak (TG5)
- email → MISSING (TG7)
- malformed JSON, missing body → 400 "Failed to read request" → covered
- non-JSON content type → 415 → covered (status and content type)
- path and header conversion → covered
- 500 after the response has started (re-raise branch) → not tested; streaming only, dismissed

**paging.py**
- defaults, 100/101/0/-1/abc size, -1/abc page, offset → test_page_request.py
- asc/desc/multiple in order/case-insensitive/default sort/blank → covered
- unknown property raises → covered (the 500 mapping is the generic path, covered by the RuntimeError tests)
- `prop,notADirection` → MISSING (TG9)
- page_json shape (2 items), empty, page 0 of 1, page 1 of 3, past the end → covered

**domain.current_domain**
- missing/empty → 400 (HTTP); `"  "` → raises (direct call); `nope` → 404 message; unknown never cached; known cached once → test_domain_dependency.py

**repositories/lookups + routers**
- domains list/get/unknown, find by name → integration test_get_domain_and_unknown_lookups, unit test_domains_are_camel_case
- categories scoped, 10 each, no overlap; cross-domain get → integration and contract
- post types: bigotry includes flags; cross-domain get → integration and contract; list scoping → MISSING (TG1)
- ordered by id → integration test_lists_are_ordered_by_id (domains only; the categories and post types order isn't asserted, low risk)
- single category/domain JSON body → MISSING/weak (TG3); single post type exact → covered
- non-numeric id → 400 naming `id` → covered; id beyond Long → MISSING (TG10)

**main.create_api, CORS**
- allowed origin echoed → covered; allowed preflight → partial (TG8)
- disallowed simple → 403 text/plain, no ACAO → covered; disallowed preflight → 403 text → covered
- 500 keeps CORS headers → covered
- docs paths, `/docs` 404 → covered

**db.get_session**
- commit on success, rollback on raise → unit fakes and integration test_session.py
- failure at commit time → MISSING (TG6)
- search path → covered

**management / metrics / main**
- health, liveness (status only), readiness UP/503 DOWN, info unknown and from files, prometheus content type, other path 404 → test_management.py
- labels for a matched route, UNKNOWN 404, 500 with exception class, buckets, `_created` off, outcome per status class → test_metrics.py (presence-only, TG12)
- ports 8080/8081, one worker, one SIGTERM stops all servers, main wiring → test_main.py; the StoppableServer test can't fail (TG11)

**Contract `lookups` marker**
- test_lookups.py (8) and test_errors.py (8) → marked
- test_shapes.py's lookup-only tests (4) → unmarked (TG2); test_errors.py preflights on `/posts` → unmarked (TG8)

## Mutation triage
Skipped. `.quality/mutation-summary.md` doesn't cover Python (PIT and Stryker only, and spec §3 rules out mutation testing for posts-python), as the caller said. The by-hand reasoning above (TG1, TG5, TG11, TG13) stands in for it.

## Checked and clean
- Problem bodies leave out `type` except on validation errors: asserted through `assert_shape` against problem-404/403/409 and problem-400-validation.
- The 500 and 409 bodies never carry exception or SQL text, in both the unit and API-level tests.
- The J3 disallowed-origin 403 (`text/plain`, exact text, no ACAO header) on simple requests is tested at both the unit and contract level.
- Category scoping (list and get) is proven by integration, the end-to-end route test and the contract run. Post-type get-by-id scoping is proven by integration and the contract run.
- The domain cache: unknown names are never cached and known names are looked up once, tested over HTTP with a fake repository, and the cache is reset between tests.
- Readiness 503 `{"status":"DOWN"}` comes from a session that raises, an outcome check rather than a mock check.
- The page_json flags (`first`, `last`, `totalPages`, `numberOfElements`, `empty`, `offset`, `sort.sorted`) are checked for the empty, single-page, middle-page and past-the-end cases. The two-item page matches the `page-resources` fixture.
- Notes cross-check: the "Tests added" claims match the test files. Deviation 8 (email) is why TG7 is downgraded to Low, and the manual SIGTERM check is why TG11 is Low. No notes-mismatch findings.

Relevant files: /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/app/repositories/lookups.py, /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/app/errors.py, /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/app/db.py, /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/app/paging.py, /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/contract/test_shapes.py, /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/contract/test_errors.py, /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/unit/test_api_app.py, /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/unit/test_validation_messages.py, /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/unit/test_main.py, /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/unit/test_metrics.py, /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/unit/test_config.py, /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/integration/test_lookup_repositories.py, /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/integration/test_session.py

---

# Test Review: Python posts backend, Phase 2 (VERIFY, fix round 1)
**Base:** b84b9fba6ed434c1fe2000257af5ac753f98dcf0 · **Date:** 2026-12-10 · **Result:** PASS WITH NOTES

All 13 findings are fixed or acceptably deferred. Nothing regressed, and the three new gaps below are all Low. The timestamp failure you asked about is a Phase 1 test that only passes by luck, and it hides a real Java quirk worth recording (section at the end).

| ID | Severity | Status | Evidence |
|----|----------|--------|----------|
| TG1 | High | Verified | Integration `test_post_type_lists_do_not_overlap_between_domains` checks that the standard list is non-empty, shares no ids with bigotry, and has no `racism`, so it fails if the repo filter is removed. Unit `test_post_type_list_is_scoped_to_the_header_domain`: the fakes now filter on `d`, and two headers give two different lists, so it fails if the router passes the wrong domain id. |
| TG2 | Medium | Verified | `@pytest.mark.lookups` is on test_shapes.py:176, 205, 210 and 215 (the 400-header shape and the three lookup shapes). 20 selected, and both backends pass. |
| TG3 | Medium | Verified | `test_category_by_id_is_camel_case` and `test_domain_by_id_and_missing_id` now compare exact dicts. |
| TG4 | Medium | Verified | `test_missing_required_header_names_the_header` checks the exact detail and that `errors` and `type` are absent. `_is_missing_header` runs before the conversion check. |
| TG5 | Medium | Verified | `test_only_the_first_error_per_field_is_kept` calls `validation_messages` with two errors on `score`, so it fails if `setdefault` becomes last-wins. |
| TG6 | Medium | Verified | `test_failure_at_commit_is_a_409_and_saves_nothing` does an ORM `session.add(Domain(name="imdb"))` with no flush. The name collides with V7's seed `imdb` under `uq_domain_name`, so the failure happens at commit. The test asserts 409, the generic detail, and that the count is still 1. |
| TG7 | Low | Deferred-accepted | A unit test now pins the `email` error type → "must be a well-formed email address". A real validator raising that type comes in Phase 3, and that phase needs an HTTP-level test of it. |
| TG8 | Low | Verified | The preflight unit test now asserts the allow-origin echo and all six methods. `X-User-Id`/`Content-Type` in the allowed headers is still not asserted, which is acceptable with `allow_headers=["*"]`. |
| TG9 | Low | Verified | Unit tests cover `id,name` → both ascending, `id,name,desc` → both descending, `,desc` → none, and `id,bogus` → raises. The notes say these were checked against running Java. A contract test on a paged route is still for Phase 3, as the notes say. |
| TG10 | Low | Verified | `PathId` (`ge=-2^63`, `le=2^63-1`) is used on all three `{id}` routes, and `test_id_outside_the_long_range_is_400_like_java` asserts the exact detail. Only the upper bound is tested (NG2). |
| TG11 | Low | Deferred-accepted | The manual `docker stop` check (0.4 s, exit 0) covers the behavior. The unit test still has no assertion. |
| TG12 | Low | Deferred-accepted | Still presence-only against the global registry. The new `test_non_standard_method_is_one_unknown_label` has the same weakness. Low. |
| TG13 | Low | Verified | `test_username_is_configurable`. |

### New gaps

| ID | Severity | Category | Location | Gap | Bug it would let through | Suggested test |
|----|----------|----------|----------|-----|--------------------------|----------------|
| NG1 | Low | missing-edge-case | backend/posts-python/app/errors.py:128 | The C3 fix turns any body `*_type`/`*_parsing` error on a non-null input into "Failed to read request". The only Java check (test_body_errors.py:16) is string → Long. By default, Jackson coerces a JSON number into a `String` field, while pydantic raises `string_type`. | `{"bodyText": 123}` probably succeeds on Java but is a 400 on Python. This only bites from Phase 4 (POST /posts). | Add a contract test for `bodyText: 123` (and `username: 1`), recorded from Java, before Phase 4. J4's `score=5.5` (`int_from_float`, which becomes "invalid" on Python) is already pinned by `test_score_is_coerced_by_jackson`. |
| NG2 | Low | missing-edge-case | backend/posts-python/app/errors.py:135-136 | `_is_conversion_error` now matches every path, query or header error that isn't `missing`, not just `_parsing`. Only the `le` bound of `PathId` is tested. The lower bound `-9223372036854775809` isn't. | A later `ge`/`le` constraint on a query or header parameter would be reported as "Failed to convert…" with no further test. A lower-bound slip in `PathId` goes unnoticed. | Unit test: `GET /domains/-9223372036854775809` → 400 with "Failed to convert 'id'…". |
| NG3 | Low | weak-assertion | tests/unit/test_api_app.py:194-199 | `test_every_response_carries_javas_default_security_headers` asserts 4 of the 6 headers in `SECURITY_HEADERS`. `Pragma: no-cache` and `Expires: 0` aren't checked. | Dropping either header from the list goes unnoticed. | Assert `pragma == "no-cache"` and `expires == "0"` as well. |

### `test_posts.py::test_author_can_update_body`: a flaky test that hides a real Java quirk

I worked this out from the code and couldn't run Java, so treat it as reasoning to confirm.

**Why it fails.** `PostService.updatePostText` (backend/posts/src/main/java/com/jp/projects/posts/service/PostService.java:186-193) changes `bodyText` and calls `postMapper.toResponse(post)` inside the transaction. `@LastModifiedDate` (Post.java:81) only fires at flush, which happens at commit, after the response has been mapped. So **Java's PATCH response carries the old `updatedAt`**, read from the DB at microsecond precision. The create response, on the other hand, carries the JVM's `Instant.now()` at nanosecond precision (`.922739103Z`), while Postgres stores that value *rounded* to microseconds.

**Why it only sometimes passes.** The test compares `fromisoformat(patch.updatedAt) > fromisoformat(create.updatedAt)`. Python *truncates* fractional seconds past 6 digits. The test passes only when Postgres rounded up, roughly when the sub-microsecond part is ≥ 500 ns. Your failure (`.922739Z` vs `.922739103Z`, 103 ns, rounded down, so equal) matches this exactly. The 50 ms sleep does nothing, because the PATCH response never contains the new timestamp.

**How to fix it without weakening it** (don't touch the fixtures):
1. Prove the edit bumped `updatedAt` through a read after commit, comparing two values that both came from the DB at the same precision. Before the PATCH, `before = GET /posts/{id}`; after it, `after = GET /posts/{id}`; then assert `parse(after["updatedAt"]) > parse(before["updatedAt"])` and `after["bodyText"] == "edited"`. That is deterministic, with ≥ 50 ms of margin.
2. Record the quirk as **J7** in docs/specs/backend-posts-python/java-api-issues.md: "PATCH /posts/{id} returns the pre-edit `updatedAt`". Pin it in the same test with `response.json()["updatedAt"] == before["updatedAt"]`, so Phase 4 copies it on purpose (or makes a deliberate decision not to).
3. Optionally record a second quirk: create responses carry nanosecond timestamps that don't match what a later GET returns. Python will naturally emit microseconds, and the `TIMESTAMP` regex (`\.\d{1,9}`) already allows both.

This is a Phase 1 contract test, so the fix changes its assertion. CLAUDE.md allows that only in the direction of Java's real behavior, which this is, so the change and the J7 entry should be reviewed together.

## Checked and clean
- The re-run evidence matches the tests: 20 `lookups` contract tests, and unit/integration up to 131.
- C2/C3 come with Java-passing contract tests (`test_body_errors.py`), and the unit cases mirror them: wrong type → read failure with no `errors`; array root; missing or null `NotBlank` → "must not be blank"; missing or null plain required field → "must not be null".
- The metrics method allow-list has a unit test (MKCOL/BREW → `UNKNOWN`, with no raw-method label).
- No regressions: the earlier passing tests for CORS 403, domain cache, paging flags, readiness and rollback are unchanged.

Relevant files: /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/contract/test_posts.py, /Users/johnpmejorada/dev/my-fun-projects/backend/posts/src/main/java/com/jp/projects/posts/service/PostService.java, /Users/johnpmejorada/dev/my-fun-projects/docs/specs/backend-posts-python/java-api-issues.md, /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/app/errors.py, /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/unit/test_api_app.py
