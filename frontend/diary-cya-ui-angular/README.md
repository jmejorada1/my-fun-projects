# CYA Diary (Angular)

A private record of incidents with people (what happened, the facts,
who was there) and of how I responded, so I can see patterns and
respond better next time. It runs on the posts API, under its own
`diary/cya` domain.

**Status:** in progress
([implementation plan](../../docs/specs/diary-cya-ui-angular/implementation-plan.md)).
You can log entries, find them with filters and search, and delete
them. Entries can't be edited yet (that comes with edit history), so
delete and re-log a mistake for now. Before logging real incidents, go
through [Using it for real](#using-it-for-real).

## Using it for real

The diary is meant to hold a true record that may one day be evidence.
Check every box before you log a real incident:

- [ ] **Your own device.** Not a work laptop and not on a work network:
      either may be monitored, and an employer may own what's on it.
- [ ] **Disk encryption on.** On macOS: System Settings → Privacy &
      Security → FileVault. Backups and the database volume sit on
      this disk unencrypted otherwise.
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
- [ ] **A backup round trip works.** Do the steps below once with a
      test entry, and check the entry comes back with the same recorded
      time.

Keep screenshots in a private folder until the diary can attach them;
their upload time will be later than the entry's, which it shows
honestly.

## Backups and restore

Backups hold the whole database, so they include every entry, its
recorded-at time and, later, its edit history and screenshots. Run
these from the repo root with the stack up:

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

Then open <http://localhost:4301> (`DIARY_ANGULAR_UI_PORT` in `.env`).
Sign in with a username, or create one with an email. Users are separate
per domain, so an IMDB app account isn't a diary account.

To log an entry, pick who did it (or add them, with the context they
belong to), say what happened as facts, and check when it happened.
That's enough to save; the rest ("More details", "Effect on me") can
wait. The timeline marks entries still missing a setting or categories
as "needs details".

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
