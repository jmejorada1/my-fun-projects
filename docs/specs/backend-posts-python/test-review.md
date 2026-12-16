# Test Review: Python posts backend, Phase 3 (resources, users, rankings)
**Base:** 5e51cbeede3542e60847f7e18ed8c94042f7170f · **Date:** 2026-12-11 · **Result:** CHANGES REQUIRED

| ID | Severity | Category | Location (file:line) | Gap | Bug it would let through | Suggested test |
|----|----------|----------|----------------------|-----|--------------------------|----------------|
| TG1 | Medium | missing-edge-case | backend/posts-python/app/services/resources.py:58-64 (`_enrich`); tests/unit/test_resources_api.py:159, tests/integration/test_resource_repository.py:135 | No test puts flag summaries on more than one resource in a page. The unit list test fakes `flag_summaries` as `[]`. The unit get test uses one resource. The integration page test only counts SQL statements and never checks values. | Summaries can land on the wrong resource, or every summary can be attached to every row on a `GET /resources` page (for example, grouping keyed on the wrong id, or ignoring `row.resource_id`). All current tests would still pass. The bug is user-visible and leaks data across resources. | Unit: fake `search` with resources 1, 2 and 3, and `flag_summaries` returning rows for 1 (racism) and 3 (sexism, racism). Assert each item's `flagSummary` exactly: 1 → [racism], 2 → [], 3 → [racism, sexism] in post-type order. Or, in the integration test: seed flags on two of three resources, call `service.list_page`, and assert each resource's `post_count` and `flag_summary`. |
| TG2 | Medium | weak-assertion | tests/integration/test_user_repository.py:27-31; app/models.py:40-41,53-54,70-71; app/db.py:18 | `test_save_assigns_id_and_timestamps` now asserts only `is not None` on NOT NULL columns, so it can't fail. Both unit `save` fakes overwrite `created_at`/`updated_at` with a fixed UTC `NOW`. The e2e route test never looks at timestamps. The contract test that pins `Z` timestamps for resources and users (`test_posts.py::test_timestamps_are_iso_utc_with_z`) is unmarked because it needs a post. No Python-run test checks the timestamps Python actually writes and returns. The new `timezone=UTC` connection option is also untested. | `_now()` regressing to a naive `datetime.now()`. `POST /resources` and `POST /dev/users` would then return local time without `Z`, and a naive value would be stored as if it were UTC. Dropping `-c timezone=UTC` would put non-`Z` offsets on GET responses on a non-UTC server. Neither would fail a test. | In `test_save_assigns_id_and_timestamps`: take `before`/`after` around `save`, then assert `before <= created_at <= updated_at <= after` and `created_at.utcoffset() == timedelta(0)` (this also bounds the documented microsecond skew). In `test_routes_serve_resources_end_to_end`: assert that `createdAt`/`updatedAt` from both the POST and a GET before the delete end in `Z`, parse to within a few seconds of now, and are equal across the two responses at microsecond precision. Add an assertion that `SHOW timezone` on a `session_factory` session returns `UTC`. |
| TG3 | Low | missing-edge-case | app/repositories/resources.py:11-18 (`SORTABLE`); tests/integration/test_resource_repository.py:69 | Only the `displayName` and `id` mappings ever run against SQL. The §7 case "`sort=name,desc` → descending names" only reaches `PageRequest` in the unit test (test_resources_api.py:171). `name`, `categoryId`, `createdAt` and `updatedAt` never touch the database. | A mis-mapped allow-list entry (such as `"name": Resource.display_name`, or `createdAt` mapped to `updated_at`) would sort silently by the wrong column, which breaks R2 parity. | In the integration test: seed resources whose `name` order differs from both `display_name` and id order. Assert `sort=name,desc` and `sort=categoryId` (using two categories) give the expected id lists. |
| TG4 | Low | missing-edge-case | app/routers/resources.py:16 (`CategoryIdQuery` ge/le) | The long-range bounds on the `categoryId` query parameter are untested. NG2 covers only `PathId` on `/domains`. | If the bounds are dropped, `?categoryId=9223372036854775808` reaches Postgres as an out-of-range bigint and returns a 500 instead of Java's 400 "Failed to convert 'categoryId' with value: '…'". | Unit: `GET /resources?categoryId=9223372036854775808` and `-9223372036854775809` → 400 with that detail, `search` not called. |
| TG5 | Low | notes-mismatch | tests/integration/test_user_repository.py:51; implementation-notes.md:20 | `test_duplicate_username_or_email_violates_the_constraint` only tests the username. A duplicate email in the same domain (`uq_app_user_domain_email`, a §7 Test Plan case) has no test anywhere, contract suite included. The notes still claim "user constraints". | A remapping of the email column, or a migration change dropping the per-domain email constraint, would go unnoticed. Python would then accept duplicate emails where Java returns 409. | Add an `email=user.email` case (different username) expecting `IntegrityError`. Add a sibling test showing the same email is accepted in another domain. Or rename the test. |
| TG6 | Low | missing-edge-case | app/services/users.py:37; tests/integration/test_user_repository.py:72 | "Delete with a seeded post → 409 generic **and the user still exists**" (§7) is proven only at the repository level, where the test fixture's rollback hides what the app's session does. No Python HTTP test covers it, because the contract test is unmarked. | A change to the delete path that commits or swallows the error, and so returns 204 or leaves a half-applied state, would pass. | In the e2e integration test: create a user over HTTP, seed and commit a post for that user via SQL, then `DELETE /dev/users/{id}` → 409 with the generic detail, and `GET /dev/users/{id}` → 200. |
| TG7 | Low | missing-edge-case | app/repositories/resources.py:46; tests/integration/test_resource_repository.py:86 | Spec §4.1 says "Posts aren't touched" on resource soft delete. No test seeds a post before deleting. | A future cascade (for example, a Phase 4 relationship with `cascade`) soft-deleting or deleting posts along with the resource would pass. | Seed a post, call `soft_delete`, and assert the post's `deleted_at` is still NULL and `post_counts` is unchanged. |
| TG8 | Low | missing-edge-case | tests/unit/test_users_api.py:85 | Accepted boundaries are missing for `email` (255 chars) and `lastName` (128). Only the one-over cases are tested. | Tightening `email(255)` to 254, or `lastName` to 127, would survive. | Add `email="a"*249+"@b.com"` (255 chars) and `lastName="l"*128` to `test_boundary_values_are_accepted`. |
| TG9 | Low | notes-mismatch | docs/specs/backend-posts-python/implementation-notes.md:23 | The notes say 42 tests are marked `resources`. The files have 44: errors 6, migrations 2, paging 8, rankings 2, resources 15, shapes 1, users 10. 44 + 20 lookups = 64, which matches the reported runs (Java 64 passed; Python 63 passed + 1 skipped). | None (documentation only). | Correct the count to 44. |

