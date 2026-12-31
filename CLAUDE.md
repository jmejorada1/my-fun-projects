# CLAUDE.md

Cross-cutting guidance. Each component has its own `CLAUDE.md` — read it
before working there. Rules for specific kinds of files (SOLID design,
query safety, Flyway migrations, rendering user content) live in
[`.claude/rules/`](.claude/rules/), each limited by its `paths` globs to
the files it applies to.

## What this is

Users post about IMDB titles and reply in threaded comments, scoped by a
**domain** that runs end to end (DB → API → frontend):
- `imdb/bigotry`: posts are flagged `racism`/`sexism`/`lgbtq-phobic` with
  a 0–5 severity, or with a `no-bigotry` counter-flag.
- `imdb/standard`: a plain skip-it → loved-it rating, counted and not
  scored.

A second, private app reuses the same API: the **CYA diary** (domain
`diary/cya`), a personal record of incidents with people and how I
responded. The React version is the main UI and is being built in
phases from [its spec](docs/specs/diary-cya-ui-react/spec.md) and
[plan](docs/specs/diary-cya-ui-react/implementation-plan.md). Phase 8 is
next. A
[look and feel and Playwright plan](docs/specs/diary-cya-ui-react-look-and-feel/plan.md)
ran between Phases 4 and 5. An Angular
version ([spec](docs/specs/diary-cya-ui-angular/spec.md)) is paused at
its plan Phase 4. The diary will hold real data, so it runs on Docker
Compose only, never on Kubernetes.

## Components

| Component | Path | Stack |
|---|---|---|
| API | [`backend/posts`](backend/posts) | Spring Boot 4 / Java 25, fully implemented |
| Frontend | [`frontend/imdb-ui-angular`](frontend/imdb-ui-angular) | Angular 22, standalone + Signals, Vitest |
| Diary UI | [`frontend/diary-cya-ui-react`](frontend/diary-cya-ui-react) | React 19, strict TypeScript, Vite, React Router, Vitest + RTL, CSS modules with React Aria Components; non-root nginx image. The main diary UI |
| Diary UI (Angular) | [`frontend/diary-cya-ui-angular`](frontend/diary-cya-ui-angular) | Angular 22, same stack as the IMDB app; non-root nginx image. Paused at plan Phase 4 |
| Data loaders | [`backend/imdb-data-python`](backend/imdb-data-python) | One-off Python scripts, run via Docker |

`deploy/docker/` holds the Prometheus and Grafana config that both stacks
mount. `deploy/kubernetes/` holds the local Kubernetes manifests (a
Kustomize base plus a `local` overlay); read
[`deploy/kubernetes/README.md`](deploy/kubernetes/README.md) before
working there.

## Running the stack (Docker)

Details are in [README.md](README.md). Use Compose v2 (`docker compose`,
not `docker-compose`).

```bash
./scripts/docker-run.sh [bigotry-data] [standard-data] [--all]  # precheck, build, up; seed flags imply detached
./scripts/docker-reload.sh [frontend|diary-react|diary-angular|backend]  # rebuild + redeploy, no port precheck
./scripts/docker-shutdown.sh [--all [--force]]  # down; --all also wipes the DB volume
./scripts/docker-hard-clean.sh [--force]        # down -v --rmi all --remove-orphans
./scripts/docker-clean-rebuild.sh [run args]    # hard-clean, build --no-cache, docker-run
./scripts/db-backup.sh                          # pg_dump into BACKUP_DIR, newest 10 kept
./scripts/db-restore.sh <file> [-y]             # replace the whole DB with a dump
./scripts/db-verify-backup.sh [--wipe [-y]]     # backup round trip; default leaves posts-db alone
docker compose run --rm imdb-loader --domain <imdb/bigotry|imdb/standard>
docker compose run --rm bigotry-loader | standard-loader   # mock data ("tools" profile, not started by up)
```

**Ports live only in `.env`** (see [`.env.example`](.env.example); the
defaults are in `docker-compose.yml`). `FRONTEND_PORT`, `API_PORT` and
`POSTGRES_PORT` drive the compose port mappings, the posts CORS origin,
the frontend's runtime API URL, and the port checks in the scripts. Change
a port in `.env`, never in individual files. You can't read or edit `.env`
(`.claude/settings.json` denies it to keep its passwords out of context),
so ask the user to make the change.

### Running on local Kubernetes instead

Docker Desktop's built-in cluster (context `docker-desktop`), with one
origin: the UI at `http://localhost:${FRONTEND_PORT}` and the API at
`/api`. Run only one stack at a time: `k8s-precheck.sh` refuses to start
while compose is up. Details are in
[`deploy/kubernetes/README.md`](deploy/kubernetes/README.md).

