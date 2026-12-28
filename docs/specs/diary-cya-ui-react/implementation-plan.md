# CYA Diary (React) — Implementation Plan

**Spec:** [spec.md](spec.md)  ·  **Date:** 2026-11-24  ·  **Status:** Draft, for Phase 1 of the spec only. Since 2026-12-08 this is the main diary UI and is finished first ([Q21](spec.md#q21)). Phases 1–2 and the domain seed are already done by the Angular diary, so work starts with [Phase 3](#phase-3-domain-scaffold-and-login)'s UI part. Paused after Phase 4 (2026-12-16) for the [look and feel and Playwright plan](../diary-cya-ui-react-look-and-feel/plan.md), done 2026-12-22. Phase 5 implemented 2026-12-22, Phase 6 2026-12-24 (merged in PR #46). Phase 7 implemented 2026-12-24 and in review ([status and next steps](#phase-7-status-and-next-steps)); Phase 8 comes after it.

This plan splits the spec's Phase 1 tasks
([T1–T17](spec.md#6-implementation-tasks)) into eight phases. Each phase
is one branch and one PR. It is tested on its own, merges to `main`, and
leaves the stack working, so the work can stop after any phase without
leaving anything half built.

The phases are vertical slices. The first two make the stack safe for
real data. After that, each phase adds one feature end to end, from
`posts` through to the diary UI. Real entries can be logged from
[Phase 4](#phase-4-log-entries-and-the-timeline) on. The design (what to
build) is in the spec. This plan covers the order, what each phase
proves, and how to check it.

### The Angular diary went first

The [Angular diary](../diary-cya-ui-angular/implementation-plan.md) was
built first, through its Phase 4, and is now paused
([Q21](spec.md#q21)). Its backend and script work is on `main` and stays
done:

- Skip [Phase 1](#phase-1-localhost-only-stack) and
  [Phase 2](#phase-2-backups-and-wipe-guard).
- In [Phase 3](#phase-3-domain-scaffold-and-login), skip `V19` and its
  test, since the domain exists. Add this app's service, port and CORS
  origin next to the Angular diary's, and don't replace them.
- In [Phase 4](#phase-4-log-entries-and-the-timeline), start the entry
  schema, the timeline logic and the slug helpers from copies of the
  Angular diary's `src/app/diary/` modules and their tests
  ([Q22](spec.md#q22)).
- Phases 5, 7 and 8 do their `posts` work here, since the Angular diary
  never reached them. If it's resumed later, it skips that work
  ([its plan](../diary-cya-ui-angular/implementation-plan.md#if-the-react-diary-went-first)).

Names, so both diaries can run at once ([Q9](spec.md#q9)): compose
service and quality-gate component `diary-ui-react`, port variable
`DIARY_REACT_UI_PORT` (4300), reload target `diary-react`.

## Phase overview

| Phase | Adds | Spec tasks | posts | Migration | Real use | Status |
|---|---|---|---|---|---|---|
| [1. Localhost-only stack](#phase-1-localhost-only-stack) | Every published port bound to `127.0.0.1` | [T7](spec.md#6-implementation-tasks) (part), [T6](spec.md#6-implementation-tasks) (part) | No | — | — | Done by the Angular diary |
| [2. Backups and wipe guard](#phase-2-backups-and-wipe-guard) | `db-backup.sh`, `db-restore.sh`, the wipe guard | [T8, T9](spec.md#6-implementation-tasks) | No | — | — | Done by the Angular diary |
| [3. Domain, scaffold and login](#phase-3-domain-scaffold-and-login) | `diary/cya` domain, the React app, login | [T1, T10, T16](spec.md#6-implementation-tasks), parts of [T7, T11, T17](spec.md#6-implementation-tasks) | Seed only | `V19` | — | Implemented, manual checks pending. Domain seed done by the Angular diary |
| [4. Log entries and the timeline](#phase-4-log-entries-and-the-timeline) | Log, list, filter and delete entries | Parts of [T11–T14, T17](spec.md#6-implementation-tasks) | No | — | **Starts** (append-only) | Implemented, manual checks pending |
| [5. Editing and history](#phase-5-editing-and-history) | Editable `data`, revisions, entry detail | [T3](spec.md#6-implementation-tasks), parts of [T6, T11, T14, T15](spec.md#6-implementation-tasks) | Yes | `V20` | Edits leave history | Implemented; manual checks automated in Playwright |
| [6. Responses and tags](#phase-6-responses-and-tags) | Responses, tag groups, status, outcomes, lessons | [T12](spec.md#6-implementation-tasks), parts of [T11, T13–T15](spec.md#6-implementation-tasks) | No | — | Full entry model, responses tracked | Implemented; manual checks automated in Playwright |
| [7. Screenshots](#phase-7-screenshots) | Attachments in the API and the UI | [T4, T5](spec.md#6-implementation-tasks), parts of [T6, T11, T13–T15](spec.md#6-implementation-tasks) | Yes | `V21` | Evidence | Implemented, in review; checks 1–3 automated in Playwright, check 4 pending ([next steps](#phase-7-status-and-next-steps)) |
| [8. People and rename](#phase-8-people-and-rename) | People pages with counts and lessons, renaming a person | [T2](spec.md#6-implementation-tasks), parts of [T11, T15, T17](spec.md#6-implementation-tasks) | Yes | — | Phase 1 complete | **Next** |

[Task coverage](#task-coverage) shows where each part of every spec task
lands, so nothing falls between phases.

## Rules for every phase

**Deployable means:**

- `./scripts/quality/quality-gate.sh` passes (85% of changed lines covered) and
  `./scripts/quality/security-scan.sh` is clean, locally and in CI.
- `./scripts/docker-run.sh` brings the whole stack up, and the phase's
  manual checks pass on it.
- The IMDB Angular app still works: its tests pass, and a post can be
  created and deleted on `http://localhost:${FRONTEND_PORT}`. (It has
  no edit screen; its PATCH contract is checked at the API, see
  [Phase 5](#phase-5-editing-and-history)'s check 3.)
  The paused Angular diary's tests still pass.
- `./scripts/k8s-verify-static.sh` still passes.
- The docs the phase changes are updated in the same PR (listed per
  phase).
- `./scripts/quality/e2e-diary-react.sh` passes.

**Every phase's UI** (from the
[look and feel plan §6](../diary-cya-ui-react-look-and-feel/plan.md#6-after-this-plan-rules-for-phases-58)):

- Playwright tests for the phase's new screens and flows, next to its
  Vitest tests, finding elements by role and label.
- New screens use the shared components in `src/shared/ui/` and the
  tokens. A new kind of component goes in `src/shared/ui/`, not in a
  screen's CSS, and screens never import React Aria Components
  directly.
- No serious or critical axe violations on a new screen.

**Across phases:**

- **Data written by one phase must load in every later one.** The
  entry schema ([§4.4](spec.md#44-entry-and-response-schemas)) is fixed
  at `schemaVersion: 1` from [Phase 4](#phase-4-log-entries-and-the-timeline),
  with every entry field. Later phases add the `response` kind, but
  never change or rename an entry field. The response schema is fixed
  the same way from [Phase 6](#phase-6-responses-and-tags), with
  `outcome` and `nextTime`, so later charts
  ([§4.11](spec.md#411-future-visualizing-incidents-and-responses)) can
  read every response ever logged.
- **Migrations are forward-only.** `V19`–`V21` are claimed by the
  diary, since it goes before quit-habit ([Q11](spec.md#q11)). `V19` is
  already applied (from the Angular diary). Rolling a
  phase back means reverting the PR's code; a migration that has run
  stays, and must be harmless to the code before it (new tables and a
  defaulted column are).
- **Tick a spec task in [spec.md](spec.md#6-implementation-tasks) only
  when its last part lands.** Split tasks name their phases in
  [Task coverage](#task-coverage).
- **No real entries before [Phase 4](#phase-4-log-entries-and-the-timeline)
  ships**, and not until its [real-use checkpoint](#real-use-checkpoint)
  passes.

---

### Phase 1: Localhost-only stack

**Goal:** close the LAN to the API, Postgres and Grafana for the whole
stack ([N1](spec.md#2-requirements-traceability),
[§4.8](spec.md#48-running-it-safely-with-real-data)). Useful on its own,
since Postgres is published today on every interface with a committed
password.

**Changes**

- `docker-compose.yml`: every published port becomes
  `"${BIND_ADDRESS:-127.0.0.1}:<host port>:<container port>"`
  (`postgres`, `posts`, `frontend`, `prometheus`, `grafana`).
- `.env.example`: `BIND_ADDRESS`, with a note that `0.0.0.0` restores
  LAN access.
- `SECURITY-CONSIDERATIONS.md`: record the LAN exposure and the fix
  (the LAN part of [T6](spec.md#6-implementation-tasks)).
- Root `README.md`: mention `BIND_ADDRESS` where ports are described.

**Automated tests**

- `docker compose config` renders, and every `published` port has
  `host_ip: 127.0.0.1`.
- `bash -n` on any script touched.

**Manual checks**

1. `./scripts/docker-run.sh`, then open the Angular app, the API's
   Swagger UI and Grafana on `localhost`. All work.
2. From another device on the same network, the laptop's LAN IP on
   `API_PORT`, `POSTGRES_PORT` and `GRAFANA_PORT` refuses the
   connection.
3. Prometheus still shows the `posts` target as up (container-to-container
   traffic is unaffected).
4. With `BIND_ADDRESS=0.0.0.0` in `.env`, step 2 connects again. Set it
   back.

**Done when:** no port is reachable from the LAN by default.

---

### Phase 2: Backups and wipe guard

**Goal:** a dev wipe can't destroy real data, and a backup can be
restored exactly ([N2](spec.md#2-requirements-traceability),
[Q5](spec.md#q5), [Q6](spec.md#q6)). This lands before any diary data exists.

**Changes**

- `scripts/db-backup.sh` and `scripts/db-restore.sh`, as in
  [§4.8](spec.md#48-running-it-safely-with-real-data):
  `pg_dump -Fc` into `BACKUP_DIR`, mode `600`, newest 10 kept; restore
  asks for confirmation.
- `scripts/lib-db.sh` with the guard, called from
  `docker-shutdown.sh --all` and `docker-hard-clean.sh` (so also
  `docker-clean-rebuild.sh`). Both take `--force`.
- The guard counts posts by joining `domain` on `name = 'diary/cya'`,
  so it reads 0 while the domain doesn't exist yet, and behaves as
  today.
- `.env.example`: `BACKUP_DIR`.
- Root `README.md` and root `CLAUDE.md` script list: the new scripts and
  `--force`.

**Automated tests**

- `bash -n` on every new and changed script; `--help` works on each.

**Manual checks**

1. Seed IMDB data, run `db-backup.sh`, check the file is in `BACKUP_DIR`
   with mode `600`.
2. Run it 11 times: only the newest 10 remain.
3. `docker-shutdown.sh --all` wipes as before (no diary posts yet, so no
   backup, no prompt change).
4. With Postgres stopped, `docker-shutdown.sh --all` refuses; with
   `--force` it proceeds.
5. Restore the backup from step 1 after a wipe: post counts and a few
   posts' `created_at` match what they were.

The guard's "diary posts exist" path can't be checked until
[Phase 4](#phase-4-log-entries-and-the-timeline), which re-runs it.

**Done when:** a backup restores exactly, and a wipe with Postgres down
needs `--force`.

---

### Phase 3: Domain, scaffold and login

**Goal:** the diary app runs in the stack, and a user can log in to the
`diary/cya` domain. Nothing to record yet.

**Changes, posts**

- `V19__seed_diary_cya_domain.sql`: domain `diary/cya`, display name
  `CYA Diary`, categories `work`, `family`, `friends`, `other`
  ([T1](spec.md#6-implementation-tasks), [§4.3](spec.md#43-domain-mapping)).

**Changes, running it**

- The diary parts of [T7](spec.md#6-implementation-tasks):
  `diary-ui-react` compose service on `DIARY_REACT_UI_PORT` (default
  4300, [Q9](spec.md#q9)) behind `BIND_ADDRESS`; `DIARY_REACT_UI_PORT`
  in `.env.example`; this UI's origin added to `APP_CORS_ALLOWED_ORIGINS`;
  the port in `docker-precheck.sh` and the printed URLs; a `diary-react`
  target in `docker-reload.sh`, and the service in its all-services list.

**Changes, diary UI**

- Scaffold `frontend/diary-cya-ui-react` with the
  [Q10](spec.md#q10) stack: React, strict TypeScript, Vite, React
  Router, Vitest, React Testing Library, plain `fetch`, CSS modules
  ([T10](spec.md#6-implementation-tasks)).
- Dockerfile: Node build stage, then the unprivileged nginx image, as
  in the Angular diary's
  ([§4.8](spec.md#48-running-it-safely-with-real-data)). An entrypoint
  writes `/config.json` from `API_BASE_URL`.
- API layer, first part ([T11](spec.md#6-implementation-tasks)): the
  request helper (`X-Domain: diary/cya`, `X-User-Id`, `ProblemDetail`
  to message), config loading, and users.
- Log in screen: find by username or register, user kept in
  `localStorage`. An empty timeline page as home.

**Changes, quality and docs**

- Quality tooling for the repo's first React app
  ([T16](spec.md#6-implementation-tasks)):
  `scripts/quality/quality-gate.sh` gets a `gate_react` function and
  the component `diary-ui-react`, with Vitest coverage as Cobertura; its
  path goes in `touched_components` (`scripts/quality/lib-tools.sh`);
  `.github/workflows/quality.yml` gets `npm ci` and tests for the new
  app, with its lockfile in the npm cache paths; the lockfile goes in
  `security-scan.sh`'s `MANIFESTS`; `mutation-report.sh` runs Stryker on
  it.
- App `CLAUDE.md`, a first app `README.md`, root `CLAUDE.md` component
  table and "What this is", and the new `.claude/rules/` file for
  rendering user content in the React apps (parts of
  [T17](spec.md#6-implementation-tasks)). The rule lands before any
  screen renders user text.

**Automated tests**

- posts, Testcontainers: `V19` applies after `V18` and its rows exist.
- UI: config loading; the request helper sends `X-Domain` and
  `X-User-Id`, maps a `ProblemDetail`; the app renders the login
  screen; login and register paths.
- `docker compose config` renders; precheck checks port 4300.

**Manual checks**

1. `./scripts/docker-run.sh`. The React diary is on
   `http://localhost:4300`, the IMDB Angular app still on 4200 and the
   Angular diary on 4301.
2. Register a user in the diary. In dev tools, requests carry
   `X-Domain: diary/cya`.
3. Both Angular apps' calls still pass CORS.
4. `./scripts/docker-reload.sh diary-react` rebuilds only the React
   diary.
5. A trial run of `quality-gate.sh` that touches only the React diary
   gates `diary-ui-react`.

**Done when:** both UIs run side by side and the gate covers the new
app.

---

### Phase 4: Log entries and the timeline

**Goal:** log an incident in seconds and find it again
([R1–R4](spec.md#2-requirements-traceability),
[A1–A5](spec.md#81-suggestions)). Entries are append-only in this phase:
no editing (it would leave no history until
[Phase 5](#phase-5-editing-and-history)), but soft delete with a warning
([Q4](spec.md#q4)) is the way to fix a mistake.

**Changes, diary UI**

- `diary-schema.ts`, entry part ([T12](spec.md#6-implementation-tasks)),
  with `timeline.ts` and `slug.ts`: copied from the Angular diary's
  `src/app/diary/` with their tests ([Q22](spec.md#q22)). They already
  parse and serialize every entry field in
  [§4.4](spec.md#44-entry-and-response-schemas) at `schemaVersion: 1`,
  categories, settings, sources, severity 1 to 5. Unknown kinds are
  ignored, so later responses won't break this version.
- API layer: resources (list every page, search, create), posts (create,
  list every page by user, delete). As in the Angular diary, the person
  picker searches the people already loaded rather than calling
  `GET /resources?search=`: every person is loaded for the timeline's
  filters anyway.
- Log entry screen ([T14](spec.md#6-implementation-tasks), without
  screenshots or "My response"): quick capture with the three required
  fields; the "What happened" and "Effect on me" groups; person picker
  with inline add and the `-2`, `-3` slug retry; `occurredAt` defaulting
  to now.
- Timeline ([T13](spec.md#6-implementation-tasks), without tag, status
  and evidence): newest first by `occurredAt`; person, setting,
  categories, severity; "logged N days later"; "needs details";
  filters by person, context, category and date range; text search;
  delete with the warning.
- App `README.md`: the "Using it for real" checklist
  ([A16](spec.md#81-suggestions)) and backup and restore steps.

No `posts` changes.

**Automated tests**

- Schema: round trip; unknown `kind` ignored; missing optional fields;
  unknown `schemaVersion` handled; out-of-range severity rejected.
- API layer: paging loads every page.
- Forms: saves with only the three required fields; a slug conflict
  retries with a suffix.
- Timeline: filters combine; "logged N days later" only for a gap of a
  day or more; "needs details" badge; an entry containing `<script>`
  renders as text.

**Manual checks**

1. Log an entry with only the required fields, then a full one
   back-dated two days. Both appear, the second with "logged 2 days
   later".
2. Every screen at phone width.
3. Delete an entry: the warning appears, the entry leaves the timeline.
4. Re-run [Phase 2](#phase-2-backups-and-wipe-guard)'s guard with diary
   posts present: `docker-shutdown.sh --all` backs up first, then wipes.
   Restore, and every entry's recorded-at time matches.

#### Real-use checkpoint

Start logging real incidents only when all of these hold:

- [ ] [Phase 1](#phase-1-localhost-only-stack) and
      [Phase 2](#phase-2-backups-and-wipe-guard) are merged, and their
      checks pass on this laptop.
- [ ] Step 4 above passes.
- [ ] The README checklist is done: personal device, FileVault on,
      `POSTGRES_PASSWORD` set in `.env` before the volume was created
      (or the volume recreated after setting it), `BACKUP_DIR` outside
      the repo.
- [ ] Test data is cleared. People belong to the whole `diary/cya`
      domain, not to a user, so test people from either diary would show
      in the real person picker. Wipe with `docker-shutdown.sh --all`
      (it backs up first) and reseed the IMDB data if wanted. No real
      entries existed on 2026-12-08 ([Q22](spec.md#q22)).

Until [Phase 7](#phase-7-screenshots), keep screenshots in a private
folder and attach them then. Their upload time will be later than the
entry's, which the UI shows honestly.

**Done when:** an entry can be logged, found by filter, and survives a
wipe and restore.

---

### Phase 5: Editing and history

**Goal:** entries can be edited and every edit leaves the old version
behind ([N3](spec.md#2-requirements-traceability),
[§4.6](spec.md#46-editable-data-and-revision-history)).

**Changes, posts** ([T3](spec.md#6-implementation-tasks))

- `V20__create_post_revision_table.sql`: `post_revision`, and
  `post.revision INTEGER NOT NULL DEFAULT 1`.
- `PostUpdateRequest.data` (`null` keeps, `{}` clears, replaces whole);
  revisions recorded in `PostService.update` only when something
  changes; `revision` on `PostResponse`; `GET /posts/{postId}/revisions`;
  the 32 KB `data` cap on create and PATCH.
- Docs: `backend/posts/docs/architecture.md`
  [REST surface](../../../backend/posts/docs/architecture.md#5-rest-api-surface)
  and data model, and `design-spec.md` tables and ER diagram (the
  revisions part of [T6](spec.md#6-implementation-tasks)).

**Changes, diary UI**

- API layer: PATCH with `bodyText` and `data`, revisions.
- Edit mode on the entry form.
- Entry detail ([T15](spec.md#6-implementation-tasks), without
  responses and screenshots): every field, recorded-at next to
  occurred-at, and a History list of earlier versions showing what
  changed.

**Automated tests**

- posts: every [T3](spec.md#6-implementation-tasks) test, including the
  Angular-style PATCH (`userId`, `bodyText`) and 404 for another
  domain's post. Testcontainers: `V20` applies; PATCH and revisions end
  to end.
- UI: history lists earlier versions; an edit sends the whole `data`.

**Manual checks**, each now a Playwright test in
`frontend/diary-cya-ui-react/e2e/` (added in Phase 6):

1. Edit an entry twice. History shows two earlier versions, newest
   first, with what changed. `log-entry.e2e.ts`: "two edits through
   the form leave two earlier versions, newest first".
2. Save without changing anything: no new version. `log-entry.e2e.ts`:
   "saving an edit without changes records no new version".
3. Edit a post in the IMDB Angular app: still works, and its `data` is
   kept. The IMDB app has no edit screen, so this is checked at the
   API: `imdb-compat.e2e.ts` sends the PATCH an older client sends
   (`userId`, `bodyText`, no `data`) to an `imdb/bigotry` post, and
   finds its `data` kept and one revision recorded.
4. Entries logged in [Phase 4](#phase-4-log-entries-and-the-timeline)
   open and edit normally (they start at revision 1).
   `log-entry.e2e.ts`: "an entry saved before editing existed opens and
   edits normally", with only the data fields Phase 4 required.

**Done when:** no edit can be made without leaving the earlier version.

**Implementation notes (2026-12-22)**

Choices the spec left open, made while building this phase:

- `{}` is stored as given, an empty object, rather than turned into
  `null`. A post whose `data` was `null` and is edited to `{}` records a
  revision, since the stored value changed.
- `GET /posts/{postId}/revisions` returns a plain list, not a page, like
  `GET /posts/{postId}/flags`: a post has few revisions.
- The 32 KB cap is a Bean Validation constraint, `@PostDataSize`, on the
  `data` of every post request DTO, so it's a 400 with a per-field error
  like the other checks.
- Two edits racing on the same post: the second fails with a 409 from
  `UNIQUE (post_id, revision_number)`. The diary doesn't send the
  revision it edited, so it can't warn that another tab saved first.
- Routes: `/entries/:id` (detail) and `/entries/:id/edit`. Each timeline
  card links to its entry and shows "edited" once it has history.
- The entry form is one `EntryEditor` component for logging and editing.
  When editing, the person can't change ([§4.3](spec.md#43-domain-mapping))
  and the sections that have values start open.
- An edit sends the whole `data`, rebuilt from the form. A "when" the
  user didn't touch keeps its saved string, since the minute-precision
  input can't hold seconds or a `Z` offset, and re-serializing it would
  record an edit nobody made.
- History compares each earlier version with the one that replaced it,
  field by field, as the detail page shows them, with "Before" and
  "After" values. A version this app can't read shows its text only.
  An edit that changed only something the app doesn't show (an unknown
  field, say) says so.
- `diary/entry-fields.ts` and `diary/history.ts` are new, not copied:
  the Angular diary never reached editing. They're plain TypeScript, like
  the rest of `diary/`.

---

### Phase 6: Responses and tags

**Goal:** log my own actions and reactions to an incident, tagged and
grouped, and track how each one went so I respond better next time
([R7, R9](spec.md#2-requirements-traceability),
[D5–D8](spec.md#decisions-already-made-by-the-user-2026-11-23),
[Q19](spec.md#q19), [A7](spec.md#81-suggestions)). Replies and their
revisions already exist in `posts`, so this phase is UI only.

**Changes, diary UI**

- `diary-schema.ts`, response part: the `response` kind, tag
  normalization, the starter tags with their groups, `tagGroups`, and
  the reflection fields `outcome` and `nextTime`
  ([§4.4](spec.md#44-entry-and-response-schemas)). Groups come only from
  the tags that use them; there is no group management
  ([Q20](spec.md#q20)).
- API layer: replies (create, list).
- Entry detail: responses with tags, status, `reportedTo`, outcome and
  "next time"; "Add response"; edit a response, with its own history,
  which is how an outcome known only later gets added.
- Log entry: the "My response" group, saved as the first response, with
  a retry that keeps the entry if that save fails. The Lessons panel:
  once a person is picked, the newest five outcomes and "next time"
  notes from responses to earlier entries where they were primary or
  involved.
- Tag picker: each group shown apart; adding a tag asks for its group
  (built-in, existing, or new); a reused tag suggests its last group.
  Chips show their group's color, a + or − for positive and negative,
  and the group's name in the tooltip and accessible label.
- Timeline: status, response tags, and filters for tag, outcome and
  status.

**Automated tests**

- Schema: every tag test in [T12](spec.md#6-implementation-tasks)
  (normalizing "Hard work!" to `hard-work`, duplicates, 32 characters,
  10 per response, starter groups, `tagGroups` round trip); an unknown
  `outcome` and a `nextTime` over 1,000 characters are rejected.
- Entry status comes from the latest response that has one, by
  `occurredAt`, else `open`.
- The tag picker and chip tests in [T15](spec.md#6-implementation-tasks);
  adding an outcome to an existing response records a revision; "My
  response" saved as the first response; the Lessons panel shows the
  newest five for the picked person and nothing for a new one; the tag
  and outcome filters combine with the others.

**Manual checks**, each a Playwright test in
`frontend/diary-cya-ui-react/e2e/responses.e2e.ts`:

1. Add three responses to an entry: one tagged `anger`, one with a new
   tag in a new group, one with status `reported`. The timeline shows
   `reported` and the three tags in their groups' colors. "three
   responses: the timeline shows the status and each tag in its
   group's color" (it compares the chips' computed colors).
2. Edit a response; its History shows the earlier version.
3. Use the new tag again: the picker suggests the group it was saved
   with. "a tag used before suggests the group it was saved with".
4. A day later, edit the `anger` response to add outcome `made-worse`
   and a "next time" note. History shows the version without them.
   Checks 2 and 4 are one test, "adding an outcome and a note to a
   response keeps the version without them", which edits straight
   away: a test can't wait a day, and the server sets the times.
5. Log a new entry about the same person: the Lessons panel shows that
   note and outcome. "logging a new entry about the same person shows
   earlier lessons", which also checks a person with none shows no
   panel.

**Done when:** every response field in
[§4.4](spec.md#44-entry-and-response-schemas) can be logged, edited and
filtered on, and past lessons show when logging a new incident.

**Implementation notes (2026-12-24)**

Choices the spec left open, made while building this phase:

- **"My response" takes the entry's "when".** Logged with the incident,
  it most likely happened then; editing the response can change it. The
  other choice was "now", the default for "Add response". It holds text
  and tags only, as [§4.7](spec.md#47-frontend) lists; status, outcome
  and "next time" are on the entry's page.
- **No replies list call.** `GET /users/{id}/posts` already returns
  replies, so the diary loads responses with entries. The API layer
  adds only `createReply`.
- **Tags:** besides [§4.4](spec.md#44-entry-and-response-schemas)'s
  rules, runs of hyphens become one, a leading or trailing hyphen is
  dropped, and letters include non-ASCII ones (`café`). A tag over 32
  characters is cut, not refused. An eleventh tag is refused on save,
  and the picker won't offer one.
- **Groups:** a starter tag always keeps its own group, whatever
  `tagGroups` says. An added tag saved without a group, which only data
  written outside the picker can be, reads as `neutral`. An added
  group's color is one of six, picked from its name, so two added
  groups can share a color; their names tell them apart.
- **The picker** shows every group with tags to offer: the starter tags,
  tags used before (in the group they were last saved with) and the
  response's own. A typed tag that was used before preselects its last
  group, which can be changed. "Last" is by when the response was last
  saved.
- **Status:** the timeline shows a status badge only when it isn't
  `open`, so cards without responses stay quiet; the status filter
  still offers Open. A tie in `occurredAt` goes to the later post.
- **Lessons panel:** on the log page only (not when editing), and
  absent when the person has none. It says "The newest 5 of N" when
  there are more; the link to the rest waits for
  [Phase 8](#phase-8-people-and-rename)'s People pages.
- **Routes:** `/entries/:id/responses/new` and
  `/entries/:id/responses/:responseId/edit`. Responses list oldest
  first on the entry, so they read as the incident's story. Each edited
  response's history loads with the page and shows folded.
- **The unreadable count** now counts responses too: "N entries or
  responses couldn't be read".

---

### Phase 7: Screenshots

**Goal:** attach screenshots as evidence, stored byte for byte with
their SHA-256 ([R5, N3](spec.md#2-requirements-traceability),
[§4.5](spec.md#45-attachments), [Q3](spec.md#q3)).

**Changes, posts** ([T4, T5](spec.md#6-implementation-tasks))

- `V21__create_post_attachment_table.sql`, the `PostAttachment` entity,
  and a repository with a metadata projection that never loads
  `content`.
- `AttachmentService` and `AttachmentController`: the five endpoints,
  magic-byte allowlist (PNG, JPEG, WebP), 10 MB and 10 per post, author
  check, soft delete, download headers.
- Multipart limits in `application.yml`; `MaxUploadSizeExceededException`
  to a 413 in `GlobalExceptionHandler`.
- Docs: the attachments part of [T6](spec.md#6-implementation-tasks),
  and the upload review in `SECURITY-CONSIDERATIONS.md`.

**Changes, diary UI**

- API layer: upload (multipart), list, list by user, fetch to a blob
  URL that's revoked on unmount, delete.
- Entry form and "Add response": file picker, drag and drop, and paste
  ([A6](spec.md#81-suggestions)), with a retry that keeps the entry if an
  upload fails.
- Entry detail: screenshots with hash and upload time.
- Timeline: evidence count, and the "has evidence" filter.

**Automated tests**

- posts: every [T5](spec.md#6-implementation-tasks) test, and
  Testcontainers for `V21`, the byte-for-byte round trip and the
  projection.
- UI: multipart body built; blob URLs revoked; paste adds a screenshot;
  a failed upload offers a retry and keeps the entry.

**Manual checks**, the first three each a Playwright test in
`frontend/diary-cya-ui-react/e2e/screenshots.e2e.ts`:

1. Paste a screenshot (Ctrl+Shift+Cmd+4) into a new entry and save. The
   hash in the UI matches `shasum -a 256` of the original file. "a
   pasted screenshot is kept byte for byte: the hash shown is the
   file’s" pastes a generated PNG and compares the hash shown, and the
   downloaded copy's, with the file's.
2. An SVG and a renamed text file are refused; an 11th file is refused.
   Two tests: one in the UI (the picker refuses both, and a pasted 11th
   with ten attached), one at the API (415, 415, 409), since a client
   could skip the UI's check.
3. Downloading a screenshot shows `nosniff` and `no-store` in dev tools.
   "a screenshot is served with nosniff, no-store and its stored type"
   reads the headers of the response the browser gets.
4. Backup, wipe and restore: attachment hashes, revisions and
   recorded-at times all match (the full [T8](spec.md#6-implementation-tasks)
   round trip). Still manual: `db-backup.sh` and `db-restore.sh` work
   only on the real Compose project, not the throwaway one the
   Playwright tests use.

**Done when:** a screenshot can be attached, viewed, verified by hash,
and survives a restore.

**Implementation notes (2026-12-24)**

Choices the spec left open, made while building this phase:

- **Upload limits:** the multipart limits in `application.yml` are a
  12 MB ceiling, and the service enforces 10 MB once it has the body.
  At exactly the multipart limit Tomcat can reset the connection
  instead of answering, so a file just over 10 MB would get no 413.
  Uploads are held in memory, not written to a temp file.
- **Checked twice:** the UI checks the size, the count and the first
  bytes (PNG, JPEG, WebP) before upload, so a refusal names the file
  straight away. The API's check is the one that counts.
- **Where screenshots are added:** in the entry form (log and edit) and
  in "Add response" and editing a response. Not in "My response" on the
  log page; a screenshot of my response goes on it once it's saved.
  Paste works anywhere on the page, as long as the clipboard holds
  files, so pasting text into a field still pastes text.
- **Uploads come after the save,** one at a time, stopping at the first
  failure. The entry or response stays saved, and a retry uploads only
  the screenshots not attached yet.
- **Remove:** each screenshot has a Remove button behind a confirm
  dialog, which soft-deletes it (`DELETE /attachments/{id}`); the bytes
  and hash stay in the database. Only the uploader can remove one.
- **Evidence:** the timeline's count and its "With screenshots" filter
  count the entry's screenshots and its responses' together.
- **Order:** screenshots list oldest first, like responses.

#### Phase 7 status and next steps

**Status (2026-12-26):** built and tested on branch
`react-diary-phase-7-screenshots`, in
[PR #47](https://github.com/jmejorada1/my-fun-projects/pull/47). Every
CI check passes (coverage gate, Playwright, hook tests, security scan).
Not merged. The real stack still runs the Phase 6 API, so its database
has no `post_attachment` table yet. Check 4 hasn't been done.

**Next steps**, in order, from the repo root:

1. Merge PR #47.
2. Deploy to the real stack, on `main`: back up, then rebuild the posts
   API (Flyway applies `V21`) and the diary. The diary should load with
   every entry as before.

   ```bash
   ./scripts/db-backup.sh
   ./scripts/docker-reload.sh backend
   ./scripts/docker-reload.sh diary-react
   ```

3. Check 4, the backup round trip. First make sure the diary has at
   least one screenshot and one edited entry or response, so there are
   hashes and revisions to compare. Then take a snapshot of every post's
   revision and recorded time, every revision, and every attachment's
   hash and size, in every domain, since a restore replaces them all:

   ```bash
   snapshot() {
     docker compose exec -T postgres psql -U postgres -d posts-db -XtA -c "
       SELECT 'post', id, revision, created_at FROM posts.post
       UNION ALL SELECT 'revision', post_id, revision_number, created_at FROM posts.post_revision
       UNION ALL SELECT 'attachment ' || sha256, post_id, size_bytes, created_at FROM posts.post_attachment
       ORDER BY 1, 2, 3"
   }
   snapshot > ~/before.txt
   ./scripts/db-backup.sh                 # note the file it writes
   ./scripts/docker-shutdown.sh --all     # the wipe; it backs up first too
   ./scripts/docker-run.sh
   ./scripts/db-restore.sh <that file>
   snapshot > ~/after.txt
   diff ~/before.txt ~/after.txt          # prints nothing when they match
   ```

   Keep the snapshots outside the repo: it's public, and they describe
   real data. Then open an entry with a screenshot: the image shows,
   with the same hash. Mark check 4 done in the
   [overview](#phase-overview), and delete the snapshots.
4. Start [Phase 8](#phase-8-people-and-rename).

**Optional follow-up:** the axe screen checks can flag contrast on a
dark screen when they run while buttons are still fading from the light
colors (a 120 ms transition). It happened once, on "entry detail, with
history" at desktop width. Waiting for transitions to end before axe
runs, or turning them off for reduced motion and emulating that in the
tests, would stop it.

---

### Phase 8: People and rename

**Goal:** see everything about one person, and fix a mistyped name
([R1](spec.md#2-requirements-traceability), [Q2](spec.md#q2)). Completes
Phase 1 of the spec.

**Changes, posts** ([T2](spec.md#6-implementation-tasks))

- `PATCH /resources/{id}`: `displayName` only, `@NotBlank`, up to 512,
  scoped to the domain. Docs: REST surface.

**Changes, diary UI**

- API layer: rename a resource.
- People page ([T15](spec.md#6-implementation-tasks)): grouped by
  context; each person's page lists the entries they appear in (as
  primary, involved, witness or source) and counts by category,
  severity, my response tags and outcomes over time, plus a Lessons
  section with every "next time" note from entries where they're
  primary or involved. The counting is plain TypeScript with no React,
  so a later mobile client
  ([§4.10](spec.md#410-future-mobile-client)) and the later charts
  ([§4.11](spec.md#411-future-visualizing-incidents-and-responses)) can
  reuse it.
- Rename from the person's page.
- Docs, the rest of [T17](spec.md#6-implementation-tasks): root
  `README.md` and
  [`OVERALL-ARCHITECTURE.md`](../../../OVERALL-ARCHITECTURE.md#2-container-topology)
  (the diary UI service and the new `posts` features).

**Automated tests**

- posts: renames; blank or over 512 characters is 400; another domain's
  resource is 404.
- UI: a person's page includes entries where they're involved, a
  witness or the source; counts my response tags and outcomes; lists
  lessons only from entries where they're primary or involved.

**Manual checks**

1. Rename a person: the new name shows on every entry, and existing
   entries are untouched (they hold the ID).
2. A person who is only a witness on one entry lists that entry.
3. Every screen at phone width.

**Done when:** every [T1–T17](spec.md#6-implementation-tasks) box in the
spec is ticked.

---

## Task coverage

Where each part of every spec task lands.

| Spec task | Phases |
|---|---|
| [T1](spec.md#6-implementation-tasks) Domain seed | [3](#phase-3-domain-scaffold-and-login) |
| [T2](spec.md#6-implementation-tasks) Rename a resource | [8](#phase-8-people-and-rename) |
| [T3](spec.md#6-implementation-tasks) Editable `data`, revisions | [5](#phase-5-editing-and-history) |
| [T4, T5](spec.md#6-implementation-tasks) Attachments | [7](#phase-7-screenshots) |
| [T6](spec.md#6-implementation-tasks) posts and security docs | LAN exposure [1](#phase-1-localhost-only-stack); revisions [5](#phase-5-editing-and-history); attachments and upload review [7](#phase-7-screenshots); rename [8](#phase-8-people-and-rename) |
| [T7](spec.md#6-implementation-tasks) Compose, `.env`, CORS, precheck | `BIND_ADDRESS` [1](#phase-1-localhost-only-stack); `BACKUP_DIR` [2](#phase-2-backups-and-wipe-guard); `diary-ui-react`, `DIARY_REACT_UI_PORT`, CORS, precheck [3](#phase-3-domain-scaffold-and-login) |
| [T8, T9](spec.md#6-implementation-tasks) Backups, wipe guard | [2](#phase-2-backups-and-wipe-guard); re-checked with diary data in [4](#phase-4-log-entries-and-the-timeline) and [7](#phase-7-screenshots) |
| [T10](spec.md#6-implementation-tasks) Scaffold | [3](#phase-3-domain-scaffold-and-login) |
| [T11](spec.md#6-implementation-tasks) API layer | helper, users [3](#phase-3-domain-scaffold-and-login); resources, posts [4](#phase-4-log-entries-and-the-timeline); PATCH, revisions [5](#phase-5-editing-and-history); replies [6](#phase-6-responses-and-tags); attachments [7](#phase-7-screenshots); rename [8](#phase-8-people-and-rename) |
| [T12](spec.md#6-implementation-tasks) `diary-schema.ts` | entry [4](#phase-4-log-entries-and-the-timeline); response and tags [6](#phase-6-responses-and-tags) |
| [T13](spec.md#6-implementation-tasks) Login, Timeline | login [3](#phase-3-domain-scaffold-and-login); timeline [4](#phase-4-log-entries-and-the-timeline); tag, outcome and status [6](#phase-6-responses-and-tags); evidence [7](#phase-7-screenshots) |
| [T14](spec.md#6-implementation-tasks) Log and edit entry | create [4](#phase-4-log-entries-and-the-timeline); edit [5](#phase-5-editing-and-history); "My response", Lessons panel [6](#phase-6-responses-and-tags); screenshots [7](#phase-7-screenshots) |
| [T15](spec.md#6-implementation-tasks) Entry detail, People | detail and history [5](#phase-5-editing-and-history); responses, tags and reflections [6](#phase-6-responses-and-tags); screenshots [7](#phase-7-screenshots); People, with outcomes and lessons [8](#phase-8-people-and-rename) |
| [T16](spec.md#6-implementation-tasks) Quality gate, CI | [3](#phase-3-domain-scaffold-and-login) |
| [T17](spec.md#6-implementation-tasks) Docs | app `CLAUDE.md`, root `CLAUDE.md`, `.claude/rules/` [3](#phase-3-domain-scaffold-and-login); README checklist and backups [4](#phase-4-log-entries-and-the-timeline); root `README.md`, `OVERALL-ARCHITECTURE.md` [8](#phase-8-people-and-rename) |

## After Phase 1

### Visualizing incidents and responses

Designed in
[§4.11](spec.md#411-future-visualizing-incidents-and-responses), with no
phase yet ([D9](spec.md#decisions-already-made-by-the-user-2026-11-23)).
It needs no new data: [Phase 6](#phase-6-responses-and-tags) and
[Phase 8](#phase-8-people-and-rename) store and count everything the
views use. It gets its own plan once its open points (first views, the
"in the moment" cut-off, a chart library) are settled.

### The LLM summary

The spec's Phase 2 ([§4.9](spec.md#49-phase-2-llm-summary-design-only),
[T18–T21](spec.md#6-implementation-tasks)) gets its own plan once
Phase 1 here is done. Two notes for it:

- [Q13](spec.md#q13) (where the LLM call lives) is unanswered, so its
  default applies: `POST /summaries` in `posts`. Confirm it before
  planning.
- Per [Q16](spec.md#q16)'s answer, the summary starts as one request
  that waits, but must be easy to make asynchronous later. Keep the work
  in a service that takes a slice and returns a stored summary, with the
  controller as a thin synchronous wrapper. A later job endpoint with
  polling, Server-Sent Events or a WebSocket then calls the same
  service, and the stored summary ([Q15](spec.md#q15)) is what a job
  would hand back.
- The consent screen gets a second unticked checkbox, for reflections
  (`outcome`, `nextTime`), next to the one for tags
  ([D10](spec.md#decisions-already-made-by-the-user-2026-11-23)).
