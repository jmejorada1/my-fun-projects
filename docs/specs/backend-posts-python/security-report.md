# Security Review: posts-python Phase 3 (resources, users, rankings)
**Base:** 5e51cbeede3542e60847f7e18ed8c94042f7170f · **Date:** 2026-12-10 · **Result:** PASS WITH NOTES

| ID | Severity | Location (file:line) | Issue | Exploit scenario | Suggested fix |
|----|----------|----------------------|-------|------------------|---------------|
| S1 | Low | backend/posts-python/app/schemas/common.py:31,35 | `EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+$")` is checked with `.match()`. Python's `$` also matches just before a final `\n`, so `"a@b\n"` passes. The `[^@\s]` classes don't stop it because `$` matches before the newline is consumed. This breaks the spec's own rule (§4, "no whitespace"), and Hibernate's `@Email` rejects the value. | `POST /dev/users` with `{"username":"x","email":"victim@example.com\n"}` stores an email with a trailing newline. It also gets past the per-domain `uq_app_user_domain_email` uniqueness, since `"v@e.com"` and `"v@e.com\n"` are different values, so one address can be registered twice. If the value ever reaches a mail header or a log line, it is a newline-injection source. The impact is small today because the endpoint is already unauthenticated, dev-only and known (SECURITY-CONSIDERATIONS item 8). | Use `EMAIL_PATTERN.fullmatch(value)`, or anchor with `\Z` instead of `$`. Add `"a@b\n"` to the malformed cases in `tests/unit/test_email_validator.py`. |
| S2 | Info | backend/posts-python/app/repositories/resources.py:71-90 | `post_counts` and `flag_summaries` don't filter on `domain.id`. That breaks the letter of `.claude/rules/posts-python-query-safety.md` ("Filter every new query on `domain.id`"). | Not exploitable. The `resource_ids` passed in already come from a domain-scoped query, and the composite FKs `fk_post_resource_same_domain` (V12) and `fk_post_flag_post_same_domain` / `fk_post_flag_type_same_domain` (V13) make a post or flag in another domain impossible. Java's `countByResourceIdIn` and `findFlagSummaryByResourceIdIn` are identical, and spec §5 explicitly accepts scoping "through a resource already filtered by domain". Kept as a finding only because the rule is worded absolutely. | Optional defence in depth: add `Post.domain_id == domain_id` (and `PostFlag.domain_id`) to both queries, which also lets them use `idx_post_domain_id`. Otherwise, add a one-line exception to the rule file for batch queries keyed by ids that are already scoped. |

## Scanner results
- `security-scan.stamp`: `base=5e51cbeede3542e60847f7e18ed8c94042f7170f`, which matches BASE_REF.
- Semgrep: `SUMMARY errors=1 warnings=0 info=0`.
  - `backend/posts-python/tests/integration/seeding.py:7` `avoid-sqlalchemy-text` (`text(sql + " RETURNING id")`): **false positive.** This is test-only seeding code that the app never imports. All 7 callers (lines 21-80) pass constant string literals, every value is bound through `:name` parameters (`**params`), and the only concatenation is the fixed suffix `" RETURNING id"`. No request or user data reaches it. A `# nosemgrep` with a reason would quiet it in CI.
- osv-scanner: no `osv.txt`, so no dependency manifest changed. Nothing to triage.

## Pre-existing issues (not introduced by this change)
- `/dev/users` is unauthenticated and exposes usernames and emails per domain. It is SECURITY-CONSIDERATIONS item 8, matches Java, and is not re-reported. Neither `docker-compose.yml` nor `deploy/kubernetes` sets `SPRING_PROFILES_ACTIVE`, so the prod gate is off on both stacks, as it is for Java.
- An unknown `sort` property gives a generic 500 (J1, copied from Java on purpose).
- The unbounded `data` JSONB on resource and user create has no size cap, the same as Java. It is close to item 9 (unbounded bodies).

## Checked and clean
- **Rankings raw SQL** (`app/repositories/rankings.py:7-55`): a constant `text()` with only `:domainId` bound, no string building. Scoping: `pf.domain_id = :domainId`. The joined `post`, `post_type` and `resource` rows are forced into the same domain by the composite FKs in V12 and V13, so no other domain's resource names or post types can appear. It is identical to Java's `findTopRankedResourcesByPostType`. The service iterates `lookups.list_post_types(session, domain.id)`, which is scoped.
- **Domain scoping and IDOR:**
  - `find_active` filters on id, `domain_id` and `deleted_at IS NULL`, so GET and DELETE of `/resources/{id}` from another domain give 404.
  - `search` filters on `domain_id`. A `categoryId` filter for another domain's category just returns nothing.
  - `POST /resources` looks up the category with `lookups.get_category(session, category_id, domain.id)` and gives 404 across domains. The composite FK `fk_resource_category_same_domain` backs this up.
  - `users.get_user`, `find_by_username` and `list_users` all filter on `domain_id`, and delete goes through the scoped `_get_user`.
  - Every handler takes `domain: CurrentDomain`, and none reads `X-Domain` itself.
