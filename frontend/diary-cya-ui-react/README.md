# CYA Diary (React)

A private record of incidents with people (what happened, the facts,
who was there) and of how I responded, so I can see patterns and
respond better next time. It runs on the posts API, under its own
`diary/cya` domain. This is the main diary UI; the
[Angular version](../diary-cya-ui-angular/README.md) is paused.

**Status:** in progress
([implementation plan](../../docs/specs/diary-cya-ui-react/implementation-plan.md)).
You can sign in or create an account. Logging entries comes next. Don't
log real incidents until the plan's real-use checkpoint passes.

## Running it

With the rest of the stack, from the repo root:

```bash
./scripts/docker-run.sh -d
```

Then open <http://localhost:4300> (`DIARY_REACT_UI_PORT` in `.env`).
Sign in with a username, or create one with an email. Users are separate
per domain, so an IMDB app account isn't a diary account.

Rebuild just this app after a change:

```bash
./scripts/docker-reload.sh diary-react
```

## Developing

```bash
npm ci
npm run dev       # http://localhost:4300, using the API at http://localhost:8080
npx vitest run    # tests; `npm test` watches
```

The dev server uses port 4300, like the app's container, so start the
API on its own rather than the whole stack:

```bash
./scripts/docker-run.sh -d posts    # postgres and posts only
```

The stack's posts API allows `http://localhost:4300` as a CORS origin.
Run outside Docker, it allows only `http://localhost:4200`.

## How it's built

- React 19, strict TypeScript, Vite, React Router, plain `fetch` and CSS
  modules. No component or state library. Tests use Vitest and React
  Testing Library.
- Every request carries `X-Domain: diary/cya`, plus `X-User-Id` once
  you're signed in.
- The Docker image serves the build with nginx as a non-root user
  (`nginxinc/nginx-unprivileged`, port 8080). The API URL comes from
  `API_BASE_URL` at container start, through `/config.json`.

Design and decisions: [spec](../../docs/specs/diary-cya-ui-react/spec.md).
