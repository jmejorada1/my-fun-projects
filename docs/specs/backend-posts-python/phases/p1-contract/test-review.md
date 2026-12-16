# Test Review: Python posts backend, Phase 1 (contract suite)
**Base:** 240d24b9c609dc35d8423d208faf88ea84d325de · **Date:** 2026-12-10 · **Result:** CHANGES REQUIRED

All paths below are relative to `/Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/contract/` unless a full path is given.

| ID | Severity | Category | Location (file:line) | Gap | Bug it would let through | Suggested test |
|----|----------|----------|----------------------|-----|--------------------------|----------------|
| TG1 | High | missing-edge-case | test_posts.py:150-162, 286-300 | Cross-domain writes that create posts aren't tested. Nothing covers `POST /posts` with a `resourceId` from the other domain, a `parentPostId` from the other domain, or a `username` that exists only in the other domain. Nothing covers `POST /resources/{id}/posts` on a resource from the other domain with a same-domain `userId`. Only a foreign `userId` (top-level and reply) and a foreign `postTypeId` are covered. Java checks each of these (`PostService.createPost`: `findByDomainIdAndUsername`, `getActive(parentPostId, domainId)`, `findByIdAndDomainIdAndDeletedAtIsNull(resourceId, …)`). | A Python backend that looks up the resource, parent or username by id/name without the domain filter creates a bigotry post on a standard resource, or under a standard thread. That is an IDOR on writes, and §5 says the cross-domain tests are what will catch it. | Under `X-Domain: imdb/bigotry` with a bigotry user, check four cases, each expecting 404 and a user post count (`/users/{id}/posts`) still 0: (a) `POST /posts` with a standard `resourceId`; (b) `POST /posts` with a standard `parentPostId`; (c) `POST /posts` with a username created only in standard; (d) `POST /resources/{standardResourceId}/posts` with the bigotry `userId`. |
| TG2 | High | missing-edge-case | test_flags.py:106-116 | The cross-domain flag test sends everything under `X-Domain: imdb/standard`, so the post lookup fails first. Nothing sends a bigotry post, a bigotry header and a standard `postTypeId`. Java rejects this with `postTypeRepository.findByIdAndDomainId`. | A Python backend that skips the domain check on `postTypeId` stores a standard post type on a bigotry post. That corrupts flag summaries and rankings across domains. | `POST /posts/{bigotryPost}/flags` with `X-Domain: imdb/bigotry` and the standard `skip-it` id. Expect 404, and `GET /posts/{id}/flags` still `[]`. |
| TG3 | High | missing-edge-case | test_flags.py:76-103 | Every flag-delete test uses the post the flag belongs to. Java's `PostFlagService.removeFlag` ignores the path `postId`. It loads the flag by id and domain, then checks ownership against the flag's real post. | Take user A (author of post PA) and post PB by user B. `DELETE /posts/{PA}/flags/{flagOnPB}` sent by A gets 403 from Java. A Python backend that checks ownership of the path post returns 204 and deletes B's flag, which bypasses authorization. | Send `DELETE /posts/{PA}/flags/{flagOnPB}` with `X-User-Id: A`. Expect 403 and the flag still listed on PB. Also pin, and add to java-api-issues.md, that B succeeds through the mismatched path (Java returns 204). |
| TG4 | High | missing-edge-case | test_posts.py (none); fixtures/post-*.json, page-posts.json (`"data": "null"`) | The `data` object on posts is never sent, so the round trip is untested. `PostCreateRequest`, `TopLevelPostCreateRequest` and `ReplyCreateRequest` all accept `data`, and the diary UI writes and reads it (`frontend/diary-cya-ui-angular/src/app/api/post.service.ts` `createTopLevel(..., data)`, and `PostResponse.data`). The fixtures only ever record `data` as null. | A Python backend that drops `data`, or stores it as a string, passes every test, and the diary (R2) loses every entry's payload. | Create posts through all three endpoints with a nested `data` object (`{"k": "v", "n": [1, 2]}`). Assert the same value comes back on create, from `GET /posts/{id}`, and in `/users/{id}/posts`. |
| TG5 | Medium | weak-assertion | test_resources.py:115-131; test_rankings.py:28-44, 73-84 | `averageScore` is only asserted where a single flag exists (racism 4.0), and the average of one value equals its sum and its max. The rankings tests never assert `averageScore` values. | A backend that returns the sum, the max, or the integer-divided average passes. For example, scores 4 and 1 give 5, 4 or 2 instead of 2.5. | Flag one resource 4 and 1 under the same type (post plus reply). Assert `averageScore == 2.5` and `flagCount == 2` in both `flagSummary` and `/rankings`. |
| TG6 | Medium | weak-assertion | test_rankings.py:31-44 | The tie-break resource is `made[0]`, the one created first (lowest id). "Same average, higher `flagCount` first" therefore gives the same order as `ORDER BY avg DESC, resource_id ASC` or plain insertion order. | A Python ranking with no `flag_count DESC` tie-break passes. | Add the extra 5-score flag to `made[1]` (created later) and assert it ranks above `made[0]`. |
| TG7 | Medium | missing-edge-case | test_paging.py:14-23 | The test uses `size=1` (`page=999`), where `totalPages == totalElements` whether the backend uses floor or ceil, and where `offset = page` equals `offset = page*size`. `totalElements >= 2` is a global count, so an unscoped count passes. No test reads a non-final page that has content. | Three bugs pass: floor instead of ceil for `totalPages` (the diary's `fetchAllPages` stops early and drops entries); `OFFSET page` instead of `page*size`; and a `COUNT` without the domain or search filter. | Create 3 resources with a shared search token. Request `search=token&size=2`: page 0 has 2 items, page 1 has the remaining 1, `totalElements == 3`, `totalPages == 2`, and the ids across both pages are the 3 created with no duplicates. |
| TG8 | Medium | missing-edge-case | test_posts.py:199-205; test_paging.py:26-35 | `sort=id` is only tested on `/resources`. The diary sends `GET /users/{id}/posts?sort=id` (`frontend/diary-cya-ui-angular/src/app/api/post.service.ts:27`), which has to override that endpoint's `createdAt DESC` default (plan §4.1, "Default sorts"). | A Python backend that always applies the default sort on `/users/{id}/posts`, or supports `sort` only on resources, returns diary entries newest first. | Request `/users/{id}/posts?sort=id` for a user with a post and a reply, and assert ascending ids. Optionally add `sort=id,desc` on `/resources/{id}/posts`. |
| TG9 | Medium | missing-edge-case | test_posts.py:176-187, 246-260; test_flags.py:76-83 | Soft deletes are only checked for a deleted top-level post's subtree and for `postCount`. Untested: a deleted reply dropping from its parent's `replyCount` and `/posts/{id}/replies`; deleted posts leaving `/users/{id}/posts`; a removed flag (`DELETE .../flags/{id}`) leaving `flagSummary` and `/rankings`. Java filters all of these (`countActiveRepliesByParentPostIdIn`, `pf.deletedAt IS NULL`). | A backend that forgets `deleted_at IS NULL` in any of those queries shows deleted replies, counts or flags. | Delete a child reply, then assert the parent's `replyCount` is 0, the replies list is `[]`, and the user's posts exclude it. Remove a flag, then assert `flagSummary` and the rankings entry drop it. |
| TG10 | Medium | missing-edge-case | test_posts.py:189-205 | Only `/resources/{id}/posts` is checked for the list-only fields (`flags`, `replyCount`, `resourceDisplayName`). Java's `toResponsePage` also fills them for `/posts/{id}/replies` and `/users/{id}/posts`, and the IMDB "my posts" panel reads `resourceDisplayName`. | A Python backend that enriches only the top-level list returns null or empty values on the other two, and the frontend shows blank titles. | For a flagged reply with its own reply, assert all three fields in `/posts/{id}/replies` and `/users/{id}/posts`. |
| TG11 | Medium | weak-assertion | test_posts.py:225-233, 294-297; test_users.py:71-81; test_resources.py:59-62 | Several refused writes check the status but not what was left behind: non-owner PATCH (403); cross-domain PATCH and cross-domain reply (404); deleting a user who has posts (409); cross-domain user delete (404); resource create with a foreign category (404). | A handler that writes first and checks afterwards (or doesn't roll back) returns the right status but changes data. | After each refused request, assert `bodyText` is unchanged, no reply exists (`replyCount` and the replies list), the user is still returned by `GET`, and no resource exists with that name (search). |
| TG12 | Medium | missing-edge-case | test_users.py:33-36, 71-75 | The §7 rule "409 bodies never contain SQL, table or constraint names" is only checked for a duplicate resource. A duplicate username, and deleting a user with posts (a foreign-key violation; Java's `AppUserService.delete` relies on the FK), check the status only. | A Python handler that maps unique violations to the generic text but lets the FK violation message through (or a different detail) passes. | Run `assert_problem(..., 409)`, the generic-detail equality and the `LEAKY` check on both responses. |
| TG13 | Medium | weak-assertion | test_resources.py:31-56; test_users.py:17-30; test_posts.py:75-95; test_flags.py:55-73 | Only `bodyText: "must not be blank"` is pinned exactly. Every other field error checks only that the key exists. Plan §4.1 says the exact Hibernate Validator messages are part of the captured contract, and the frontends display the `errors` map. | A Python backend that sends Pydantic's messages ("String should have at most 32 characters") instead of Java's ("size must be between 0 and 32") passes. | Assert `errors[field] ==` Java's observed text for `name` (33), `displayName` (513, blank), `categoryId`, `username` (65), `email`, `score` (-1, 6) and flag `userId`. |
| TG14 | Medium | missing-edge-case | test_lookups.py; shapes fixtures list | No shape fixture or value check covers `/domains`, `/domains/{id}`, `/resource-categories` or `/post-types`. Only `id` and `name` are read. `ResourceCategoryResponse` and `DomainResponse` carry `displayName`, which `imdb-ui-angular` reads (`ResourceCategory.displayName`) and the diary uses for contexts. | A Python backend that omits or renames `displayName` on the lookups passes. | Add `lookup-domains`, `lookup-categories` and `lookup-post-types` shape fixtures, or assert the keys and one known `displayName` value. |
| TG15 | Low | weak-assertion | test_errors.py:11-17; test_shapes.py:173-180 | `assert_problem` is never applied to a 403, so its content type is unchecked. The 403 detail, the entity-404 detail and the missing-header 400 detail aren't pinned, though the notes record "Required header 'X-Domain' is not present.". For 405, 415 and 500, extra keys such as `type` aren't rejected. | A Python 403 sent as `application/json`, a different detail text, or an extra `"type": "about:blank"` on a 500 passes. | Run `assert_problem` on the 403, and pin the detail strings Java returns. |
| TG16 | Low | notes-mismatch | test_errors.py:112-117; java-api-issues.md J3; implementation-notes.md "Observed Java behavior" | J3 lists `test_preflight_from_other_origin_gets_no_allow_origin` as pinning the 403 plain-text answer, but that test only asserts that `Access-Control-Allow-Origin` is absent. The notes' row "Preflight from the same origin → 403" should read "other origin". | Starlette rejects a disallowed preflight with 400 "Disallowed CORS origin", which would pass. | Assert the status code and body in that test, and fix the wording in the notes. |
| TG17 | Low | weak-assertion | test_posts.py:222 | `updatedAt > post["updatedAt"]` compares strings. Jackson prints `Instant` with 0, 3, 6 or 9 fractional digits, so `"…05.123Z"` sorts after `"…05.123456Z"`. | Rare false failures or false passes on a timestamp-precision boundary. | Parse both values with `datetime.fromisoformat` before comparing. |
| TG18 | Low | missing-edge-case | assorted | These smaller cases are unpinned: unknown JSON fields are ignored (plan §4.1 row); flag `userId` is not validated by Java (any id is accepted, so a validating Python backend would differ); reply, PATCH or flag on a deleted post returns 404; `size=500` returns at most 100 items in `content` (only `size` is checked); search does not match `name` (the notes observe it, no test pins it); `test_post_type_without_flags_has_empty_resources` and the ranking top-5 tests depend on no other test using those post types (acknowledged in the notes). | Each is a small divergence a Python port could introduce silently. | Add one assertion each where cheap. Add a comment in conftest.py reserving the `it-was-okay`, `lgbtq-phobic` and `no-bigotry` post types for the ranking tests. |

## Edge-case inventory
**Headers and errors** (test_errors.py)
- Missing `X-Domain` → 400 problem: covered (`test_missing_domain_header_is_400`).
- Blank `X-Domain` → 400: an empty value is covered (`test_blank_domain_header_is_400`). The deviation from `"  "` is accepted: HTTP servers (Tomcat, h11) strip leading and trailing whitespace from header values, so `"  "` reaches the app as `""`.
- Unknown domain → 404 naming the domain: covered.
- `/domains` and `/domains/{id}` without the header: covered.
- Problem content type and keys: covered for 400, 404, 405, 409, 415 and 500. 403 is MISSING (TG15).
- 409 and 500 bodies don't leak: the resource 409 and the sort 500 are covered. The user 409s are MISSING (TG12).
- `DELETE /posts/{id}` without `X-User-Id` → 400: covered.
- CORS: allowed origin, allowed preflight and the disallowed simple request are covered. The disallowed preflight checks only the header (TG16).
- §4.4 cases (sort, size, page, origin, trailing slash, 405, `/posts/abc`, `X-User-Id: abc`, malformed JSON, `score` 5.5 / "5"): all covered.

**Lookups** (test_lookups.py)
- Seeded domains: covered. `/domains/999999999` → 404: status only.
- 10 categories per domain: covered. Category ids are domain-scoped (cross-domain GET by id): covered.
- Post types include the flag kinds: covered. Cross-domain post type → 404: covered.
- Response shapes (`displayName`): MISSING (TG14).

**Resources** (test_resources.py)
- Create → 201 with zero counts: covered.
- `name` 32 accepted, 33 rejected: covered (message not pinned, TG13). Blank `displayName`, 512 accepted, 513 rejected, missing `categoryId`: covered by status and key (TG13).
- Foreign category → 404: covered (status only, TG11). Duplicate name → 409 with generic text: covered. Same name in the other domain → 201: covered.
- Search: case-insensitive partial match, `%` and `_` as literals: covered. Not matching `name`: MISSING (TG18).
- Category filter: covered.
- Counts include replies and skip deleted posts: covered. Fractional average: MISSING (TG5). Removed flags excluded: MISSING (TG9).
- Delete → 204, then 404 and gone from the list: covered. Cross-domain GET and DELETE → 404 with the resource surviving: covered. List scoped to the domain: covered.

**Users** (test_users.py)
- Create, 64 and 65 characters, bad email, duplicate, same name in the other domain: covered (messages and 409 body not pinned, TG12 and TG13).
- Find by username, scoped: covered. GET and list scoped: covered.
- Delete without posts → 204: covered. With posts → 409: status only (TG11, TG12). Cross-domain delete → 404: status only (TG11).

**Posts** (test_posts.py)
- No flag → `flag: null`: covered. With a flag: covered. Only one of `postTypeId` and `score`: covered (the detail is pinned only for the type-without-score case).
- `score` 0 and 5 accepted, -1 and 6 rejected: covered. Blank body: covered. Unknown username → 404: covered.
- Foreign post type → 404 with rollback: covered (postCount and user posts both checked).
- Foreign resource, foreign parent, foreign username, top-level post on a foreign resource: MISSING (TG1).
- A reply takes its parent's resource: covered. Top-level and reply endpoints → 201: covered. Foreign `userId` → 404: covered.
- Single post leaves the list-only fields unfilled: covered.
- Top-level list fields: covered. Replies-list and user-posts list fields: MISSING (TG10).
- Direct replies only: covered. Newest first: covered. `sort=id` override: MISSING (TG8).
- PATCH by the author: covered (TG17 on the timestamp compare). Non-owner → 403: status only (TG11). Blank body → 400: covered.
- Subtree delete: covered. Deleted reply leaving its parent's count and list: MISSING (TG9). Non-owner delete → 403 with the post surviving: covered. Deleting twice → 404: covered.
- Timestamps match the regex: covered for 6 fields.
- Cross-domain get, replies, reply, PATCH, DELETE and the resource's list: covered (PATCH and reply effects not checked, TG11).
- `data` round trip: MISSING (TG4).

**Flags** (test_flags.py)
- Add → 200. Same type again → same id and the new score, one flag listed. Different types → separate flags. Score 0 and 5 accepted, -1 and 6 rejected. Missing `userId` → 400. All covered.
- Author removes → 204: covered. Non-owner → 403 with the flag surviving: covered. Removing twice → 404: covered. All-standard cross-domain cases: covered.
- Foreign `postTypeId` on a same-domain post: MISSING (TG2). Flag removed through another post's path: MISSING (TG3).
- Flags on a deleted post → 404: covered.

**Rankings** (test_rankings.py)
- Each post type appears once: covered. Type with no flags gives an empty list: covered (depends on shared data, TG18).
- At most 5: covered. Ordered by average: covered. Tie-break on `flagCount`: weak (TG6). `averageScore` values: MISSING (TG5).
- Deleted posts and resources not ranked: covered. Removed flags not ranked: MISSING (TG9).
- Domain scoping: covered. Post types are per-domain rows with disjoint names, so an unscoped flag query still can't leak into the other domain's entries.
- Reply flags counted: covered.

**Paging** (test_paging.py)
- Defaults 20 and 0: covered. `size` capped at 100: covered (`content` length not checked, TG18).
- `page=999`: covered but weak (TG7). `sort=id` and `sort=id,desc`: covered on `/resources` only (TG8).
- `size=0` and `-1`, `page=-1` and `abc`, unknown sort → 500: covered.
- Multi-page traversal: MISSING (TG7).

**Shapes** (test_shapes.py)
- All 12 fixtures from §4.3: covered. Each scenario is self-contained: the first array element is the test's own data, and the bigotry rankings list starts with `racism`, which the scenario flags.
- `assert_shape` unit tests: missing key, extra key, type change, null vs value, empty array both ways, element path, missing fixture, record-mode write, record refused for python. All covered.

**Migrations** (test_migrations.py)
- CLI history matches the files and every row succeeded: covered. Java first, then CLI validate and migrate with history unchanged: covered.

## Mutation triage
Skipped. PIT and Stryker don't cover Python, and the orchestrator says `.quality/mutation-summary.md` has nothing for this change.

## Checked and clean
- `shapes.py` logic: booleans are tested before numbers; dict vs array vs scalar mismatches produce messages; problems are sorted. The record-mode tests would catch it writing raw values instead of the shape (`test_matching_shape_passes` would fail). The unit tests use `monkeypatch` on `FIXTURES_DIR` and the environment, so they don't touch the real fixtures or depend on `CONTRACT_RECORD`.
- Shape fixtures are deterministic in isolation. `page-resources` is narrowed by search with `size=1`. `page-posts` has a single top-level post. `rankings[0]` is `racism`: `RankingService` lists post types by id, `racism` is seeded first in V14, and the scenario flags it.
- Test independence: names come from `uuid` and each test creates its own data. The only shared-state dependencies are the rankings tests the notes acknowledge (TG18).
- Harness: the password is generated per run; migrations are mounted `:ro`; `CONTRACT_IMAGE` is required; a Flyway failure ends the session with its logs; the readiness wait prints the container logs on timeout. The Java-first test confirms the CLI arguments target the same `posts.flyway_schema_history` that Java writes.
- The runner matches §4.5 (docker check, "no Dockerfile yet" exit, venv stamp, refuse-to-be-sourced guard).
- Notes deviations 1 to 3 are accepted. Whitespace `X-Domain`: servers strip OWS, so `"  "` arrives as `""`. Search matches `displayName`: confirmed in `ResourceRepository.search`. The `page-resources` recording approach is fine.
- java-api-issues.md entries J1, J2 and J4 match their pinning tests. J3 is only partly pinned (TG16).

---

# Test Review (VERIFY, fix round 1): Python posts backend, Phase 1 (contract suite)
**Base:** 240d24b9c609dc35d8423d208faf88ea84d325de · **Date:** 2026-12-10 · **Result:** PASS WITH NOTES

17 of the 18 findings are fixed, and none regressed. TG11 is still open on one of its five sub-cases (Low): the after-check on the foreign-category resource create can't fail. The suite is under `/Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/contract/`; file references below are relative to it.

| ID | Severity | Status | Evidence / what's missing |
|----|----------|--------|---------------------------|
| TG1 | High | Resolved | `test_posts.py::test_creating_posts_across_domains_is_404_and_creates_nothing` covers all four cases (foreign resource, parent, username, top-level on a foreign resource). Each checks the 404, that the bigotry user still has no posts, that the standard user has only its own post, and both resources' `postCount`. A backend that drops the domain filter on any of these lookups fails at least one of those checks. |
| TG2 | High | Resolved | `test_flags.py::test_post_type_of_other_domain_is_404_on_a_same_domain_post` uses a bigotry post and header with the standard `skip-it` id. It expects 404 and the flags list still `[]`. |
| TG3 | High | Resolved | `test_flags.py::test_flag_removal_ignores_the_post_in_the_path`: A's author gets 403 and B's flag survives; B's author then gets 204 through the mismatched path. Recorded as J5. |
| TG4 | High | Resolved | `test_posts.py::test_data_round_trips_on_all_three_create_endpoints` sends a nested `data` object through all three create endpoints. It asserts the value on create, from `GET /posts/{id}` and in `/users/{id}/posts`. |
| TG5 | Medium | Resolved | `test_rankings.py::test_average_score_is_fractional_in_rankings_and_flag_summary` asserts `(2.5, 2)` in `/rankings` and an exact `flagSummary`. |
| TG6 | Medium | Resolved | The two-flag resource (`later`) is created after the one-flag resource (`first`) and must rank first. The test asserts the exact ids, counts and averages of the top 5 on the reserved standard type `i-loved-it`. An id-ascending tie-break now fails. |
| TG7 | Medium | Resolved | `test_paging.py::test_pages_split_a_filtered_list_without_gaps_or_repeats` uses `size=2` over 3 filtered rows. It asserts the lengths `[2, 1]`, `totalElements`/`totalPages` `(3, 2)`, `first`/`last`/`number` on page 1, and the exact id sequence. That catches floor instead of ceil, `OFFSET page`, and repeated rows. One residual gap: a COUNT that applies the search but not the domain filter would still return 3, since the token exists only in bigotry. Low, and not worth reopening. |
| TG8 | Medium | Resolved | `test_posts.py::test_user_posts_sort_param_overrides_the_default_order`. |
| TG9 | Medium | Resolved | `test_posts.py::test_deleted_reply_leaves_counts_and_lists` checks the replies list, `replyCount`, user posts and `postCount`. `test_rankings.py::test_removed_flag_leaves_rankings_and_flag_summary` checks `flagSummary == []` and the rankings. |
| TG10 | Medium | Resolved | `test_posts.py::test_reply_and_user_lists_fill_the_list_only_fields` asserts `replyCount`, `resourceDisplayName` and the flag ids in both `/posts/{id}/replies` and `/users/{id}/posts`. |
| TG11 | Medium | Still open (Low now) | Fixed: non-owner PATCH (body unchanged), cross-domain PATCH and reply (body unchanged, replies `[]`), the user-delete 409 and the cross-domain user delete (user still exists), and foreign-`userId` creates. Not fixed: `test_resources.py::test_category_from_other_domain_is_404` (lines 67-74) checks for the resource with `search: "Title"` at the default page size of 20. Every resource `new_resource` makes has "Title" in its `displayName`, so by then the session has many matches, and without a sort a newly inserted row usually isn't on page 0. The check can pass even if the resource was created. Fix: give that create a unique `displayName` and search for it (expect `content == []` / `totalElements == 0`), or use `/dev/...`-style lookup by unique name. |
| TG12 | Medium | Resolved | `test_users.py::assert_generic_conflict` (content type, generic detail, `LEAKY`) is applied to the duplicate username and to the FK-backed user delete. The latter also checks the user still exists. |
| TG13 | Medium | Resolved | Exact `errors` dicts are now asserted for resource `name` (33), `displayName` (blank and 513) and `categoryId`; user `username` (65) and `email`; post `score` (-1, 6) and `bodyText`; flag `score` and `userId`. |
| TG14 | Medium | Resolved | New fixtures `lookup-domains`, `lookup-categories` and `lookup-post-types`, plus `test_lookups.py::test_lookups_carry_display_names`, which checks the seeded display-name values. |
| TG15 | Low | Resolved | `assert_problem` now runs on a 403 with its detail pinned (`test_forbidden_is_a_problem_naming_user_and_post`). The entity-404 and missing-header 400 details are pinned. Problems without `errors` must not carry `type`. |
| TG16 | Low | Resolved | The preflight test asserts 403 and the body "Invalid CORS request". The notes' row is corrected to "disallowed origin", and J3's "Pinned by" is updated. |
| TG17 | Low | Resolved | Timestamps are compared after `datetime.fromisoformat`. On Python 3.14 it accepts `Z` and 0 to 9 fractional digits. |
| TG18 | Low | Resolved (partly deferred, accepted) | Done: unknown JSON fields are ignored (`test_users.py::test_unknown_json_fields_are_ignored`); search doesn't match `name`; writes on a deleted post return 404 (`test_posts.py::test_writes_on_a_deleted_post_are_404`, covering reply, PATCH and flag); J6 is pinned; reserved post types are documented in `conftest.py`. Deferred: the `size=500` content-length check, which needs more than 100 rows. That's an acceptable deferral for a Low. |

## New gaps introduced by the fixes
None at Medium or above. One Low observation: the rankings half of `test_rankings.py::test_removed_flag_leaves_rankings_and_flag_summary` passes trivially if `i-enjoyed-it` ever has 5 or more resources averaging above 3, because of the top-5 cap. Today only two tests use that type, both reserved, and the same test's `flagSummary == []` check catches the bug anyway. No action needed.

## Checked and clean (this round)
- `shapes.record` now goes through `conftest.backend_name()`. The `recorded` fixture and `test_record_mode_refuses_other_backends` set `CONTRACT_BACKEND` explicitly, so the unit tests don't depend on the caller's environment.
- The ranking tests are isolated by reserving post types, listed in the `conftest.py` comment. No other test flags `it-was-okay`, `i-enjoyed-it`, `i-loved-it`, `sexism` or `no-bigotry`. The other tests use `skip-it` only in requests expected to fail with 404.
- The new Java quirks J5 (flag removal ignores the path post) and J6 (flag `userId` unchecked) match `PostFlagService` and are each pinned by a named test.
- `test_creating_posts_across_domains...`: each of the four cases fails at least one of its after-checks if the domain filter is dropped. For example, a reply under a foreign parent still shows up in `user_post_ids(user)`.