- **Prod gate:** `main.py:101` includes `users.router` only when `not settings.prod`. `Settings.prod` is an exact token match on the comma-split `SPRING_PROFILES_ACTIVE` (`"production"` is not prod, `"dev,prod"` is), which matches Spring's `@Profile("!prod")`. It is covered by `test_config.py:50-56` and `test_users_api.py:125`. Under prod the route is missing from the router, and from `/v3/api-docs` too.
- **Search escaping** (`resources.py:29-30,57-59`): `\` is escaped first, then `%` and `_`, with `ESCAPE '\'`, and the pattern is bound (never formatted into the SQL). `lower()` on both sides doesn't affect the escape characters. This matches Java `escapeLikePattern`. Contract test `test_resources.py:116-119` covers a literal `%`.
- **Sort:** `SORTABLE` is an allow-list of column objects. Request text never reaches `ORDER BY`, and an `id` tiebreak is appended.
- **Paging:** size is capped at `MAX_SIZE = 100`, and page is clamped to int32 or 0.
- **Mass assignment:** neither `ResourceCreateRequest` nor `AppUserCreateRequest` has `id`, `domainId`, timestamps or `deletedAt`. Those come from `domain.id` and the model defaults, and Pydantic ignores unknown fields.
- **Data exposure:** `ResourceResponse` and `AppUserResponse` are explicit DTOs, and `data` is not echoed back.
  - `IntegrityError` gives a generic 409 with no constraint name or SQL, and logs only the method and path.
  - Unhandled errors give a generic 500. The traceback goes to the server log only.
  - The username echoed in the 404 detail is JSON, matching Java.
- **Input limits:** the `@Size` values match Java (32/512, 64/255/128/128), and `max_length` is checked before the not-blank and email validators. The email regex has no ReDoS risk: the classes don't overlap with `@` and input is capped at 255.
  - Not a finding: a body `categoryId` outside the int64 range gives 404 instead of Java's 400. The notes record this ("Proposed improvements", deferred to N2/NG1). It is a parity gap, not a security one.
- **Security config:** CORS, origin check and security-header middleware are unchanged. The new routers are added under the same middleware stack. `db.py` changed only `timezone=UTC` in the connection options.
- **Compare pass against `implementation-notes.md`:** the claims check out:
  - category-in-domain
  - no `data` in responses
  - `/dev/users` only without `prod`
  - rankings SQL bound by `:domainId`
  - spec §5 "scoped … through a resource already filtered by domain"

  The new files listed by `git ls-files --others` (repositories, routers, schemas, services, integration seeding and tests) all appear in the notes' "Files changed". The notes say `security-scan.sh` was not run, but the caller has since run it, as shown above.

Relevant files:
- /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/app/schemas/common.py
- /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/app/repositories/resources.py
- /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/app/repositories/rankings.py
- /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/app/main.py
- /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/integration/seeding.py
- /Users/johnpmejorada/dev/my-fun-projects/backend/posts-python/tests/unit/test_email_validator.py

---

## Verification, fix round 1 (2026-12-11) — Result: PASS

| ID | Severity | Status | Evidence |
|----|----------|--------|----------|
| S1 | Low | Resolved | The anchors are gone from the pattern and the check is now `EMAIL_PATTERN.fullmatch(value)`, so `"a@b\n"` is rejected. `tests/unit/test_email_validator.py:16` adds `"a@b\n"`, `"a@b\r\n"` and `"\na@b"` as malformed cases. |
| S2 | Info | Resolved | `post_counts` filters on `Post.domain_id == domain_id`, and `flag_summaries` on `PostFlag.domain_id == domain_id`. The only callers, `services/resources.py:57,59`, pass `domain.id`. A new test at `test_resource_repository.py:135-137` shows another domain's id returns `{}` and `[]`. |
| Semgrep | (scanner) | Resolved (false positive, suppressed) | A rule-specific `# nosemgrep` with a one-line reason (test-only, literal SQL, values bound) on `tests/integration/seeding.py:8`. All 7 callers still pass literal SQL with bound parameters. |

- Scanner: `security-scan.stamp` base matches BASE_REF, new tree `d0bcaa9…`; Semgrep `SUMMARY errors=0 warnings=0 info=0`; osv-scanner skipped (no dependency manifest changed).
- Pre-existing issues: unchanged from the first report (item 8, J1, no size cap on the `data` JSONB).
- **Checked and clean (code the fixes touched):**
  - **New `Long` type** (`schemas/common.py:49-56`), used for `ResourceCreateRequest.category_id` and the `categoryId` query parameter:
    - In the body, an out-of-range value raises `long_parsing`, which `_is_unreadable_body` maps to a 400 "Failed to read request".
    - In the query string, it maps to the 400 "Failed to convert" path.
  - **`_empty_as_none`** (`routers/resources.py:16-21`): an empty `categoryId=` becomes "no filter", which still gives a domain-scoped query.
  - **`updated_at`** now defaults to the `created_at` value, with no security impact.
  - **`.unique()`** was dropped. It has no effect on scoping.
- **Fix-round notes:** they match the code, except the "Quality gate" section's line that `security-scan.sh` was not run. The coordinator's re-run supersedes it.