```bash
./scripts/k8s-run.sh [bigotry-data] [standard-data] [--all] [--render]
./scripts/k8s-reload.sh [frontend|backend]
./scripts/k8s-load.sh <imdb|bigotry|standard> [loader args...]   # loader as a Job
./scripts/k8s-port-forward.sh [postgres|prometheus|grafana|gateway|all]
./scripts/k8s-shutdown.sh [--all]                 # --all deletes namespace imdb (data)
./scripts/k8s-smoke-test.sh [base-url]
./scripts/k8s-verify-static.sh                    # no-cluster checks: script syntax, rendered manifests
```

All `kubectl` calls in these scripts are pinned to the `docker-desktop`
context, whatever the current context is.

**Docker Desktop can quit mid-session** (`docker info` fails). If it
does, tell the user and wait. Don't relaunch it yourself.

## Quality gates and feature pipeline

- `./scripts/quality/quality-gate.sh [--unit-only]`: runs the touched components'
  tests and fails if under 85% of lines changed since `main` are covered.
- `./scripts/quality/security-scan.sh`: Semgrep plus osv-scanner, run in Docker.
- CI runs both on every PR.
- `./scripts/quality/e2e-diary-react.sh [--keep] [playwright args]`: the React
  diary's Playwright tests, on a throwaway Compose project with its own
  ports and volume, so they never touch real data. CI runs it on PRs that
  touch the diary, `posts` or compose, and it's a required check on `main`.
- `./scripts/quality/mutation-report.sh [--all]`: report-only mutation testing
  (PIT, Stryker) of changed files. Local and pipeline only, not CI.
- `/feature-pipeline <requirements-file>` runs spec → implement+tests →
  parallel security/code/test review → fixes, using `.claude/agents/`. See
  [`AGENT-PIPELINE.md`](AGENT-PIPELINE.md#5-triggering-options).

## Repo-wide rules

- Docker images: slim/alpine bases, cache-friendly layer order, non-root
  users where practical.
- When requirements or design intent are unclear, ask, or record an open
  question in the relevant spec doc. Don't silently pick a default. Point
  out any doc/code inconsistency or better approach you notice.

## Design principles

- **KISS:** the simplest code that fully meets the requirement. Boring
  over clever: no speculative abstractions, no generic frameworks for one
  use case, no new libraries without a clear reason.
- **Small, flat methods:** use guard clauses and early returns instead
  of nested `if`/`else`. Code nested more than two or three levels deep
  (loops and conditionals) needs restructuring. When a method branches on
  many cases or does several distinct steps, split it into well-named
  methods. A long `if`/`switch` chain on a type or mode may read better
  as a lookup map. Don't extract one-line wrappers just to make a method
  shorter.
- **Comments, few and short:** names and small methods should explain
  the code, so most changes need no comments. Comment only a *why* the
  code can't show (a non-obvious constraint, a workaround with its issue
  link, a security reason, a spec requirement that looks odd, with its
  R#), in a line or two. Don't restate the code or narrate the change,
  and don't leave commented-out code, section banners, or
  Arrange/Act/Assert markers. Write doc comments only for public API
  whose contract the signature doesn't make clear, or where a component
  `CLAUDE.md` asks for them, in a sentence or two. Change history goes in
  commit messages and spec notes.
- **SOLID, where it pays off:** the rules for Java and Angular code are
  in [`.claude/rules/solid-java.md`](.claude/rules/solid-java.md) and
  [`solid-angular.md`](.claude/rules/solid-angular.md). They load once
  you touch a file they cover, so read them before designing classes.
- **DRY, by the rule of three:** look for an existing helper, mapper or
  validator before writing one. Extract shared code once the same logic
  appears a third time, not before.
- When these conflict, KISS wins: a little duplication beats the wrong
  abstraction.

## Compact instructions

When summarizing this conversation for compaction, keep:

- Every decision and answer I gave, in my words where short, and what
  I approved or declined. Anything still waiting for my sign-off
  (commit, push, opening or merging a PR) stays pending: a summary
  never counts as approval.
- The constraints that came up: `.env` can't be read, Playwright and
  screenshots run only on the e2e throwaway stack (the repo is public
  and the diary holds real data), and stop only processes you started.
- The branch, the PRs touched and their state, uncommitted work, and
  the files changed with what each change was for.
- The checks run and their results (tests, quality gate, security scan,
  CI), and any that failed or were skipped.
- Paths of scratchpad files still in use, and the exact next step.

Drop file dumps, full command output and superseded attempts. After a
compaction, the `post-compact-context.sh` SessionStart hook adds the live
branch, uncommitted changes and PR state. Trust it over the summary.
