# CYA Diary (React)

A private record of incidents with people (what happened, the facts,
who was there) and of how I responded, so I can see patterns and
respond better next time. It runs on the posts API, under its own
`diary/cya` domain. This is the main diary UI; the
[Angular version](../diary-cya-ui-angular/README.md) is paused.

**Status:** in progress
([implementation plan](../../docs/specs/diary-cya-ui-react/implementation-plan.md)).
You can log entries, find them on the timeline with filters and search,
open one to see every field, edit it, and delete it. You can log your
own responses to each entry, tagged and with how they went, and see
lessons from earlier incidents with the same person. Every edit of an
entry or a response keeps the version it replaced, in its History. Before you log real
incidents, work through [Using it for real](#using-it-for-real) and the
plan's
[real-use checkpoint](../../docs/specs/diary-cya-ui-react/implementation-plan.md#real-use-checkpoint).

## Using it for real

The diary is meant to hold a true record that may one day be evidence.
Check every box before you log a real incident:

- [ ] **Your own device.** Not a work laptop and not on a work network:
      either may be monitored, and an employer may own what's on it.
- [ ] **Disk encryption on.** On macOS: System Settings → Privacy &
      Security → FileVault. Without it, backups and the database volume
      sit on this disk unencrypted.
- [ ] **Your own database password.** Set `POSTGRES_PASSWORD` in `.env`
      to something that isn't the committed default. Postgres applies it
      only when it creates the volume, so if the stack has run before,
      back up anything you want to keep, wipe with
      `./scripts/docker-shutdown.sh --all`, and start again.
- [ ] **Backups outside the repo.** `BACKUP_DIR` in `.env` (default
      `~/my-fun-projects-backups`) must be outside the repo, and ideally
      on a disk you also back up, such as Time Machine.
- [ ] **Localhost only.** Leave `BIND_ADDRESS` unset (it defaults to
      `127.0.0.1`), so nothing on your network can reach the API or the
      database.
- [ ] **No test data left.** People belong to the whole `diary/cya`
      domain, not to a user, so test people from either diary would show
      in your person picker. Wipe with `./scripts/docker-shutdown.sh --all`
      (it backs up first), then reseed the IMDB data if you want it.
- [ ] **A backup round trip works.** Do the steps below once with a
      test entry, and check that the entry comes back with the same
      recorded time.

Screenshots kept in a private folder before the diary could attach
them can go on their entries now. Their upload time will be later than
the entry's, and the diary shows that honestly.

## Backups and restore

Backups hold the whole database, so they include every entry and its
recorded-at time. Run these from the repo root with the stack up:

```bash
./scripts/db-backup.sh                      # writes BACKUP_DIR/posts-db-<timestamp>.dump, keeps the newest 10
./scripts/db-restore.sh <dump-file>         # replaces the whole database, after asking
```

Back up before anything risky, and on a regular schedule. The dev wipe
commands (`docker-shutdown.sh --all`, `docker-hard-clean.sh`,
`docker-clean-rebuild.sh`) back up automatically when the diary has
entries, and refuse to run when Postgres is down unless you pass
`--force`. A restore replaces everything, including the IMDB domains.

## Running it

With the rest of the stack, from the repo root:

```bash
./scripts/docker-run.sh -d
```

Then open <http://localhost:4300> (`DIARY_REACT_UI_PORT` in `.env`).
Sign in with a username, or create one with an email. Users are separate
per domain, so an IMDB app account isn't a diary account.

To log an entry, pick who did it (or add them, with the context they
belong to), say what happened as facts, and check when it happened.
That's enough to save; the rest ("More details", "Effect on me") can
wait. The timeline marks entries still missing a setting or categories
as "needs details", and entries logged a day or more after they
happened as "logged N days later".

To add details later or fix a mistake, open the entry (Details on its
card) and choose Edit entry. Saving a change keeps the version it
replaced: the entry's History lists every earlier version, newest
first, with what each edit changed. Saving without changing anything
records nothing. An entry stays with the person it was logged against;
to move it, delete it and log it again.

To record how you responded, open the entry and choose Add response:
what you did or said, when, its tags, an optional status (reported,
escalated or resolved, and who to), and how it went: an outcome and
what you'd do differently next time. Those two are often known only
later, so edit the response to add them then; the edit keeps the
earlier version in that response's History. When you log a new entry,
"My response" saves a first response with it.

Tags come in groups: positive and negative starter tags, neutral, and
any group you name when you add a tag. A tag you've used before
suggests the group you last saved it in. The timeline shows each
entry's status and the tags on its responses in their groups' colors,
and filters by tag, outcome and status. Once you pick a person on the
log page, a Lessons panel lists the newest outcomes and "next time"
notes from responses to earlier entries about them.

Deleting an entry hides it from the diary but keeps it in the database.
A record that can lose entries is weaker evidence, so prefer editing.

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

### End-to-end tests

The Playwright tests drive every screen in Chromium, at desktop and
phone width, against a real posts API. They never use your stack: the
script starts a separate one with its own database (UI on 14300, API on
18080), and deletes it when the tests finish. It's safe to run while
your stack is up.

```bash
npx playwright install chromium                    # once
./scripts/quality/e2e-diary-react.sh               # from the repo root
./scripts/quality/e2e-diary-react.sh timeline.e2e.ts --project desktop
./scripts/quality/e2e-diary-react.sh --ui          # Playwright's UI, to pick and watch tests
./scripts/quality/e2e-diary-react.sh --headed --project desktop --workers=1   # a visible browser
```

The script rebuilds the stack on every run. To rerun tests without
rebuilding, leave the stack up with `--keep`, then run Playwright
directly in this folder; it uses the same ports by default:

```bash
./scripts/quality/e2e-diary-react.sh --keep login.e2e.ts
npx playwright test --ui                           # as often as you like
docker compose -p my-fun-projects-e2e down -v      # when you're done
```

The HTML report, traces of failed tests, and screenshots of every
screen in light and dark go in `e2e-output/`. Open the report with
`npx playwright show-report e2e-output/report`.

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
