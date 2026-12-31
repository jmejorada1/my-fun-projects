# Security Considerations

**Scope:** `backend/posts` and `frontend/imdb-ui-angular`, focused on SQL
and script/XSS injection, plus hardening gaps found along the way.
`backend/imdb-data-python` was not reviewed: it's a one-off local loader,
not a network-facing service.
**Last reviewed:** 2026-09-21.

## Table of Contents

- [1. Injection Review (SQL / Script)](#1-injection-review-sql--script)
- [2. Fixed This Review](#2-fixed-this-review)
- [3. Hardening TODO](#3-hardening-todo)
- [4. Upload Review (attachments)](#4-upload-review-attachments)
- [5. Related Docs](#5-related-docs)

## 1. Injection Review (SQL / Script)

**Result: no exploitable SQL or script/XSS injection found.**

| Area | What was checked | Finding |
|---|---|---|
| Backend queries | Every `@Query` (7 at review time, in `PostRepository`, `PostFlagRepository`, `ResourceRepository`) | All use named bind parameters. No request data is concatenated into query text. |
| Backend persistence | Any raw `EntityManager`/`JdbcTemplate`/`Statement`/`java.sql` usage | None. All persistence goes through Spring Data JPA. |
| Free-text inputs | `X-Domain` header and `GET /resources?search=&categoryId=`, traced controller → query | Bound as parameters end to end. |
| Frontend | `src/app` grepped for `innerHTML`, `DomSanitizer` bypasses, `eval`, `document.write`, `insertAdjacentHTML`, `outerHTML` | None. All user content (post bodies, usernames, titles) renders through Angular's auto-escaping `{{ }}`. |
| Request headers | `X-Domain`, `X-User-Id` | A fixed option list or a number, never free text. `HttpClient` rejects CRLF in header values anyway. |

## 2. Fixed This Review

**Unescaped `LIKE` wildcards in resource search** (`ResourceRepository.search`).
Not injectable (the term was always bound), but a literal `%` or `_` acted
as a wildcard, so searching `%` matched every resource in the domain.
`ResourceService.escapeLikePattern` now escapes `\`, `%` and `_` before
binding, and the JPQL has a matching `ESCAPE '\'`. Verified on the running
stack: `search=%` returns 0 rows.

## 3. Hardening TODO

Roughly in priority order:

1. **Real authentication.** Login is username-only, with no password or
   token ([`backend/posts/docs/design-spec.md`](backend/posts/docs/design-spec.md#6-open-questions-not-yet-answered--do-not-build-against-these)),
   and a client can claim any `userId` for ownership-checked actions. This
   is the biggest gap; the rest is secondary until it's closed. OAuth2/OIDC
   is the planned direction ([`OVERALL-ARCHITECTURE.md`](OVERALL-ARCHITECTURE.md#6-planned-extensions)).
2. **Minimal application logging.** `GlobalExceptionHandler` now logs
   errors, but there's still no audit trail for auth attempts or abuse.
   Add structured logging around auth and errors, without logging request
   bodies or PII verbatim.
3. **Secrets in source.** The default Postgres password (`P@55w0rd`) is in
   `application.yml`, `docker-compose.yml` and `.env.example`. Fine for
   local dev; never reuse it anywhere reachable. The AWS plan moves it to
   Secrets Manager ([`OVERALL-ARCHITECTURE.md`](OVERALL-ARCHITECTURE.md#5-aws-deployment-feasibility)).
4. **No rate limiting** on login/register lookups or search, so usernames
   can be enumerated.
5. **No TLS.** Compose and local Kubernetes are plain HTTP. TLS only
   appears in the AWS target ([`OVERALL-ARCHITECTURE.md`](OVERALL-ARCHITECTURE.md#5-aws-deployment-feasibility)).
6. **No security response headers.** Neither nginx nor the API sets
   `Content-Security-Policy`, `X-Content-Type-Options`, `X-Frame-Options`,
   `Referrer-Policy` or `Strict-Transport-Security`.
7. **CSRF protection is disabled.** Deliberate for a stateless JSON API
   with no cookies ([`backend/posts/docs/architecture.md`](backend/posts/docs/architecture.md#92-security--cors));
   revisit once real auth adds a cookie or session.
8. **`/dev/users` is still live.** It's gated by `@Profile("!prod")` and
   documented as temporary, but it's an unauthenticated
   create/list/delete-any-user endpoint. Remove or lock it down before
   exposing the app anywhere real.
9. **Unbounded post/reply bodies.** `bodyText` is `@NotBlank` with no
   `@Size` cap, on a bare `TEXT` column: a minor storage/DoS concern.
   `data` is capped at 32 KB as JSON since edit history landed
   ([`design-spec.md`](backend/posts/docs/design-spec.md#2-decision-log)
   decision #13), but `bodyText` still isn't
   ([diary spec Q12](docs/specs/diary-cya-ui-react/spec.md#q12)). Each
   edit now also keeps a copy of the old version in `post_revision`, so
   repeated edits of a large body grow the table.
10. ~~**No dependency vulnerability scanning.**~~ Done since this review:
    CI (`.github/workflows/quality.yml`) runs `scripts/quality/security-scan.sh`
    (Semgrep + osv-scanner) on every PR.
11. ~~**Every compose port published on the LAN.**~~ Done since this
    review: `docker-compose.yml` published Postgres (with the committed
    password from item 3), the API, Grafana and Prometheus on every
    interface, so any device on the same network could reach them. Each
    port now binds to `BIND_ADDRESS`, default `127.0.0.1`
    ([diary spec §4.8](docs/specs/diary-cya-ui-angular/spec.md#48-running-it-safely-with-real-data)).
    `BIND_ADDRESS=0.0.0.0` in `.env` restores LAN access, and brings
    this exposure back. `scripts/docker-precheck.sh` warns when any port
    isn't on loopback.

## 4. Upload Review (attachments)

Added with the CYA diary's screenshots
([diary spec §4.5](docs/specs/diary-cya-ui-react/spec.md#45-attachments),
[`design-spec.md`](backend/posts/docs/design-spec.md#2-decision-log)
decision #14), reviewed 2026-12-24.

| Risk | How it's handled |
|---|---|
| A script or HTML file served as an image (stored XSS) | The type comes from magic bytes: only PNG, JPEG and WebP are accepted, so SVG (which can carry script) and HTML are 415s. Downloads send the stored, sniffed type with `X-Content-Type-Options: nosniff`, so the browser can't reinterpret them. |
| A spoofed name or type | The client's `Content-Type` is ignored. The file name loses any path and control characters, and goes out through Spring's `ContentDisposition`, which quotes and encodes it, so it can't inject a header. |
| Tampered or swapped evidence | The bytes are stored as uploaded, never re-encoded, with a SHA-256 computed by the server, and the table checks that the size matches the bytes. Rows are never updated; a delete only sets `deleted_at`. |
| Storage or memory exhaustion | 10 MB a file, enforced by the service after the body is read; a 12 MB multipart ceiling above it. 10 attachments a post, under a row lock so racing uploads can't exceed it. Uploads stay in memory, so no private screenshot is written to a temp file. |
| Screenshots left in the browser cache | Downloads send `Cache-Control: no-store`. The diary shows them through blob URLs it revokes on unmount. |
| Someone else's post | Only the post's author can upload, and only the uploader can delete, but both check the client-supplied `X-User-Id`, so this isn't real enforcement until real auth lands ([§3](#3-hardening-todo) item 1). Reads (`GET /attachments/{id}/content`, the listings) check only the domain, like every other read. |
| LAN exposure | Anyone who can reach the API can read every screenshot by id, since there's no auth. Ports bind to `127.0.0.1` by default ([§3](#3-hardening-todo) item 11). Setting `BIND_ADDRESS=0.0.0.0` would put the diary's evidence on the network. Don't, while it holds real data. |

## 5. Related Docs

| Doc | Relevant to |
|---|---|
| [`backend/posts/docs/design-spec.md`](backend/posts/docs/design-spec.md) | Auth placeholder decision, data model |
| [`backend/posts/docs/architecture.md`](backend/posts/docs/architecture.md) | Error handling, CORS/CSRF posture, REST surface |
| [`frontend/imdb-ui-angular/docs/architecture.md`](frontend/imdb-ui-angular/docs/architecture.md) | Auth flow, runtime config |
| [`OVERALL-ARCHITECTURE.md`](OVERALL-ARCHITECTURE.md) | Planned Identity Provider, AWS TLS/secrets story |