## Edge-case inventory

**`POST /resources`**
- 201 with exact camelCase JSON, `postCount` 0, `flagSummary` [], no `data`, and `data` persisted → unit `test_create_returns_201_with_zero_counts_camel_case_and_no_data`; contract `test_create_returns_201_with_zero_counts` (resources)
- Name 32 accepted / 33 rejected → unit `test_name_of_32_characters_is_accepted` and `test_create_validation_messages_match_java`; contract `test_name_length_limit_is_32`
- Blank displayName; 512 accepted / 513 rejected → unit parametrize (513, blank); contract `test_blank_display_name_is_400` and `test_display_name_length_limit_is_512`
- `categoryId` missing or null → unit `test_create_without_a_category_id_says_must_not_be_null` and the parametrized case; contract `test_missing_category_is_400`
- Foreign category → 404, nothing saved → unit `test_create_with_a_foreign_category_is_404_and_saves_nothing`; contract `test_category_from_other_domain_is_404` (checks there is no row)
- Mass assignment (`id`, `domainId`, `deletedAt` in the body) → unit `test_create_ignores_ids_and_timestamps_in_the_body`
- Duplicate in the same domain → 409 generic → contract `test_duplicate_name_in_same_domain_is_409` and `test_conflict_body_is_generic`; integration `test_routes_serve_resources_end_to_end`
- Same name in the other domain → contract `test_same_resource_name_is_allowed_in_the_other_domain`
- Timestamps as actually stamped → MISSING (TG2)

