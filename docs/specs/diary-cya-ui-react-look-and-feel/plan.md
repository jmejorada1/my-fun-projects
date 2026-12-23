# CYA Diary (React): Look and Feel, and Playwright Tests

**Date:** 2026-12-16  ·  **Status:** Draft. [Open questions](#7-open-questions) answered
2026-12-16  ·  **App:**
[`frontend/diary-cya-ui-react`](../../../frontend/diary-cya-ui-react)

The diary's [implementation plan](../diary-cya-ui-react/implementation-plan.md)
is paused after Phase 4 (PR #37). Before Phases 5–8 add more screens,
this plan does two things:

1. Adds Playwright tests for every screen that exists today, run in a
   real browser against a real `posts` API.
2. Picks a styling approach by trying it on real screens, then restyles
   the app with it.

The Playwright tests come first. They pin today's behavior, so the
restyle can change every line of markup and CSS and still prove nothing
broke. Phase 5 resumes once [U4](#u4-restyle-the-timeline-and-log-entry)
merges, under the [rules for later phases](#6-after-this-plan-rules-for-phases-58).

## 1. Goals

| ID | Goal |
|---|---|
| G1 | Playwright tests for login, the timeline and logging an entry, at desktop and phone width, against a throwaway stack that can never touch real diary data |
| G2 | Prove the styling approach on real screens against set criteria, not by reading docs: B first, C only if B falls short ([Q1](#q1)) |
| G3 | A consistent, calm look: design tokens, an app shell, shared components, focus styles, light and dark mode, every screen working at phone width ([spec §4.7](../diary-cya-ui-react/spec.md#47-frontend)) |
| G4 | Phases 5–8 build on both: each adds Playwright tests for its screens and uses the shared components |

**Not in scope:** feature changes, `posts` changes, the IMDB Angular app
and the paused Angular diary. PostHog (from `TODO.txt`) is out too: product
analytics on an app that holds real incidents is a privacy decision of
its own.

## 2. Where the UI is today

- Plain CSS modules, one per component, with seven color tokens in
  `src/index.css` and dark mode from `prefers-color-scheme`.
- Native elements styled globally (`button`, `input`, `select`,
  `textarea`). Native date inputs. The person picker is a text input
  with a hand-built list of matching buttons.
- Deleting asks through `window.confirm`.
- No spacing or type scale, no `:focus-visible` styles, no breakpoints.
- `.fieldError`, `.muted` and `.chip` are each redefined in up to five
  modules, so the same thing looks slightly different on each screen.

Screens: Login, Timeline (filters and `EntryCard`), Log entry (with
`PersonPicker`). Vitest and React Testing Library cover their logic in
jsdom. Nothing runs them in a real browser or against the real API.

## 3. Playwright design

### 3.1 Where the tests run: a throwaway stack

The tests need the real `posts` API: paging, the `X-Domain` header,
CORS, and the slug `409` retry all happen there. They must never run
against the real stack. People belong to the whole `diary/cya` domain,
so test people would show up in the real person picker, and test users
and entries would sit next to real ones.

So the tests get their own Compose project with its own volume and
ports:

- `scripts/quality/e2e-diary-react.sh [--keep] [playwright args]` runs
  `docker compose -p my-fun-projects-e2e up --build` with only
  `postgres`, `posts` and `diary-ui-react`, waits until the API answers
  for `diary/cya` (`posts` has no healthcheck, so `--wait` can't tell),
  runs Playwright, then `down -v`. `--keep` leaves the stack up for
  debugging.
- It sets `API_PORT=18080`, `DIARY_REACT_UI_PORT=14300` and
  `POSTGRES_PORT=15433` in the environment. Compose prefers the shell
  environment over `.env`, and the CORS origin and the UI's
  `API_BASE_URL` derive from those variables, so they stay consistent
  with no Compose changes.
- Guards: the project name is fixed in the script, and
  `e2e/support/env.ts` refuses a base URL or API URL on a port from the
  real stack (4300, 4301, 8080). The script removes any stack left by
  `--keep` before starting, so every run gets a fresh volume.
- It works while the real stack is up, since nothing is shared. If
  Docker Desktop isn't running, the script says so and stops.

`quality-gate.sh` doesn't run Playwright: it needs Docker, and its job is
line coverage. The two stay separate scripts.

### 3.2 Layout in the app

```
frontend/diary-cya-ui-react/
  playwright.config.ts
  tsconfig.e2e.json          # referenced from tsconfig.json, so `tsc -b` type-checks the tests
  e2e/
    support/                 # fixtures and helpers: login, API seeding, confirmDelete, axe
    login.e2e.ts
    log-entry.e2e.ts
    timeline.e2e.ts
    screens.e2e.ts           # per-screen checks: overflow, axe, screenshots (§3.4, §3.5)
  e2e-output/                # git-ignored: HTML report, failure traces, screenshots
```

- Files are `*.e2e.ts`, which Vitest's default `include` doesn't match,
  so `npm test` and the coverage numbers don't change.
- `@playwright/test` and `@axe-core/playwright` are dev dependencies; the
  lockfile is already in `security-scan.sh`'s `MANIFESTS`.
- Locators are roles and labels only (`getByRole`, `getByLabel`,
  `getByText`), no CSS classes. That's what lets the tests survive the
  restyle. A `data-testid` is a last resort, with a comment saying why.
- Behavior that the restyle will change sits behind one helper. Today
  `confirmDelete()` accepts the `window.confirm` dialog. If
  [Q6](#q6) replaces it with an in-app dialog, only that helper changes.

### 3.3 Test data

- Every test registers its own user (`e2e-<random>`) and gives its
  people a random suffix, so tests can run in parallel without seeing
  each other's data.
- Setup that isn't under test goes through Playwright's `request`
  fixture straight to the API (with `X-Domain` and `X-User-Id`), which
  is much faster than clicking. Entry `data` is built with the app's own
  `src/diary/diary-schema.ts`, which is plain TypeScript, so seeded
  entries are always valid for the schema the UI reads.

### 3.4 What the tests cover

Each test runs in two projects: **desktop** (Chromium, 1280×800) and
**phone** (Chromium, 390×844, touch). See [Q3](#q3) for WebKit.

| File | Cases |
|---|---|
| `login.e2e.ts` | An unknown username switches to registering; registering lands on the timeline. Log in as an existing user. Registering with an email that's taken shows the API's message. Field errors for a blank username and a bad email. Log out returns to login. `/entries/new` while logged out goes to login. |
| `log-entry.e2e.ts` | Save with only the three required fields. Save a full entry back-dated two days. Add a person inline from the picker. Two people whose names slug the same ("Jordan Lee", "Jordan-Lee") both save, the second as `-2`. Missing required fields show errors and nothing saves. |
| `timeline.e2e.ts` | Newest first by `occurredAt`. "Logged 2 days later" and "needs details" badges. Each filter (person, context, category, date range, text) and two combined; "Clear filters". Empty state. Delete: cancel keeps the entry, confirm removes it and it stays gone after reload. An entry with `<script>` in it renders as text and opens no dialog. An entry with unreadable `data` shows the "couldn't be read" notice. |
| `screens.e2e.ts` | Each screen, in light and dark: no horizontal scrolling, an axe scan (see below), and a screenshot. |

**Accessibility:** each screen gets an `@axe-core/playwright` scan. In
[U1](#u1-playwright-on-the-current-ui) it only reports, to record a
baseline. From [U3](#u3-design-foundation) on, each restyled screen must
have no `serious` or `critical` violations.

### 3.5 Screenshots

`screens.e2e.ts` saves full-page captures of each screen at desktop
and phone, in light and dark (`colorScheme`), with fixed seeded data.
They go to a git-ignored folder and to the CI artifact. They aren't
compared automatically ([Q5](#q5)); they're how the candidates in
[U2](#u2-styling-evaluation) and the restyle get reviewed.

### 3.6 CI

A new `e2e-diary-react` job in `.github/workflows/quality.yml`, on PRs
that touch `frontend/diary-cya-ui-react/`, `backend/posts/` or
`docker-compose.yml`: `npm ci`,
`npx playwright install --with-deps chromium`, the script above, and
the HTML report and screenshots uploaded as an artifact. Building the
`posts` image makes this the slowest job. Whether it's required is
[Q4](#q4).

## 4. Styling candidates

What the app needs, now and in Phases 5–8:

- **Now:** buttons, fields with errors, selects, a date range, cards,
  badges and chips, a notice, a confirm dialog, and the person picker,
  which is really a combobox with an "add new" option.
- **Phase 5:** a history list. **Phase 6:** a tag picker with groups,
  and chips in group colors with a label, so color is never the only
  signal ([spec §4.4](../diary-cya-ui-react/spec.md#44-entry-and-response-schemas)).
  **Phase 7:** a file picker with drag and drop and paste.
  **Later:** charts ([§4.11](../diary-cya-ui-react/spec.md#411-future-visualizing-incidents-and-responses)).

Spec [Q10](../diary-cya-ui-react/spec.md#q10) chose CSS modules and no
component library. Candidates B–D revisit that, and whatever is picked
should also answer quit-habit's
[Q14](../quit-habit-ui-react/spec.md#11-open-questions), since both
React apps should match.

| | A. Tokens + CSS modules | B. React Aria Components + CSS modules | C. Mantine | D. Tailwind + shadcn/ui |
|---|---|---|---|---|
| What it is | No library: a token file (spacing, type, color, radius, shadow) and hand-built components. [Open Props](https://open-props.style/) can supply the tokens | Adobe's unstyled, accessible components. We write all the CSS; components expose state as data attributes (`[data-focused]`, `[data-selected]`) to style | A styled component library with a theme. Its styles are CSS modules and CSS variables, not runtime CSS-in-JS | Utility classes, plus Radix-based components copied into the repo, which we then own |
| Combobox, dialog, date range | Build them (native `<dialog>` helps) | Included | Included | Included (copied in) |
| Tag picker, file drop, charts | Build them | Tag group and drop zone included; charts separate | Tags input and dropzone included; a charts package | Some components; charts separate |
| Look | Entirely ours, so only as good as our design work | Entirely ours, on solid behavior | Polished from day one; looks like Mantine until themed | Polished, and very common |
| Change to today's code | Smallest | Moderate: keeps the CSS modules, swaps the picker and dialog | Moderate: JSX uses Mantine components, a theme replaces most CSS | Largest: every CSS module becomes classes in JSX, and the app `CLAUDE.md` style rules change |
| Dependencies | None (or Open Props, CSS only) | One main package plus its date package | Several `@mantine/*` packages and a PostCSS preset | Tailwind and its Vite plugin, several Radix packages, `clsx`, `tailwind-merge`, `class-variance-authority` |
| Learning value | CSS fundamentals | Accessible component behavior | A full design system | The most widely used approach today |

**Not shortlisted:** MUI and Chakra (heavier, with a strong look of
their own, and runtime style injection makes a strict CSP harder),
Bootstrap, and classless CSS like Pico (quick, but no help with the
combobox or dialogs).

**Decision ([Q1](#q1)):** start with **B**. It keeps Q10's CSS modules
and the code style in the app `CLAUDE.md`. Its dependency footprint is
small for an app with real data. Accessibility is its main purpose, and
it has the combobox, dialog, date range, tag group and drop zone that
today's screens and Phases 6–7 need. The cost is that the look is ours
to design. If B falls short in [U2](#u2-styling-evaluation), **C** is
spiked next, since it gives a finished look with little design work.

Version numbers aren't pinned here. The spike uses the library's
current stable release and checks its React 19 and Vite support then.

### 4.1 How a spike is judged

A spike is a throwaway branch off U1 that restyles the Timeline,
`EntryCard` and Log entry with `PersonPicker`: the screens with the
hardest parts (the picker, the filters and the delete dialog). It's
judged against today's UI on `main`:

1. **Looks:** the [§3.5](#35-screenshots) screenshots, four variants each.
2. **Behavior:** the U1 Playwright suite passes with at most the
   `confirmDelete` helper changed.
3. **Accessibility:** axe results. The person picker, filters and dialog
   work with the keyboard alone.
4. **Code:** lines changed, how readable the JSX and CSS are, how well it
   fits the app `CLAUDE.md` rules, and whether the existing RTL specs
   pass in jsdom unchanged or need polyfills.
5. **Cost:** packages added, `security-scan.sh` clean, and the
   gzipped JS and CSS sizes from `vite build` against `main`.
6. **Real data:** no runtime requests to CDNs, font hosts or telemetry;
   works with a strict `style-src 'self'` header (tried locally in
   `nginx.conf`, not committed), so a CSP stays possible later
   ([Q8](#q8)).

B goes ahead to U3 unless it fails 2, 3 or 6, or the screenshots still
don't look right after a design pass. Then C is spiked the same way, and
the better of the two goes ahead.

The results are in [§4.4](#44-u2-results).

### 4.2 Keeping a later switch cheap

Switching is cheapest during U2, when the spike is a throwaway branch.
After that it costs more with every screen, so the plan contains it:

- Screens never import the library. Only the components in
  `src/shared/ui/` do ([U3](#u3-design-foundation)), so switching means
  rewriting those components and the tokens, not every screen.
- The diary logic is plain TypeScript with no React, and the Playwright
  tests find elements by role and label, so neither changes in a switch.
- RTL specs that test a screen through roles and labels keep working.
  Specs for the shared components themselves get rewritten with them.

Moving from B to C after U4 would mean rewriting about ten shared
components and turning the tokens into a Mantine theme: a phase of its
own, but not a rewrite of the app. Moving to D would cost more, since
Tailwind replaces every CSS module.

### 4.3 Design direction

From [Q2](#q2): calm, like a private journal, with no reference app.
These hold whichever library carries them.

- **Quiet by default.** Warm paper neutrals and one ink-blue accent. Red
  only for actions that destroy something, and even there a quiet text
  button until the dialog asks.
- **Writing first.** Entry text and headings use the system serif;
  controls and labels use the system sans ([Q7](#q7)). Nothing is
  downloaded.
- **One column of reading width** (46rem), with labels above their
  fields and sections as cards. Optional sections fold away.
- **Never color alone.** Severity shows dots *and* "Severity N/5";
  badges have text.
- **Focus always visible:** a 2px accent ring on `:focus-visible`.
- **Light and dark** from `prefers-color-scheme`, with the same tokens.
- **Touch-sized targets:** controls at least 2.75rem tall.

Token values, as tried in the spike (`src/index.css`):

| Token | Light | Dark |
|---|---|---|
| `--bg` / `--surface` / `--surface-muted` | `#f7f5f1` / `#ffffff` / `#efebe4` | `#171614` / `#211f1c` / `#2b2925` |
| `--text` / `--muted` | `#24211d` / `#625c54` | `#ebe8e3` / `#a8a197` |
| `--border` / `--border-strong` | `#ddd7ce` / `#b9b1a5` | `#3a3732` / `#5a554d` |
| `--accent` / `--accent-soft` | `#2f5d8a` / `#e3ebf3` | `#93b6dc` / `#24313f` |
| `--danger` / `--danger-soft` | `#a3271f` / `#f6e4e1` | `#f0a49c` / `#3b2522` |

- Fonts: `--font-sans` is `system-ui`; `--font-serif` is `ui-serif`,
  then Georgia.
- Type scale: 0.875, 1, 1.125, 1.375 and 1.875rem.
- Spacing: 0.25, 0.5, 0.75, 1, 1.5, 2 and 3rem.
- Radius: 6px, 10px and pill.
- Breakpoint: 40rem (custom properties can't be used in media queries).

### 4.4 U2 results

Spike B, built on the branch `react-diary-u2-spike-rac` and then merged
to `main` in [PR #41](https://github.com/jmejorada1/my-fun-projects/pull/41), judged on 2026-12-22 against `main` at `da9494b`. It used
`react-aria-components` 1.23.0, which supports React 19. It restyled
every screen, not only the three that [§4.1](#41-how-a-spike-is-judged)
asks for, so that Login and the header weren't left looking out of place
in the screenshots. It added Button and
ConfirmDialog in `src/shared/ui/`. Screenshots of `main` before
the spike and of the spike are in
[`u2-spike-screenshots/`](u2-spike-screenshots/).

| # | Criterion | Result |
|---|---|---|
| 1 | Looks | Pass after one design pass (Delete made a quiet text button). All four variants of every screen, plus the delete dialog and the open picker, reviewed. Open: the filter panel takes most of the first phone screen, which is left to U4's fold-away filter bar |
| 2 | Behavior | Pass. 48/48 Playwright runs, including 3 new keyboard tests. No test body changed. Two helpers changed, not one: `confirmDelete` for the dialog, and `pickPerson`, because matches are now listbox options rather than buttons. Keyboard and log-entry suites passed 4 times in a row (64/64) |
| 3 | Accessibility | Pass. Axe found no violations of any impact on Login, Timeline, Log entry or the delete dialog, at both widths, light and dark. Keyboard only: the picker (type, arrow, Enter), the filters (Tab through, Enter on Clear) and the dialog (focus starts on Cancel and is trapped; Escape closes and returns focus to Delete) |
| 4 | Code | +799/−420 lines in non-spec `src/` (CSS +477/−195), plus 198 new lines in `src/shared/ui/`. Screens keep CSS modules and the app `CLAUDE.md` rules. Specs: 162/162 pass in jsdom with no polyfills; 2 spec files changed (+27/−20) for markup changed on purpose (`window.confirm` became a dialog, picker buttons became options) |
| 5 | Cost | +12 packages. `security-scan.sh` passes (Semgrep clean; osv lists only the existing dev-only `minimatch` under Stryker). Gzipped JS 89.98 → 138.48 kB (+48.5 kB, +54%); CSS 1.59 → 3.14 kB, all our own CSS |
| 6 | Real data | Pass with one hash. No requests leave localhost. Under a strict CSP only one thing is blocked: React Aria's `usePress` adds one constant inline `<style>` (`touch-action`). `style-src 'self' 'sha256-38RhXrc7EdReTKsOm23ZPOCUgniTUUcjky8QOOrQx6o='` clears it, and a nonce through `<meta property="csp-nonce">` would also work. It's a constant string, so the hash only changes if React Aria changes it, and the [Q8](#q8) CSP task should pin that with a test. `usePreventScroll` may add another on iOS touch; not seen in Chromium |

**What the spike found**

- **Picker: Autocomplete, not ComboBox.** React Aria's `ComboBox` was
  tried first. It didn't open on `fill`, paste or autofill, only after a
  keypress. Escape didn't close the list, and the two workarounds fought
  each other. `Autocomplete` with a `TextField` and an inline `ListBox`
  has no open state, so none of that comes up, and keyboard and screen
  reader behavior come from React Aria. The "Add “name” as [context]"
  row stays our own markup under the list.
- **ConfirmDialog** (`ModalOverlay`, `Modal`, `Dialog` with
  `role="alertdialog"`) replaces `window.confirm`, as [Q6](#q6) asked.
  Focus trap, Escape and focus return took no code of ours.
- **Size** is the main cost: the 48.5 kB comes from React Aria's
  internals (focus, press and collection handling), not from our code.
  For a private app on a local network that's acceptable. U3 checks
  the size again as it adds components.
- **A cheap switch still holds:** only `src/shared/ui/` and
  `PersonPicker` import `react-aria-components`.

**Decision:** B goes ahead to U3. It passes 2, 3 and 6, and the
screenshots look right after one design pass, so C isn't spiked
([§4.1](#41-how-a-spike-is-judged)). The spike was meant to stay on its
branch, but it was merged in [PR #41](https://github.com/jmejorada1/my-fun-projects/pull/41) and is kept on `main`. U3 and U4
finish its code, adding the specs and components it lacks, instead of
rebuilding it ([U3](#u3-design-foundation),
[U4](#u4-restyle-the-timeline-and-log-entry)).

## 5. Phases

Each phase is one branch and one PR, merged to `main` with the stack
working, under the main plan's
[rules for every phase](../diary-cya-ui-react/implementation-plan.md#rules-for-every-phase).

| Phase | Adds | Status |
|---|---|---|
| [U1. Playwright on the current UI](#u1-playwright-on-the-current-ui) | The throwaway stack, the suite, CI | Done (PR #39) |
| [U2. Styling evaluation](#u2-styling-evaluation) | Spike B (then C if needed), decision | Done: B chosen, signed off 2026-12-22 (PR #40; spike merged in PR #41) |
| [U3. Design foundation](#u3-design-foundation) | Tokens, shell, shared components, Login | Done (PR #42) |
| [U4. Restyle the timeline and log entry](#u4-restyle-the-timeline-and-log-entry) | The remaining screens | In review |

---

### U1. Playwright on the current UI

**Goal:** every behavior in [§3.4](#34-what-the-tests-cover) is checked in
a real browser, before any styling changes.

**Changes**

- Everything in [§3.1–3.6](#3-playwright-design). No app code changes,
  except an `aria-label` or `id` where a control has no accessible name.
  That's a real bug the tests found, and it's noted in the PR.
- Docs: the app `CLAUDE.md` (commands, the `e2e/` folder, the locator
  rule), the app `README.md`, and root `CLAUDE.md`'s quality gates list.

**Checks**

1. `./scripts/quality/e2e-diary-react.sh` passes twice in a row, and
   again with the real stack up at the same time.
2. Break one behavior on purpose (say, make the text search
   case-sensitive) and the suite fails on it.
3. After a run, the real stack's person picker has no `e2e-` people, and
   `docker volume ls` shows no leftover e2e volume.
4. CI runs the job on this PR and uploads the report.

**Done when:** the suite is green locally and in CI, and the axe baseline
is recorded in the PR.

**Results (2026-12-22):** 21 tests, 42 runs across the two projects, in
about 20 seconds once the stack is up. Checks 1–3 pass. Check 2 found a
gap first: the search test typed lowercase, so it passed with the query
no longer lowercased. It now types mixed case. Axe baseline: no
violations of any impact on Login, Timeline or Log entry, at either width,
in light or dark (axe was confirmed to report a planted missing-alt
image).

---

### U2. Styling evaluation

**Goal:** a decision on the styling approach, made from built screens.

**Changes**

- A throwaway branch for B, judged as in
  [§4.1](#41-how-a-spike-is-judged); one for C only if B falls short.
  Spike branches aren't merged. B's was, in [PR #41](https://github.com/jmejorada1/my-fun-projects/pull/41)
  ([§4.4](#44-u2-results)).
- The design direction from [Q2](#q2) (calm, like a private journal; no
  reference app), written into this plan as a short list of principles
  and the token values, before the spike starts.
- The PR merges only docs: [§4.3](#43-design-direction) and [§4.4](#44-u2-results) with the results and screenshots
  linked from the PR, the decision as a follow-up note on spec
  [Q10](../diary-cya-ui-react/spec.md#q10), and a note on quit-habit's
  [Q14](../quit-habit-ui-react/spec.md#11-open-questions).

**Done when:** the decision is recorded and you've signed it off.

---

### U3. Design foundation

**Goal:** the shared pieces every screen uses, in the chosen approach,
proven on the Login screen.

**Already on `main` from the spike** ([PR #41](https://github.com/jmejorada1/my-fun-projects/pull/41)): the tokens and
`:focus-visible` styles in `src/index.css`, the header and page width,
Button and ConfirmDialog in `src/shared/ui/`, and Login restyled. U3
does the rest of the list below and checks what's there against it.

**Changes**

- Tokens in one place: color (light and dark), spacing, type scale,
  radius, shadow, one breakpoint, `:focus-visible` styles.
- App shell: the header with the app name, Timeline and Log entry links,
  and the user with logout; a page container with consistent widths.
- Shared components in `src/shared/ui/`: Button, Field (label, hint,
  error), Select, Card, Badge, Chip, Notice, ConfirmDialog, and the
  severity display (number and label, never color alone). Only those
  that U3 or U4 use. These are the only files that import the styling
  library ([§4.2](#42-keeping-a-later-switch-cheap)).
- The duplicated `.fieldError`, `.muted` and `.chip` classes go away.
- Login restyled.
- The app `CLAUDE.md` stack and code style sections updated for the
  decision.

> Note (2026-12-22): how U3 differs from the list above.
>
> - **Left out:** Select, Badge and a shared severity display. Native
>   `<select>` is already styled in `src/index.css`. Badge and the
>   severity meter each have one user, `EntryCard`, so they stay there
>   until a second screen needs them.
> - **Card is a style, not a component:** it's used on a form, a
>   fieldset, a `details` and an article, so each screen composes
>   `Card.module.css` onto its own element. `Text.module.css` holds the
>   shared muted style the same way.
> - **More screens than Login:** the spike had already restyled the
>   timeline and log entry, so removing the duplicated classes moved
>   them onto Field, Notice, Chip and Card in U3.
> - **One Log entry link:** the header's nav link replaces the button on
>   the timeline heading, so there's one link of that name on the page.

**Automated tests:** RTL specs for each shared component with behavior
(Field shows its error and links it with `aria-describedby`;
ConfirmDialog confirms, cancels and closes on Escape). The Playwright
suite passes; Login has no serious or critical axe violations.

**Checks:** Login screenshots in all four variants look right; tab
through Login and every control shows its focus.

**Done when:** Login and the shell are restyled, and the shared
components are ready for U4.

---

### U4. Restyle the timeline and log entry

**Goal:** every screen uses the new look.

**Already on `main` from the spike** ([PR #41](https://github.com/jmejorada1/my-fun-projects/pull/41)): both screens
restyled, the entry cards, the person picker as an `Autocomplete`
([§4.4](#44-u2-results)), Delete through ConfirmDialog with the
`confirmDelete` helper changed, and `e2e/keyboard.e2e.ts`. U3 then moved
both screens onto its shared components. U4 still adds the filter bar
that folds away at phone width and the styled empty and loading states.

**Changes**

- Timeline: a compact filter bar that folds away at phone width, entry
  cards with a clear order (who and when, then what, then badges), and
  styled empty and loading states.
- Log entry: the sections as clear groups, with the person picker as a
  real combobox.
- Delete uses ConfirmDialog if [Q6](#q6) says so, and the
  `confirmDelete` helper changes with it.

**Automated tests:** the existing RTL and Playwright tests pass with only
locator or helper changes where markup changed on purpose. No serious
or critical axe violations on any screen.

**Checks**

1. Review the screenshots of every screen in all four variants.
2. Log, filter and delete an entry using only the keyboard.
3. The main plan's Phase 4 manual checks 1–3 still pass.

**Done when:** every screen is restyled and the suite is green. Phase 5
of the main plan is then next.

> Note (2026-12-22): what U4 added.
>
> - **The filters fold away at phone width.** The search box stays,
>   and a Filters toggle shows the rest. The toggle counts the filters
>   that are set, and Clear filters stays visible while they're
>   folded. At desktop width nothing changes. The Playwright filter
>   tests open them through a `showFilters` helper.
> - **Styled states:** the empty diary is a card with a heading and the
>   link to log the first entry, a filter with no matches says so, and
>   loading shows placeholder cards that don't pulse under
>   reduced motion.
> - **Already as the plan asks:** the card order (who and when, then
>   what, then badges), the log entry sections and the picker came
>   from the spike and U3.

## 6. After this plan: rules for Phases 5–8

Added to the main plan's
[rules for every phase](../diary-cya-ui-react/implementation-plan.md#rules-for-every-phase)
in U4's PR:

- Deployable also means `./scripts/quality/e2e-diary-react.sh` passes.
- Each phase adds Playwright tests for its new screens and flows, next
  to its Vitest tests, using role and label locators.
- New screens use the shared components and tokens. A new kind of
  component goes in `src/shared/ui/`, not in a screen's CSS, and screens
  never import the styling library directly
  ([§4.2](#42-keeping-a-later-switch-cheap)).
- No serious or critical axe violations on a new screen.

## 7. Open questions

Write your answer under each question. If one is left blank, its
recommendation applies.

- <a id="q1"></a>**Q1. Which candidates to spike?** [§4](#4-styling-candidates)
  shortlists A–D.

  **Recommended:** B (React Aria Components + CSS modules) and C
  (Mantine). B is the one I expect to pick, for the reasons in
  [§4](#4-styling-candidates); C is the strongest contrast, a finished
  look with little design work. Swap C for D if learning Tailwind is a
  goal.

  > **Answer:** Lets start with B. Is it easy to switch later on?
  >
  > Follow-up (2026-12-16): U2 spikes B alone, and C only if B falls
  > short ([§4.1](#41-how-a-spike-is-judged)). Switching is free during
  > U2 and costs a phase of its own after U4, as long as screens import
  > the library only through `src/shared/ui/`
  > ([§4.2](#42-keeping-a-later-switch-cheap)).

- <a id="q2"></a>**Q2. Design direction.** Is there an app or site whose
  look you'd like this to feel like?

  **Recommended:** calm and quiet, like a private journal rather than a
  dashboard. Neutral colors with one accent, generous spacing, a clear
  hierarchy on each card, and severity that's easy to read but not loud.
  The diary is read when something upsetting happened, so it shouldn't
  shout back. A reference app or two you like would still help U2.

  > **Answer:** Lets go with your recommendation. I do not have a reference app tho.

- <a id="q3"></a>**Q3. Browsers.** Chromium only, or WebKit too (closest
  to Safari)?

  **Recommended:** Chromium only, at desktop and phone width. The diary
  runs on this laptop only, so the browser you use it in is the one that
  matters. Add WebKit if that's Safari; it's one more project in
  `playwright.config.ts` and can be added later.

  > **Answer:** Chromium only

- <a id="q4"></a>**Q4. Required in CI?** Should the Playwright job be a
  required check?

  **Recommended:** the job runs on every matching PR from U1 but isn't
  required. It becomes a required check after U4, once it has run
  through three PRs without flaking.

  > **Answer:** Reccomendation
  >
  > Follow-up (2026-12-22): it passed on PRs #39, #41 and #42 without
  > flaking, so `e2e-diary-react` was added to `main`'s required checks
  > alongside `coverage-gate` and `security-scan` while U4 was in review.

- <a id="q5"></a>**Q5. Visual regression.** Should screenshots be
  compared automatically (`toHaveScreenshot`)?

  **Recommended:** no, not in this plan. Screenshots only stay stable
  when rendered in the same environment, so the tests would have to run
  in Playwright's Docker image, and every restyle in U3 and U4 would
  rewrite them anyway. Use screenshots for review now; revisit once the
  look settles after U4.

  > **Answer:** Reccomendation

- <a id="q6"></a>**Q6. In-app delete dialog.** Replace `window.confirm`
  with ConfirmDialog in U4?

  **Recommended:** yes. The browser's dialog can't be styled and looks
  different in each browser, and later phases need the same dialog
  (deleting a response, a screenshot).

  > **Answer:** Reccomendation

- <a id="q7"></a>**Q7. Font.** The system font, or a font served from
  the app itself (never a font CDN)?

  **Recommended:** the system font. It looks native on the Mac, costs
  nothing to load, and adds no dependency. A served font can be added
  later as a single token change.

  > **Answer:** Reccomendation

- <a id="q8"></a>**Q8. Content Security Policy.** Add a CSP header to
  `nginx.conf`? The API URL is set at container start, so
  `write-config.sh` would have to write the header too.

  **Recommended:** not in this plan, but soon after it, as its own
  hardening task, since the app holds real data. The U2 spike checks
  that the chosen approach works under a strict `style-src 'self'`, so
  the choice doesn't rule a CSP out.

  > **Answer:** Reccomendation
