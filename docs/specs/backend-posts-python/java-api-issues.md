# Java posts API: behavior to fix later

Behavior of the Spring Boot posts API (`backend/posts`) that looks
wrong, found while building the Python backend's contract suite. The
Python backend copies each one, so the two match
([plan Q4](implementation-plan.md#q4)). Nothing here has been changed
in Java yet. Fixing an entry means changing Java, then the contract
test that pins it, then the Python backend.

**Status:** six entries from [Phase 1](implementation-plan.md#phase-1-contract-test-suite-against-java).

## Entry format

One section per issue, numbered J1, J2, ...:

```markdown
### J<n>. <short title>

- **Request:** method, path, headers and body that trigger it.
- **Java does:** status and response body (or the relevant part).
- **Expected:** what a correct API would do, and why.
- **Pinned by:** the contract test that asserts the current behavior.
- **Fix:** where in the Java code the fix would go, if known.
```

## Issues

### J1. Unknown sort property is a 500

- **Request:** `GET /resources?sort=nonexistentField` with `X-Domain: imdb/bigotry` (any paged endpoint).
- **Java does:** `500` `application/problem+json`, `detail` "An unexpected error occurred".
- **Expected:** `400`, because the client sent a bad value. The generic 500 text hides the cause.
- **Pinned by:** `test_errors.py::test_server_error_body_is_generic`, `test_paging.py::test_unknown_sort_property_is_500`.
- **Fix:** handle Spring Data's `PropertyReferenceException` in `GlobalExceptionHandler`, or allow-list sort properties.

### J2. Trailing slash 404 says "No static resource"

- **Request:** `GET /domains/`.
- **Java does:** `404`, `detail` "No static resource domains.".
- **Expected:** a 404 is right (no trailing-slash match), but the message talks about static resources, which is misleading for an API.
- **Pinned by:** `test_errors.py::test_trailing_slash_is_404`.
- **Fix:** a custom message for `NoResourceFoundException` in `GlobalExceptionHandler`.

### J3. Disallowed origin gets a plain-text 403

- **Request:** `GET /post-types` with `Origin: http://evil.example`, or a preflight `OPTIONS /posts` from it.
- **Java does:** `403`, `text/plain` body "Invalid CORS request", no `Access-Control-Allow-Origin`. Every other error is `application/problem+json`.
- **Expected:** blocking is right, but the body breaks the error format that the frontends' `error.interceptor.ts` expects. Browsers hide the body anyway, so impact is low.
- **Pinned by:** `test_errors.py::test_simple_request_from_other_origin_is_403` (status, body and missing header), `::test_preflight_from_other_origin_gets_no_allow_origin` (same).
- **Fix:** none needed unless a non-browser client matters; a CORS filter that writes a ProblemDetail.

### J4. Fractional score is silently truncated

- **Request:** `POST /posts` with `"postTypeId": <id>, "score": 5.5`.
- **Java does:** `201`, the flag's `score` is `5`. `"5"` (a string) is also accepted and stored as `5`; `3.0` as `3`.
- **Expected:** `400` for `5.5`. Jackson's float-to-int coercion drops the fraction, so the stored value differs from what the client sent.
- **Pinned by:** `test_errors.py::test_score_is_coerced_by_jackson`.
- **Fix:** disable `DeserializationFeature.ACCEPT_FLOAT_AS_INT` (and `ALLOW_COERCION_OF_SCALARS` if strings should be refused too).

### J5. Flag removal ignores the post in the path

- **Request:** `DELETE /posts/{postA}/flags/{flagOnPostB}` with `X-User-Id` set to B's author.
- **Java does:** `204`, and B's flag is deleted although the URL names post A. With A's author it is `403` ("User A is not the author of post B"). `PostFlagService.removeFlag` loads the flag by id and domain and never compares the path `postId`.
- **Expected:** `404` when the flag doesn't belong to the post in the path.
- **Pinned by:** `test_flags.py::test_flag_removal_ignores_the_post_in_the_path`.
- **Fix:** check `flag.getPost().getId()` against the path `postId` in `PostFlagService.removeFlag`.

### J6. Flag `userId` is never checked

- **Request:** `POST /posts/{id}/flags` with `"userId": 999999999` (no such user).
- **Java does:** `200`, the flag is stored.
- **Expected:** `404` for an unknown user, as for posts and replies. Flag ownership on removal depends on a real user (see the ownership caveat in `architecture.md` §5).
- **Pinned by:** `test_flags.py::test_flag_user_id_is_not_checked_against_users`.
- **Fix:** look the user up by domain in `PostFlagService.addOrUpdateFlag`.

### J7. PATCH response carries the pre-edit `updatedAt`

- **Request:** `PATCH /posts/{id}` with the author's `userId` and a new `bodyText`.
- **Java does:** `200`, the body shows the new `bodyText` but `updatedAt` still has the value from before the edit. `@LastModifiedDate` fires when the transaction commits, after the response is mapped. A following `GET /posts/{id}` shows the new `updatedAt`.
- **Expected:** the response's `updatedAt` is the time of the edit.
- **Pinned by:** `test_posts.py::test_author_can_update_body` (the PATCH response equals the pre-edit value, a GET afterwards is later).
- **Fix:** set `updatedAt` explicitly in `PostService.update`, or flush before mapping.