**`GET /resources`**
- Case-insensitive search on display_name → integration `test_search_is_a_case_insensitive_substring_on_display_name`; contract (upper-case term)
- Search doesn't match `name` → integration and contract
- `%`, `_`, backslash and combined literals → integration `test_search_wildcards_and_backslash_are_literal`; contract percent and underscore tests
- Category filter, soft-deleted excluded, domain scoping → integration `test_category_filter_and_deleted_and_domain_scoping`; contract `test_list_is_scoped_to_the_domain` and `test_category_filter_returns_only_that_category`
- Default order by id; sort applied → integration `test_default_order_is_by_id_and_sort_is_applied` (displayName and id only; TG3)
- Offset/limit → integration `test_paging_applies_offset_and_limit`; contract paging suite (8 tests, marked)
- Unknown sort → 500 generic → unit and contract
- Non-numeric `categoryId` → 400 → unit `test_non_numeric_category_filter_is_400`
- Out-of-range `categoryId` → MISSING (TG4)
- Empty page skips enrichment → unit `test_empty_page_skips_the_count_and_summary_queries`
- Post counts mapped per id with a default of 0 → unit `test_list_returns_a_page_with_counts_fetched_once_for_all_ids`
- Flag summaries mapped per id across several resources → MISSING (TG1)
- One count query and one summary query per page → integration `test_a_page_issues_one_count_query_and_one_summary_query`
- Missing `X-Domain` → unit `test_resources_need_the_domain_header`

**`GET /resources/{id}`, `DELETE /resources/{id}`**
- Enrichment → unit `test_get_adds_the_post_count_and_flag_summary`
- 404 with Java's message → unit `test_get_of_a_missing_resource_is_404_with_javas_message`
- Cross-domain get and delete → 404, resource untouched → contract `test_resource_of_other_domain_is_404_for_get_and_delete`; integration `test_find_active_respects_domain_and_soft_delete`
- Delete → 204, then get → 404, gone from the list → unit `test_delete_soft_deletes_and_returns_204`; integration e2e; contract `test_delete_hides_the_resource`
- Deleting twice → 404 → integration (`find_active` returns None after soft delete) and unit `test_delete_of_a_missing_resource_is_404`
- Posts untouched → MISSING (TG7)

**Repository counts and summaries (SQL-seeded)**
- Replies counted; deleted posts and other resources excluded; no posts gives an absent key → `test_post_counts_include_replies_and_skip_deleted_posts_and_other_resources`
- Average 2.5 over 2 flags; deleted flag, flag on a deleted post and another resource all excluded → `test_flag_summary_averages_counts_and_skip_deleted`
- Ordered by post-type id → `test_flag_summary_orders_types_by_id`

**`/dev/users`**
- Create 201 with exact JSON and no `data` → unit `test_create_returns_201_without_the_data_field`; contract `test_create_returns_201` and `test_user_shape`
- Username 64 accepted / 65 rejected; firstName 128 accepted / 129 rejected; lastName 129 rejected; email 256 rejected → unit (lastName 128 and email 255 accepted are MISSING, TG8)
- `not-an-email` → well-formed message (TG7 from Phase 2) → unit `test_bad_email_says_it_must_be_well_formed`; contract `test_invalid_email_is_400`
- `a@b` accepted; blank, null or missing email → `must not be blank` only → `test_email_validator.py`, unit `test_boundary_values_are_accepted`
- Duplicate username → 409 → contract `test_duplicate_username_is_409`; integration
- Duplicate email → MISSING (TG5)
- Same username in another domain → contract and integration
- Get, by-username and list scoped and ordered by id → integration `test_list_is_ordered_by_id_and_scoped_to_the_domain` and `test_get_and_find_by_username_are_domain_scoped`; contract (marked); unit 404 messages
- Delete → 204; another domain's user → 404 → contract (marked); unit `test_delete_returns_204_or_404`
- Delete with posts → IntegrityError → integration repo test; HTTP 409 plus user still present is MISSING for Python (TG6)
- `prod` profile → 404; other profiles keep the routes → unit `test_the_routes_do_not_exist_under_the_prod_profile` and `test_other_profiles_keep_the_routes`; `test_config.py` exact-token parsing
- Unknown JSON fields ignored → contract `test_unknown_json_fields_are_ignored` (marked)

