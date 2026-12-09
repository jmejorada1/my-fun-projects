# CLAUDE.md — CYA diary (Angular)

A private diary of incidents with people and how I responded, on the
posts API under the `diary/cya` domain. Built in phases:
[spec](../../docs/specs/diary-cya-ui-angular/spec.md),
[implementation plan](../../docs/specs/diary-cya-ui-angular/implementation-plan.md).
Read both before adding a feature; the plan says which phase owns it.

## Commands

```bash
npm ci
ng serve                                  # http://localhost:4200, API on :8080
ng build
ng test [--watch=false] [--include=<spec-file>] [--coverage]
```

Vitest through `@angular/build:unit-test`: use `vi.fn()`, `vi.spyOn()`,
`vi.stubGlobal()`, not Jasmine. In the Docker stack the app is the
`diary-ui-angular` service on `DIARY_ANGULAR_UI_PORT` (4301);
`./scripts/docker-reload.sh diary-angular` rebuilds just this app.

## Code style

The IMDB app's ([`../imdb-ui-angular/CLAUDE.md`](../imdb-ui-angular/CLAUDE.md)):
strict TypeScript, standalone components with `OnPush`, Signals for
state and RxJS for async, `inject()`, typed reactive forms, plain
component CSS with the tokens in `src/styles.css`. Copy its patterns, not
its code: its domain registry and screens don't fit the diary.

## Layout

- `core/`: `api-config.ts` (runtime API URL), `auth.service.ts` (who is
  logged in, kept in `localStorage`), `auth.guard.ts`, and the two
  interceptors. `diary-headers.interceptor.ts` adds `X-Domain: diary/cya`
  to every request and `X-User-Id` once someone is logged in.
  `error.interceptor.ts` turns `ProblemDetail` errors into `AppHttpError`.
  `diary-store.service.ts` loads people, contexts and the user's entries
  together and keeps them in signals for every screen.
- `api/`: one service per posts resource. Only these call `HttpClient`.
  `fetchAllPages` (`page.ts`) loads every page, 100 at a time.
- `diary/`: the diary logic, as plain TypeScript functions with no
  Angular or browser APIs, so a later mobile client can reuse it (spec
  §4.7). `diary-schema.ts` is the `post.data` contract: strict on write
  (`serializeEntry` throws), tolerant on read (`parseData` drops invalid
  optional values, ignores unknown kinds, and marks other
  `schemaVersion`s unreadable). `timeline.ts` sorts and filters;
  `slug.ts` names new people.
- `features/`: one folder per screen. `shared/`: the header and the
  person picker.
- `testing/`: fixtures and `HttpTestingController` helpers for specs.

The entry schema is fixed at `schemaVersion: 1`. Later phases may add
kinds, but never change or rename an entry field (plan, "Rules for every
phase").

## Real data

From Phase 4 this app holds real, private entries:

- Render user text only through interpolation. No `[innerHTML]`, no
  `bypassSecurityTrust*`, no `nativeElement` writes, no `href` built from
  user input ([`frontend-security.md`](../../.claude/rules/frontend-security.md)).
- Never add a mock-data loader for `diary/cya`: mock entries would sit
  next to real ones. Tests use fixtures.
- The image runs nginx as a non-root user. Keep it that way (spec §4.8).

## Runtime API URL

Services read `ApiConfigService.baseUrl()`, never a hardcoded URL. At
container start, `write-config.sh` (run by the nginx image's entrypoint)
writes `config.json` from `API_BASE_URL`, and `provideAppInitializer`
loads it. In tests the initializer doesn't run, so `baseUrl()` returns
`API_BASE_URL`'s default.
