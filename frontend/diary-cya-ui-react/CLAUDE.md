# CLAUDE.md — CYA diary (React)

The main diary UI: a private record of incidents with people and how I
responded, on the posts API under the `diary/cya` domain. Built in
phases: [spec](../../docs/specs/diary-cya-ui-react/spec.md),
[implementation plan](../../docs/specs/diary-cya-ui-react/implementation-plan.md).
Read both before adding a feature; the plan says which phase owns it.
Phase 8 is next. The
[look and feel and Playwright plan](../../docs/specs/diary-cya-ui-react-look-and-feel/plan.md),
done between Phases 4 and 5, set the shared components and the
Playwright rules every phase follows.
The repo's first React app.

## Commands

```bash
npm ci
npm run dev                  # http://localhost:4300, API on :8080
npm run build                # tsc -b, then vite build into dist/
npx vitest run [file]        # tests once; `npm test` watches
npm run test:coverage        # what the quality gate runs (Cobertura in coverage/)
npx prettier --check .
npx playwright install chromium   # once, for the Playwright tests
```

Playwright runs through `../../scripts/quality/e2e-diary-react.sh [--keep]
[playwright args]` from the repo root. It starts a throwaway Compose project
(`my-fun-projects-e2e`: UI 14300, API 18080, its own volume), runs
`playwright test`, and removes the stack. Reports and screenshots go in
`e2e-output/`.

In the Docker stack the app is the `diary-ui-react` service on
`DIARY_REACT_UI_PORT` (4300); `./scripts/docker-reload.sh diary-react`
rebuilds just this app. The quality gate component is `diary-ui-react`.

## Stack