**`/rankings`**
- Every post type once, in id order; an unflagged type has `[]` → integration `test_every_post_type_appears_once_in_id_order_and_empty_ones_have_no_resources`; contract (marked)
- Top 5; ties broken by flag count, with the later-created resource winning → `test_top_five_by_average_then_flag_count`
- Fractional average → `test_average_is_fractional`
- Deleted post, flag and resource not ranked → `test_deleted_posts_flags_and_resources_are_not_ranked`
- Another domain's flags excluded → `test_other_domains_flags_do_not_appear`
- JSON shape → unit `test_every_post_type_is_listed_with_its_ranked_resources` (exact dict that matches `fixtures/rankings.json` keys)

**Phase 2 follow-ups**
- N1: `,desc`, `desc`, blank and empty sort fall back to the default → `test_default_sort_applies_when_the_sort_parameter_yields_no_orders`
- NG2 → `test_id_below_the_long_range_is_400_like_java`
- NG3: `Pragma` and `Expires` asserted in the security headers test

## Mutation triage

`.quality/mutation-summary.md` has Base `5e51cbee…` (it matches), but it covers only PIT (Java) and Stryker (Angular), and both report "No changed source files". There is no Python mutation tooling, so no Python code was mutated and there are no survivors to triage. The edge cases above were derived by hand, with mental mutations noted per finding (TG1, TG3, TG4 and TG8 describe mutants that would survive).

## Checked and clean

- **`resources` marker selection**: I checked every marked test's body and helpers. None calls `/posts` or a flag route. Every unmarked test either creates a post or flag, or hits a `/posts` path. The preflight tests and the `/posts/abc` 400 stay unmarked for a reason the notes give (the path is a Phase 4 route). The shape tests for page-resources, resource-single, rankings and problem-409 need the `scenario` fixture, which creates posts, so they correctly stay unmarked. Their key sets are covered by the exact-JSON unit tests and the Phase 2 `test_page_json_matches_the_recorded_shape`. The count is 44, not 42 (TG9).
- **J7 fix** (`test_posts.py::test_author_can_update_body`): `before` and `after` are both read with GET from the database. `after.updatedAt > before.updatedAt` is robust, given the 50 ms sleep between the first GET and the PATCH. The PATCH response is pinned to equal the pre-edit value, as spec §4.4 requires. `java-api-issues.md` J7 names the test under "Pinned by". The notes report 6 green runs against Java. This is a deliberate contract change toward Java's behavior, as the spec instructs.
- **SQL-seeded integration tests**: each runs in an isolated, freshly inserted domain inside a rolled-back session, so they don't interfere with each other. Each exclusion (deleted post, deleted flag, deleted resource, another resource, another domain) has its own seeded row, and dropping that filter would make the test fail. The rankings tie-break test uses a later-created resource, so id order can't fake a pass.
- **Weakened `created_at`/`updated_at` assertion**: the notes' reason (two separate `_now()` calls can differ by microseconds) justifies dropping strict equality, but not dropping every check. See TG2 for a bounded replacement.
- Domain scoping for every new query (resources, users, rankings through `:domainId`, counts and summaries through domain-filtered ids) has a failing test at the repository or contract level.
- Error paths: 404 messages match Java (`Resource <id> not found`, `ResourceCategory <id> not found`, `AppUser <id> not found`, `AppUser with username '<name>' not found`), and 409s are generic (`LEAKY` regex in the contract suite).

