# CYA Diary (Angular)

A private record of incidents with people (what happened, the facts,
who was there) and of how I responded, so I can see patterns and
respond better next time. It runs on the posts API, under its own
`diary/cya` domain.

**Status:** in progress. Logging in works; entries arrive in Phase 4 of
the [implementation plan](../../docs/specs/diary-cya-ui-angular/implementation-plan.md).
Don't record real incidents yet: the plan's
[real-use checkpoint](../../docs/specs/diary-cya-ui-angular/implementation-plan.md#real-use-checkpoint)
says when it's safe.

## Running it

With the rest of the stack, from the repo root:

```bash
./scripts/docker-run.sh -d
```

Then open <http://localhost:4301> (`DIARY_ANGULAR_UI_PORT` in `.env`).
Sign in with a username, or create one with an email. Users are separate
per domain, so an IMDB app account isn't a diary account.

Rebuild just this app after a change:

```bash
./scripts/docker-reload.sh diary-angular
```

## Developing

```bash
npm ci
npx ng serve      # http://localhost:4200, using the API at http://localhost:8080
npx ng test       # Vitest
```

`ng serve` uses port 4200, like the IMDB app, so run one at a time. The
posts API allows `http://localhost:4200` as a CORS origin by default.

## How it's built

- Angular 22, standalone components, Signals, typed reactive forms,
  plain CSS. No component library.
- Every request carries `X-Domain: diary/cya`, plus `X-User-Id` once
  you're signed in.
- The Docker image serves the build with nginx as a non-root user
  (`nginxinc/nginx-unprivileged`, port 8080). The API URL comes from
  `API_BASE_URL` at container start, through `/config.json`.

Design and decisions: [spec](../../docs/specs/diary-cya-ui-angular/spec.md).
