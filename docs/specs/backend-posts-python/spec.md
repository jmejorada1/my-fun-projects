# Python posts backend, Phase 3: resources, users and rankings

**Source:** [backend-posts-python.txt](backend-posts-python.txt), Phase 3 of the [plan](implementation-plan.md#phase-3-resources-users-and-rankings)  ·  **Date:** 2026-12-10  ·  **Status:** Approved (2026-12-10, the user's go-ahead for Phases 2–4)

The shared design is in the plan. This spec covers only what this phase
builds. Phase 2's app is the base: its config, session, `X-Domain`,
error, paging, CORS and metrics code is reused, not rewritten. The
archived [Phase 2 spec](phases/p2-scaffold/spec.md) and
[reviews](phases/p2-scaffold/) explain those pieces. **Where this spec
and a contract test disagree, the test wins.**

## 1. Summary

Adds `/resources`, `/dev/users` and `/rankings` to the Python backend,
matching the Java controllers `ResourceController`,
`AppUserController` and `RankingController`. A resource's `postCount`
and `flagSummary`, and the rankings, are read from the `post` and
`post_flag` tables. Python can't write those until Phase 4, so this
phase proves those queries with integration tests that seed posts and
flags in SQL. It also clears the Phase 2 review follow-ups that belong
here, and fixes one flaky Phase 1 contract test.

## 2. Requirements Traceability

| ID | Requirement (paraphrased) | Covered by |
|---|---|---|
| [R1](implementation-plan.md#r1) | A Python posts backend with FastAPI | [T13](#t13)–[T16](#t16) |
| [R2](implementation-plan.md#r2) | No frontend changes: same JSON and errors | [T14](#t14)–[T18](#t18) |

## 3. Out of Scope

- Every `/posts` and flag route (Phase 4). The contract tests that
  create posts or flags can't pass on Python yet.
- C6 (a same-origin `Origin` header on writes), N2/NG1 (Jackson
  coercing numbers into string fields): both bite only on Phase 4's
  write routes, and are tracked for Phase 4.
- Any change to Java (`backend/posts/`).

## 4. Design

### 4.1 Java behavior to match

From `ResourceService`, `AppUserService`, `RankingService`, the
repositories, `ResourceMapper` and the Phase 1 contract suite:

**`/resources`**

| Route | Behavior |
|---|---|
| `POST /resources` | Body `ResourceCreateRequest`: `name` (`@NotBlank @Size(max=32)`), `displayName` (`@NotBlank @Size(max=512)`), `categoryId` (`@NotNull Long`), `data` (object, optional). The category is looked up by id **and domain**; missing → 404 `"ResourceCategory <id> not found"`. A unique violation (`uq_resource_domain_name`) → 409 with the generic text, never a pre-check. 201 with `postCount: 0` and `flagSummary: []` (`ResourceMapper.toResponse(resource)`). |
| `GET /resources` | Paged. Optional `categoryId` and `search`. Active (`deleted_at IS NULL`) resources of the domain only. `search` is a case-insensitive substring match on `display_name` only, not `name`, with `\`, `%` and `_` escaped exactly like `ResourceRepository.escapeLikePattern` and `ESCAPE '\'`. |
| `GET /resources/{id}` | Active resource in the domain, else 404 `"Resource <id> not found"`. With `postCount` and `flagSummary`. |
| `DELETE /resources/{id}` | Soft delete (`deleted_at = now()`), 204. Not active or not in the domain → 404. Posts aren't touched. |

`ResourceResponse` is `id, name, displayName, category{id, name,
displayName}, createdAt, updatedAt, postCount, flagSummary[{postTypeName,
averageScore, flagCount}]`. There's no `data` in the response.

- `postCount`: count of active posts (top-level **and** replies) per
  resource (`PostRepository.countByResourceIdIn`). 0 when none.
- `flagSummary`: per resource and post-type name, `AVG(score)` and
  `COUNT(*)` over active flags on active posts
  (`PostFlagRepository.findFlagSummaryByResourceIdIn`). `averageScore`
  is a float (2.5, not 2). Empty list when none. Order the entries by
  post-type id. Java's JPQL has no `ORDER BY`, and the contract tests
  only compare lists of one entry or as sets.
- Both are computed **in batch** for a page, with one query each, never
  one per row, as in `ResourceService.list`.

**`/dev/users`** (registered only when `SPRING_PROFILES_ACTIVE` doesn't
contain the `prod` token; otherwise a 404 like any unknown route)

| Route | Behavior |
|---|---|
| `POST /dev/users` | Body `AppUserCreateRequest`: `username` (`@NotBlank @Size(max=64)`), `email` (`@NotBlank @Email @Size(max=255)`), `firstName`/`lastName` (`@Size(max=128)`, optional), `data` (optional). Unique per domain on username and on email → 409 generic. 201. |
| `GET /dev/users` | All users of the domain, ordered by id. |
| `GET /dev/users/{id}` | In the domain, else 404 `"AppUser <id> not found"`. |
| `GET /dev/users/by-username/{username}` | In the domain, else 404 `"AppUser with username '<name>' not found"`. |
| `DELETE /dev/users/{id}` | Hard delete, 204. A user with posts fails on the foreign key → 409 generic. Not in the domain → 404. |

`AppUserResponse` is `id, username, email, firstName, lastName,
createdAt, updatedAt`.

**`/rankings`**

`GET /rankings` returns one entry per post type of the domain, ordered
by post-type id, each `{postType{id, name}, resources[{resource{id, name,
displayName}, averageScore, flagCount}]}`. A type with no flags has
`resources: []`. The rows come from the native SQL in
`PostFlagRepository.findTopRankedResourcesByPostType`, **copied verbatim**
as a `text()` query with `:domainId` bound: top 5 per type by
`avg_score DESC, flag_count DESC`, active flags on active posts, active
resources only.

**Paging on `GET /resources`**: Phase 2's `PageRequest` with this
allow-list: `id`, `name`, `displayName`, `categoryId`, `createdAt`,
`updatedAt`. An unknown property → the generic 500 (J1). With no sort,
order by `id` for a stable page (Java's is unsorted).

### 4.2 Layout

New, alongside Phase 2's files:

```
app/
├── models.py                 — + Resource, AppUser, and read-only Post / PostFlag mappings
├── repositories/{resources,users,rankings}.py
├── services/{__init__,resources,users,rankings}.py   — the services layer arrives here
├── schemas/{resources,users,rankings}.py
└── routers/{resources,users,rankings}.py
```

- **Services** hold the rules (category in the domain, 404 messages,
  soft delete, batch enrichment) and take the session and `DomainRef`.
  Routers stay thin: parse, call the service, return. Phase 2's lookup
  routers keep calling repositories directly, since they have no rules.
- **Models**: `Resource` and `AppUser` with every column the routes
  use, including `data` (JSONB) and the timestamps, which the
  application sets on insert and update as Phase 2 does. `Post` and
  `PostFlag` get only the columns this phase's queries read (`id`,
  `resource_id`, `post_id`, `post_type_id`, `score`, `domain_id`,
  `deleted_at`). Phase 4 extends them.
- **Email**: an `Email` validator in `schemas/common.py` that raises
  the custom `email` error type Phase 2 already maps to "must be a
  well-formed email address". Approximate Hibernate's `@Email`: a
  non-empty local part and domain separated by one `@`, no whitespace.
  `not-an-email` → invalid; `a@b` → valid (Hibernate accepts it). An
  empty string reports `must not be blank` only. Note in the
  implementation notes that it's an approximation.
- **Insert ids** come from the column's `nextval` default (the plan's
  [§4.3 note](implementation-plan.md#43-layout)).

### 4.3 Phase 2 follow-ups done here

- **N1** (Phase 2 code review): in `PageRequest.from_query`, parse the
  sort specs first and fall back to `default_sort` when they yield no
  orders (`sort=,desc`, `sort=desc`), like Spring's `isSorted()`
  check.
- **TG7**: an HTTP-level test that `POST /dev/users` with a bad email
  gives `"must be a well-formed email address"`.
- **NG2**: a unit test for the lower `PathId` bound
  (`-9223372036854775809` → 400 "Failed to convert 'id' …").
- **NG3**: assert `Pragma: no-cache` and `Expires: 0` in the security
  headers test.

### 4.4 Contract suite maintenance

- **Flaky `test_posts.py::test_author_can_update_body`.** The Phase 2
  test review explained it (see the archived
  [test review](phases/p2-scaffold/test-review.md)): Java's PATCH
  response carries the **pre-edit** `updatedAt`, because
  `@LastModifiedDate` fires at commit, after the response is mapped. Fix
  it as the review describes: compare `GET /posts/{id}` before and
  after the PATCH (both read from the database), and pin that the PATCH
  response's `updatedAt` equals the pre-edit value. Record this as
  **J7** in [java-api-issues.md](java-api-issues.md), with the test as
  "Pinned by". This changes a contract assertion toward Java's real
  behavior. Run it against Java at least 5 times to show it's no longer
  flaky.
- **A `resources` marker** on every contract test that calls only
  Phase 2–3 routes (lookups, `/resources`, `/dev/users`, `/rankings`).
  Tests that create posts or flags stay unmarked until Phase 4. List
  the marked and unmarked tests in the implementation notes.

## 5. Security Considerations

- **Domain scoping**: every resource, user, count, summary and ranking
  query is scoped by the request's domain: directly, through a
  resource already filtered by domain, or through `:domainId` in the
  rankings SQL. Another domain's id → 404, for reads and writes
  (create with a foreign `categoryId`, get, delete).
- **Injection**: bound parameters only. The LIKE pattern is escaped
  before binding, not formatted into SQL. The rankings SQL is a
  constant `text()` with `:domainId`. Sort columns come from the
  allow-list only.
- **Mass assignment**: request models list their fields. `id`,
  `domain_id`, timestamps and `deleted_at` never come from the body.
- **409s**: generic text, no constraint names, as Phase 2 already
  does for `IntegrityError`.
- **`/dev/users`**: unauthenticated, as in Java (SECURITY-CONSIDERATIONS
  item 8), and off under `prod`. It exposes emails; nothing new compared
  with Java.

## 6. Implementation Tasks

- [ ] <a id="t13"></a>**T13** — `models.py` (Resource, AppUser, Post and
  PostFlag read mappings), `repositories/resources.py`,
  `repositories/users.py`: the queries in §4.1, including the batch
  `post_count` and `flag_summary` queries and the escaped search.
  — satisfies [R1](implementation-plan.md#r1)
  — tests (integration, posts and flags seeded with SQL):
  `test_resource_repository.py`, `test_user_repository.py` (§7).
- [ ] <a id="t14"></a>**T14** — `services/resources.py`,
  `schemas/resources.py`, `routers/resources.py`: the four `/resources`
  routes with paging.
  — satisfies [R1](implementation-plan.md#r1), [R2](implementation-plan.md#r2)
  — tests (unit, `TestClient` with fakes): `test_resources_api.py`;
  (integration): one end-to-end route test against Postgres.
- [ ] <a id="t15"></a>**T15** — `Email` validator,
  `services/users.py`, `schemas/users.py`, `routers/users.py`
  (`/dev/users`, off under `prod`).
  — satisfies [R1](implementation-plan.md#r1), [R2](implementation-plan.md#r2)
  — tests (unit): `test_users_api.py`, `test_email_validator.py`.
- [ ] <a id="t16"></a>**T16** — `repositories/rankings.py`,
  `services/rankings.py`, `schemas/rankings.py`, `routers/rankings.py`.
  — satisfies [R1](implementation-plan.md#r1), [R2](implementation-plan.md#r2)
  — tests (integration, seeded): `test_rankings_repository.py`; (unit):
  `test_rankings_api.py`.
- [ ] <a id="t17"></a>**T17** — The Phase 2 follow-ups in §4.3.
  — satisfies [R2](implementation-plan.md#r2)
  — tests: the unit cases named in §4.3.
- [ ] <a id="t18"></a>**T18** — Contract suite maintenance (§4.4): the
  J7 fix, the `resources` marker, then the runs below.
  — satisfies [R2](implementation-plan.md#r2)
  — tests: `./scripts/posts-contract-test.sh python -m "lookups or resources"`
  and `... java -m "lookups or resources"` both pass;
  `./scripts/posts-contract-test.sh java` (the full suite) passes.

**Done when:** `quality-gate.sh` passes for `posts-python` at 85%, the
three contract runs in [T18](#t18) pass, and `security-scan.sh` is
clean.

## 7. Test Plan

**Resources** (integration for queries; unit for routes)

- Create → 201 with `postCount` 0, `flagSummary` [], camelCase keys and
  no `data` key. `name` of 32 characters → 201; 33 → 400 `size must be
  between 0 and 32`. Blank `displayName` → `must not be blank`; 513
  characters → `size must be between 0 and 512`. Missing `categoryId` →
  `must not be null`. A foreign `categoryId` → 404, and no row is
  inserted.
- A duplicate `name` in the same domain → 409 generic. The same `name`
  in the other domain → 201.
- `search=title` matches `Title` (case). `search=50%` matches only a
  literal `50%`; `a_b` only a literal `a_b`; a backslash is literal.
  Search doesn't match `name`. `categoryId` filters.
- Seeded counts: a resource with a post, a reply and a soft-deleted
  post → `postCount` 2. Flags 4 and 1 of one type on active posts →
  `averageScore` 2.5, `flagCount` 2. A flag on a deleted post, or a
  deleted flag, isn't counted. Another resource's posts don't leak in.
- A page of 3 resources issues exactly one count query and one summary
  query (assert by counting statements, or by structure: one call
  each with all ids).
- Get and delete across domains → 404. Delete → 204, then get → 404,
  and the resource is gone from the list.
- Paging: `sort=name,desc` → descending names; `sort=bogus` → 500
  generic; page JSON matches the `page-resources` fixture shape.

**Users**

- Create → 201; `username` of 64 → 201, 65 → 400; `email` `not-an-email`
  → `must be a well-formed email address`; `a@b` → 201; blank email →
  `must not be blank`; `firstName` of 129 → 400.
- Duplicate username, or duplicate email, in the domain → 409 generic;
  the same username in the other domain → 201.
- `by-username` found, and 404 with the Java message; 404 from the
  other domain. List is ordered by id and scoped by domain.
- Delete without posts → 204; with a seeded post → 409 generic and the
  user still exists; another domain's id → 404.
- With `SPRING_PROFILES_ACTIVE=prod`, `POST /dev/users` → 404.

**Rankings** (integration, seeded)

- Every post type of the domain appears once, in id order; a type
  without flags has `resources: []`.
- Six resources flagged under one type → top 5 only, ordered by average,
  then flag count (the later-created resource with more flags wins a
  tie).
- Deleted posts, deleted flags and deleted resources aren't ranked.
  The other domain's flags don't appear.

**Paging follow-up (N1)**: `sort=,desc` with a default sort → the
default applies; `sort=desc` → the default applies.

**Contract**: [T18](#t18).

## 8. Alternatives & Recommendations

- **Seeding posts and flags in SQL** for this phase's tests, recommended
  over waiting for Phase 4. It proves the count, summary and ranking
  queries now, and Phase 4's full contract run proves them end to end.
- **The rankings SQL copied verbatim** as `text()`, recommended over
  rewriting it with the ORM. It's Java's exact query, so the results
  match by construction.
- **Services from this phase on**, as the plan says. Phase 2's lookups
  stay as they are: adding pass-through services there would be churn.

## 9. Open Questions

None. All of this feature's open questions are in the plan's
[§9](implementation-plan.md#9-open-questions).