Files reviewed: /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/unit/test_resources_api.py, test_users_api.py, test_rankings_api.py, test_email_validator.py, test_page_request.py, test_api_app.py; /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/integration/seeding.py, test_resource_repository.py, test_user_repository.py, test_rankings_repository.py; /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/contract/*.py; /Users/johnpmejorada/dev/my-fun-projects/docs/specs/backend-posts-python/implementation-notes.md.

---

## Verification, fix round 1 (2026-12-11) — Result: PASS WITH NOTES

| ID | Severity | Status | Verdict |
|----|----------|--------|---------|
| TG1 | Medium | Resolved | `test_resources_api.py::test_flag_summaries_land_on_their_own_resource` uses 3 resources with summaries on #1 and #3 only. It checks each resource's `postCount` and `flagSummary` type list, plus one exact entry. |
| TG2 | Medium | Resolved | `test_save_assigns_id_and_one_utc_timestamp_for_both_columns` checks that `created_at == updated_at`, falls within a before/after window and has a zero UTC offset. `test_connections_use_the_utc_time_zone` runs `SHOW timezone`. Both e2e tests check for a `Z` suffix and a time near now, and the resource e2e test also compares the POST and GET timestamps. |
| TG3 | Low | Resolved (see N1) | All six sort keys run against SQL. `name` and `updatedAt` are fully pinned, and two keys are only partly pinned (N1). |
| TG4 | Low | Resolved | Both bounds, the exact detail and `search` not being called are checked. New tests also cover an empty `categoryId` and an out-of-range body `categoryId`. |
| TG5 | Low | Resolved | A duplicate email is rejected in the same domain and accepted in another domain. The test that claimed to cover email is renamed to cover username only. |
| TG6 | Low | Resolved | The user is created over HTTP and the post committed via SQL. DELETE returns 409 with the generic detail, and a GET afterwards returns 200. |
| TG7 | Low | Resolved | `test_soft_delete_leaves_the_resources_posts_alone`. |
| TG8 | Low | Resolved | A 255-character email and a 128-character `lastName` are accepted. |
| TG9 | Low | Resolved | The notes' count now reads 44. |

### New issues (all Low)

| ID | Severity | Category | Location | Gap | Suggested fix |
|----|----------|----------|----------|-----|---------------|
| N1 | Low | weak-assertion | tests/integration/test_resource_repository.py:88, :99 | `categoryId,desc` expects the same order as `name,desc`. `createdAt,desc` expects the same order as id-desc and displayName-desc. So mapping either key to one of those other columns would still pass. | Choose data where each key's order differs from the others. |
| N2 | Low | missing-edge-case | app/schemas/common.py:56 (`Long`); tests/unit/test_resources_api.py:243 | The body `categoryId` tests use only ±10**20, so changing the bound by one would go unnoticed. | Add `2**63-1` (404) and `2**63` (400), plus the matching negative pair. |
| N3 | Low | weak-assertion | tests/integration/test_resource_repository.py:132,138 | `type_id` is never used, and `assert type_id` can't fail. | Delete both. |
| N4 | Low | notes-mismatch | implementation-notes.md:68-75 | The Quality gate section still shows round-0 numbers, and the contract runs weren't redone after behavior changes. | Re-run the python and java `lookups or resources` contract runs, then update the section. |

The C1 regression cases in `tests/unit/test_email_validator.py:16` were also checked.

## Verification, fix round 2 (2026-12-11) — Result: PASS

| ID | Severity | Status | Verdict |
|----|----------|--------|---------|
| N1 | Low | Resolved | `test_resource_repository.py::test_every_sort_property_orders_by_its_own_column` (lines 80–108) gives each of the six sort keys its own ascending order: id `abcd`, displayName `bdca`, name `cbad`, categoryId `bcad`, createdAt `cadb`, updatedAt `bdac`. Pointing any key at the wrong column would fail the test. The comment on line 83 overstates slightly: createdAt descending gives the same order as updatedAt ascending. That only matters if a mapping swap and a direction flip happen together, so it needs no change. |
| N2 | Low | Resolved | The body `categoryId` cases test the exact limits. `2**63` and `-(2**63)-1` return 400 "Failed to read request" with no `errors`. `2**63-1` and `-(2**63)` pass validation and return 404 `ResourceCategory <id> not found`. |
| N3 | Low | Resolved | The unused post type and the `assert type_id` that couldn't fail are gone. The domain-scoping checks are unchanged. |
| N4 | Low | Resolved | The "Quality gate" section of `implementation-notes.md` shows the round-2 results and says which runs come from earlier rounds. That fits the coordinator's numbers: gate PASS, full Java suite 161 passed. |