Spec [Q10](../../docs/specs/diary-cya-ui-react/spec.md#q10): React 19 with
strict TypeScript 7, Vite, React Router (declarative `<Routes>`), Vitest
with React Testing Library, plain `fetch`, CSS modules. No state library.
[React Aria Components](https://react-spectrum.adobe.com/react-aria/)
gives the dialog and the person picker their behavior, styled with our
own CSS modules (look and feel plan
[§4.4](../../docs/specs/diary-cya-ui-react-look-and-feel/plan.md#44-u2-results)).
Only `src/shared/ui/` and `PersonPicker.tsx` import it, so it can be
swapped by rewriting those. TypeScript 7 has no JS API, so tools that need
one can't load it; that's why `stryker.config.mjs` points `tsconfigFile` at
a missing file.

## Code style

- Function components and hooks. Keep components to view state and
  events; anything that isn't about rendering goes in a plain `.ts`
  module.
- `erasableSyntaxOnly` is on: no enums, namespaces or constructor
  parameter properties.
- CSS modules next to each component (`Name.module.css`). The tokens
  (color for light and dark, type, spacing, radius, shadow) and the base
  and `:focus-visible` styles live in `src/index.css`; the one
  breakpoint is `max-width: 40rem`. Use a token, never a raw color or
  size.
- Build screens from `src/shared/ui/`: `Button`, `Field` (label, hint
  and error, linked to the control by `aria-describedby`), `Notice`
  (screen and form messages: `error` is an alert, `info` a status),
  `Chip` and `ConfirmDialog`. `Card.module.css` and `Text.module.css`
  are styles, not components: `composes: card from …` onto your own
  element, or `className={text.muted}`. Don't copy their rules into a
  screen's CSS.
- Tests sit next to the code as `*.spec.ts(x)`. Stub `fetch` with
  `src/test/fetch.ts` rather than mocking the `api/` modules, so the
  request helper is exercised too. `src/test/setup.ts` logs out and
  clears `localStorage` after every test.
- Playwright tests are `e2e/*.e2e.ts` (a name Vitest doesn't pick up),
  one file per screen, each run at desktop and phone width. Find elements
  by role and label only, never by CSS class, so a restyle doesn't break
  them. Seed setup that isn't under test through `e2e/support/api.ts`.
  Every test gets its own user from the `api` fixture, and its people get
  a `uniqueName`, since people are shared by the whole domain.
- Never point Playwright at the real stack: test users and people would
  sit next to real ones. `e2e/support/env.ts` refuses the real stack's
  ports.

## Layout

- `core/`: `config.ts` (runtime API URL), `session.ts` (who is logged in,
  kept in `localStorage`; `useCurrentUser()` re-renders on login and
  logout), `http.ts` (`apiRequest`: adds `X-Domain: diary/cya`, and
  `X-User-Id` once someone is logged in; turns `ProblemDetail` errors
  into `AppHttpError`; `messageOf` picks the message to show; `apiBlob`
  does the same for a screenshot's bytes), `RequireAuth.tsx`, `diary.ts`
  (loads people, contexts, the user's posts and their screenshots, and
  turns posts into entries and responses) and `useDiary.ts` (the hook a
  screen uses to load the diary and add people or delete entries and
  screenshots; `responsesOf` groups the responses by entry,
  `attachmentsOf` the screenshots by post).
- `api/`: one module per posts resource. Only these call `apiRequest`
  or `apiBlob`, and only those two call `fetch` (besides `config.ts`).
  `page.ts` loads every page of a list endpoint.
- `features/`: one folder per screen; a screen's form logic sits next to
  it as a plain `.ts` module (`log-entry/entry-form.ts`). `log-entry/`
  holds both the log and edit pages, which share `EntryEditor`, and the
  Lessons panel; `entry-detail/` shows one entry, its responses and its
  history; `responses/` adds and edits a response. `shared/`:
  `AppShell` (the header and page container, a layout route around
  every screen behind login), the header, the person picker, the tag
  picker (`TagPicker`, its logic in `tag-picker.ts`), `TagChip` (a tag
  in its group's color, sign and name), `EntryFieldList` (the fields of
  an entry or a response, for cards and the detail page), the
  screenshot components (`ScreenshotPicker` to add them, its logic in
  `screenshot-picker.ts`; `ScreenshotList` to show, download and remove
  them; `ScreenshotRetry` and `screenshot-upload.ts` for uploads after a
  save; `useObjectUrl`, the only place a blob URL is made and revoked),
  and `ui/`.
- `test/`: fetch stubs and fixtures for specs.

`e2e/` (outside `src/`, type-checked by `tsconfig.e2e.json`): the
Playwright tests, with fixtures, API seeding and the per-screen checks
(no horizontal scroll, axe, screenshots) in `e2e/support/`.

`diary/` holds the diary logic copied from the Angular diary's
`src/app/diary/` with its tests (spec
[Q22](../../docs/specs/diary-cya-ui-react/spec.md#q22)), plus this app's
own `entry-fields.ts` and `response-fields.ts` (fields as display
text), `history.ts` (what each edit changed), `responses.ts` (status
and lessons), `tags.ts` (tag groups, their signs and colors) and
`screenshots.ts` (allowed types, limits, evidence counts). It stays plain
TypeScript with no React or browser APIs, so a later mobile client can
reuse it. If `schemaVersion` ever changes, change both apps in the same
PR.

## Real data

This app holds the real diary entries:

- Render user text only as JSX text. No `dangerouslySetInnerHTML`, no
  `href` or `src` built from user input
  ([`react-security.md`](../../.claude/rules/react-security.md)).
- Never add a mock-data loader for `diary/cya`: mock entries would sit
  next to real ones. Tests use fixtures.
- The image runs nginx as a non-root user. Keep it that way (spec §4.8).

## Runtime API URL

API modules go through `apiRequest`, which reads `getApiBaseUrl()`;
never hardcode a URL. At container start, `write-config.sh` (run by the
nginx image's entrypoint) writes `config.json` from `API_BASE_URL`, and
`main.tsx` awaits `loadApiConfig()` before the first render. In tests
and `npm run dev` there's no `config.json`, so the default
`http://localhost:8080` applies.
