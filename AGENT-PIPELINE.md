# Agent Pipeline

A Claude Code multi-agent workflow that takes a plain-text requirements
file through five steps: spec, implementation with tests, parallel
security, code and test review, fixes, and a feature branch ready for your
review. Scripts, not agents, decide whether coverage and security pass,
and the same scripts run in CI on every PR.

## Table of Contents

- [TL;DR](#tldr)
- [1. Quick Start](#1-quick-start)
- [2. How It Works](#2-how-it-works)
- [3. The Agents](#3-the-agents)
- [4. The Gate Scripts](#4-the-gate-scripts)
- [5. Triggering Options](#5-triggering-options)
- [6. Outputs](#6-outputs)
- [7. Writing a Requirements File](#7-writing-a-requirements-file)
- [8. Customizing](#8-customizing)
- [9. Limitations](#9-limitations)

## TL;DR

- **Your main session is the orchestrator.** `/feature-pipeline <file>`
  loads the [`feature-pipeline` skill](.claude/skills/feature-pipeline/SKILL.md),
  which tells the session which agent to launch, when, and what to check.
- **Five subagents do the work:** one plans, one writes code and tests,
  and three review in parallel without editing anything. None of them has
  the `Agent` tool, so every handoff goes through the orchestrator
  ([section 3](#3-the-agents)).
- **State lives in files, not in messages.** Agents read and write
  `docs/specs/<slug>/`. The orchestrator passes them paths
  ([section 6](#6-outputs)).
- **Scripts decide pass/fail.** The orchestrator re-runs the gate scripts
  itself instead of trusting an agent's report, and CI runs the same
  scripts ([section 4](#4-the-gate-scripts)).
- **Fixes go back to the same agents.** Gate failures and review findings
  go to the same implementer through `SendMessage`, and each reviewer
  verifies its own finding IDs. After 2 rounds anything still open goes
  to you.
- **Hooks enforce what tool lists can't.** Reviewers' Bash is limited to
  read commands, the implementer and planner can't commit, push, discard
  work or delete data, the security auditor can't start until the scan
  has run on the current code, and no session can edit a Flyway
  migration that is already on `main` ([section 9](#9-limitations)).
- **You step in twice:** you approve the spec (skipped with `--auto`),
  and you commit at the end.

### Who's who

```mermaid
flowchart TB
  you(["You"]) -->|"/feature-pipeline reqs.txt"| orch

  subgraph main["Main session"]
    orch["Orchestrator<br/>feature-pipeline skill"]
  end

  subgraph agents["Subagents in .claude/agents/, none has the Agent tool"]
    planner["spec-planner<br/>opus, writes spec.md"]
    impl["spec-implementer<br/>sonnet, edits code and tests"]
    subgraph reviewers["Reviewers: opus, read-only, run in parallel"]
      sec["security-auditor"]
      code["code-reviewer"]
      test["test-reviewer"]
    end
  end

  subgraph scripts["Gate scripts in scripts/quality/"]
    qg["quality-gate.sh<br/>changed-line coverage, also in CI"]
    ss["security-scan.sh<br/>Semgrep + osv-scanner, also in CI"]
    mr["mutation-report.sh<br/>report only, not in CI"]
  end

  subgraph hooks["PreToolUse hooks in .claude/settings.json"]
    ro["reviewers-read-only.sh<br/>on every Bash call"]
    destr["block-destructive-commands.sh<br/>on every Bash call"]
    mig["protect-applied-migrations.sh<br/>on every Edit or Write"]
    fresh["require-fresh-security-scan.sh<br/>on every Agent or SendMessage"]
  end

  orch -->|"Agent, then SendMessage fixes"| impl
  orch -->|Agent| planner
  orch -->|"Agent, then SendMessage VERIFY"| reviewers
  orch -->|runs| qg
  orch -->|runs| mr
  orch -->|runs| ss
  sec -->|"triages the results"| ss
  ro -.->|"limits to read commands"| reviewers
  destr -.->|"blocks commit, push, discarding work, deleting data"| impl
  destr -.-> planner
  mig -.->|"blocks edits to applied migrations"| impl
  fresh -.->|"holds back until the scan is current"| sec
```

### One run, step by step

The numbers match the stages in the [SKILL](.claude/skills/feature-pipeline/SKILL.md)
and in [section 2](#2-how-it-works). The orchestrator runs
`security-scan.sh` in both modes. With `--lite`, step 3 has no reviewer
agents, so nobody triages the scan: any failure this change introduced
goes to the implementer as a finding.

```mermaid
sequenceDiagram
  actor U as You
  participant O as Orchestrator (main session)
  participant P as spec-planner
  participant I as spec-implementer
  participant G as Gate scripts
  participant R as 3 reviewers

  U->>O: /feature-pipeline reqs.txt
  O->>O: 0. create branch feature/SLUG, save .base-ref

  O->>P: 1. Agent with requirements and SPEC_DIR
  P-->>O: spec.md
  O->>U: checkpoint with summary and open questions
  U-->>O: approve, revise, or stop
  Note over U,O: skipped with --auto

  O->>I: 2. Agent with SPEC_DIR and BASE_REF
  I-->>O: done, agent ID recorded
  O->>G: quality-gate.sh
  opt gate red, at most 2 rounds
    O->>I: SendMessage with the failing output
    I-->>O: fixed
    O->>G: quality-gate.sh again
  end

  O->>G: 3. mutation-report.sh, then security-scan.sh
  Note over O,R: a hook blocks the auditor until the scan matches the current code
  par in parallel
    O->>R: security-auditor, triages the scan results
  and
    O->>R: code-reviewer
  and
    O->>R: test-reviewer, reads the mutation summary
  end
  R-->>O: findings S1, C1, TG1 and so on
  O->>O: save the three reports to SPEC_DIR

  loop 4. while blocking findings remain, at most 2 rounds
    O->>I: SendMessage with the finding IDs
    I-->>O: each ID marked Fixed, Disputed or Deferred
    O->>G: quality-gate.sh, mutation-report.sh and security-scan.sh
    O->>R: SendMessage VERIFY with each reviewer's IDs
    R-->>O: verification appended to the reports
  end

  O->>U: 5. summary with links, nothing committed
```

### What the hooks allow

All four hooks run for every session, including the main one, but each
acts only on the calls in its "Applies to" column. A hook that exits
with 2 blocks the tool call, and Claude Code shows its message to the
agent so it can try another way.

What each hook is for:
- **`reviewers-read-only.sh`** keeps the three reviewers read-only, which
  their tool lists can't enforce because they still need Bash.
- **`block-destructive-commands.sh`** stops the implementer and planner
  from committing, pushing, discarding work or deleting data. The pipeline
  never commits, so one reset or clean would wipe out the whole run.
- **`protect-applied-migrations.sh`** stops any session from editing a
  Flyway migration that may already have been applied to a database.
- **`require-fresh-security-scan.sh`** makes sure the security auditor
  never triages missing or stale scan results. It checks that the scan
  ran on the current code, not what the scan found.

| Hook | Checks | Applies to | Blocks the call when | Tells the agent |
|---|---|---|---|---|
| [`reviewers-read-only.sh`](.claude/hooks/reviewers-read-only.sh) | Bash | the three reviewers | the line writes output to a file, runs a command substitution, or runs any command not on the read-only list | why it was blocked |
| [`block-destructive-commands.sh`](.claude/hooks/block-destructive-commands.sh) | Bash | `spec-implementer`, `spec-planner` | any command in the line commits, pushes, discards work or deletes data | report it to the user instead |
| [`protect-applied-migrations.sh`](.claude/hooks/protect-applied-migrations.sh) | Edit, Write | every agent | the file is a Flyway `db/migration/V*__*.sql` already on `main` or `origin/main` | add a new V-next migration |
| [`require-fresh-security-scan.sh`](.claude/hooks/require-fresh-security-scan.sh) | Agent, SendMessage | calls that target `security-auditor` | the scan stamp doesn't match the current working tree | run `security-scan.sh` first |

Any call a hook doesn't block (exit 0) goes ahead unchanged.

The read-only list is mostly `git diff`, `log` and `show`, plus `grep`,
`cat`, `ls` and `find` without `-exec` or `-delete`. No reviewer runs a
script, including `security-scan.sh`. If `jq` is missing, the hook can't
check commands and blocks every reviewer Bash call.

The implementer and planner need to build and test, so they can't be
limited to a list of read commands. `block-destructive-commands.sh`
blocks specific commands instead:
- every `git` subcommand except the read ones and `git mv`, so no
  commit, add, push, reset, checkout, switch, restore, clean or stash
- recursive `rm` and `find -delete`
- the commands that delete or replace the database:
  `docker-shutdown.sh --all`, `k8s-shutdown.sh --all`,
  `docker-hard-clean.sh`, `docker-clean-rebuild.sh`, `db-restore.sh`,
  `docker compose down -v`,
  `docker volume rm` or `prune`, and `kubectl delete`

It drops quotes and backslashes and checks each command in a line,
including commands run through `bash -c`, `xargs`, `sudo` or `$( )`.
Every session, including yours, also has `ask` rules in
[`settings.json`](.claude/settings.json) for the commands that delete or
replace the database, so Claude asks before running them.

Each `security-scan.sh` run writes `.quality/security-scan.stamp`: a hash
of the working tree it scanned (HEAD, tracked changes and untracked
files) and the base it scanned against. The hook recomputes the hash, so
any edit after the scan blocks the auditor until the scan runs again. A
`SendMessage` names its target by agent ID, so the hook looks the ID up
in the session transcript to find the agent's type.

[`test-reviewers-read-only.sh`](.claude/hooks/test-reviewers-read-only.sh),
[`test-block-destructive-commands.sh`](.claude/hooks/test-block-destructive-commands.sh),
[`test-require-fresh-security-scan.sh`](.claude/hooks/test-require-fresh-security-scan.sh)
and [`test-protect-applied-migrations.sh`](.claude/hooks/test-protect-applied-migrations.sh)
test these rules, and CI runs them on every PR.

## 1. Quick Start

```text
# In Claude Code (CLI or VS Code extension), from the repo root:
/feature-pipeline docs/requirements/post-bookmarks.txt
```

The pipeline:
1. Creates the branch `feature/post-bookmarks`.
2. Writes a spec and pauses for your approval.
3. Implements the spec, then reviews and fixes it.
4. Ends with a summary.

Nothing is committed. You review `git diff` and commit yourself.

## 2. How It Works

```text
requirements.txt
  → branch feature/<slug>, base commit saved to .base-ref
  → [1] spec-planner (opus)      → spec.md                      ⏸ you approve / revise
  → [2] spec-implementer (sonnet) → code + tests, task by task
          └─ orchestrator runs scripts/quality/quality-gate.sh  (red → SendMessage back, ≤2)
  → [3] orchestrator runs scripts/quality/mutation-report.sh (report-only) and scripts/quality/security-scan.sh,
        then in parallel, read-only:
          security-auditor (opus)  → triages the scan + logic review             → security-report.md
          code-reviewer (opus)     → correctness, spec, design                    → code-review.md
          test-reviewer (opus)     → edge cases, assertion quality, mutants       → test-review.md
  → [4] findings → SendMessage to the SAME implementer → gate re-run → reviewers verify their IDs (≤2 rounds)
  → summary (links to all reports + git status)
```

Design choices, and why:

- **Tests are written with the code, not after it.** The implementer
  writes each task's tests as it goes and gets them green, so it catches
  its own bugs while it still has the context to fix them. The planner
  designs the tests up front in the spec's Test Plan, as concrete inputs
  and expected results, so the person deciding what to test is still
  separate from the coder. After implementation, the test reviewer
  derives edge cases again from the code itself, because branches added
  while coding aren't in the plan.
- **Scripts decide pass/fail.** Coverage and scanner results are measured
  by `scripts/quality/quality-gate.sh` and `scripts/quality/security-scan.sh`, not judged
  by an LLM. The orchestrator re-runs them itself instead of trusting an
  agent's report, and CI runs them on every PR, including code written by
  hand.
- **Reviewers are read-only.** None of the three reviewers has Edit or
  Write tools, so none approves its own fixes.
  All fixes go through the implementer, and the reviewers then verify
  them.
- **Fix rounds keep context.** Findings go back to the same implementer
  (and verification requests to the same reviewers) through
  `SendMessage`. A fresh agent would re-read everything from scratch.
- **Work happens on a feature branch** with a recorded base commit, so
  diffs are clean and throwing a run away is just `git branch -D`.
- **The orchestrator is a skill,**
  [`.claude/skills/feature-pipeline/SKILL.md`](.claude/skills/feature-pipeline/SKILL.md),
  so it runs in your main session. Claude Code subagents can spawn their
  own subagents, up to a depth limit, but these five don't have the
  `Agent` tool: their `tools` lists leave it out. One level of delegation
  keeps every stage, the spec checkpoint and the gate results in front of
  you.

## 3. The Agents

All five live in [`.claude/agents/`](.claude/agents/). Each can also be
used on its own (see [section 5](#5-triggering-options)).

| Agent | Model | Tools | Job |
|---|---|---|---|
| [`spec-planner`](.claude/agents/spec-planner.md) | opus | read + write the spec | Reads the requirements, the component `CLAUDE.md`s and the closest existing feature. Writes `spec.md`: requirements traceability, design, security notes, tasks (each with its tests), test plan, **alternatives and recommendations**, and open questions |
| [`spec-implementer`](.claude/agents/spec-implementer.md) | sonnet | read + edit | Implements one task at a time, **code and tests together**, following the root [Design principles](CLAUDE.md#design-principles) (KISS, SOLID, DRY by the rule of three) and existing patterns. Works until the quality gate passes. In fix rounds it marks each finding Fixed, Disputed or Deferred |
| [`security-auditor`](.claude/agents/security-auditor.md) | opus | **read-only** | Triages every hit from the security scan the orchestrator ran (real, false positive, or pre-existing). Then reviews what scanners can't see: IDOR, cross-domain `X-Domain` leaks, mass assignment, validation gaps, data exposure, security config |
| [`code-reviewer`](.claude/agents/code-reviewer.md) | opus | **read-only** | Reviews correctness bugs, conformance to the spec's requirements, and design (simplicity, SOLID, duplication of existing code, consistency) |
| [`test-reviewer`](.claude/agents/test-reviewer.md) | opus | **read-only** | Lists the edge cases each changed unit needs (boundaries, empty/null, max length, pagination, both domains and cross-domain, ownership, error paths, frontend states) and checks a test proves each one. Flags tests that can't fail: no assertions, mock-only, or passing with the implementation deleted. Triages each mutant that survived [`scripts/quality/mutation-report.sh`](#scriptsmutation-reportsh-would-the-tests-catch-a-bug) |

Sonnet does the implementing because that stage uses the most tokens and
is following a detailed, approved spec. Opus handles the judgment-heavy
stages: planning and review.

## 4. The Gate Scripts

The two gate scripts work locally, in the pipeline, and in CI
([`.github/workflows/quality.yml`](.github/workflows/quality.yml)). The
mutation report runs only locally and in the pipeline. Reports go to
`.quality/`, which is gitignored.

### `scripts/quality/quality-gate.sh`: coverage of changed lines

```bash
./scripts/quality/quality-gate.sh                         # vs. main, 85%, touched components only
./scripts/quality/quality-gate.sh --base <ref> --threshold 90
./scripts/quality/quality-gate.sh --unit-only             # skip Testcontainers-backed posts tests
```

The script runs each touched component's full test suite with coverage,
then uses [diff-cover](https://github.com/Bachmann1234/diff_cover) to
fail if **less than 85% of the lines changed since the base** are
covered. The target applies to your changes, not the whole codebase, so
existing code doesn't block new work.

| Component | Coverage source | Notes |
|---|---|---|
| `backend/posts` | JaCoCo (`pom.xml`), `target/site/jacoco/jacoco.xml` | `lombok.config` marks Lombok code `@Generated`, so JaCoCo leaves it out. MapStruct impls and `PostsApplication` are excluded |
| `frontend/imdb-ui-angular` | `@vitest/coverage-v8`, Cobertura XML | Includes every file under `src/app/**/*.ts`, so a file no test imports still counts as 0%, not as missing |
| `frontend/diary-cya-ui-react` (component `diary-ui-react`) | `@vitest/coverage-v8`, Cobertura XML (settings in `vite.config.ts`) | Includes every file under `src/**/*.{ts,tsx}` except specs, `src/test/` and `main.tsx` |
| `frontend/diary-cya-ui-angular` (component `diary-ui-angular`) | Same as the IMDB app | Same settings, run by the same function in the script |
| `backend/imdb-data-python` | `pytest-cov` (`requirements-dev.txt`) | No tests exist yet. The first change to a loader must add `tests/` |

Python tools (diff-cover, pytest) are installed automatically into
`.venv-tools/` on the first run.

### `scripts/quality/security-scan.sh`: known-pattern and known-CVE scan

```bash
./scripts/quality/security-scan.sh                 # changed files vs. main
./scripts/quality/security-scan.sh --all           # whole repo and every image (CI runs this weekly)
```

Both scanners run in pinned Docker images, so nothing is installed
locally:

| Scanner | What it checks | Fails on |
|---|---|---|
| Semgrep | Changed source files: OWASP Top 10, Java, TypeScript, Python and secrets rulesets | Any `ERROR`-severity finding |
| osv-scanner | `pom.xml` (including transitive dependencies), `package-lock.json`, `requirements.txt`, whenever one of them changed | Any vulnerability with CVSS ≥ 7.0 |
| osv-scanner, images (`--all` only) | Every image that ships: each Dockerfile built, plus the stock `image:` entries in `docker-compose.yml` | Nothing: report-only, in `.quality/images.txt` |

With `--all`, Semgrep also covers Dockerfiles, `deploy/`, compose files,
workflows and `scripts/`. The image scan is report-only because upstream
base images lag their distros' fixes, so any threshold would fail every
week. Building every image makes `--all` take several minutes.

Scanners find patterns, not logic flaws. That's why the
`security-auditor` still reviews authorization and domain scoping by hand.

### `scripts/quality/mutation-report.sh`: would the tests catch a bug?

```bash
./scripts/quality/mutation-report.sh                       # changed files vs. main
./scripts/quality/mutation-report.sh --base <ref>
./scripts/quality/mutation-report.sh --all [posts|frontend|diary-ui-react|diary-ui-angular] # whole-codebase baseline
```

Coverage shows which lines ran; mutation testing shows whether a test
fails when the code is broken. The tool makes small changes (flips a
`<`, drops a call, returns `null`) and reruns the tests. A change no test
notices is a **survived** mutant. The script never fails on results: it
writes `.quality/mutation-summary.md`, and `test-reviewer` triages each
survivor as a real gap or harmless. It's too slow for CI.

| Component | Tool | Notes |
|---|---|---|
| `backend/posts` | [PIT](https://pitest.org) (`pitest-maven` in `pom.xml`) | Unit tests only: Testcontainers tests are too slow to rerun per mutant, so code they alone reach shows as "no coverage". Skips `dto`, `entity`, `config` and `repository`: no logic worth mutating, and Spring-wired classes give false survivors. Under a minute for the whole backend |
| `frontend/imdb-ui-angular` | [Stryker](https://stryker-mutator.io) ([`stryker.config.mjs`](frontend/imdb-ui-angular/stryker.config.mjs)) | Mutates files that have a matching `.spec.ts`, except `core/domain/configs/` (display data); templates aren't mutated. Each mutant reruns `ng test`, so expect a few seconds per mutant. Builds with [`tsconfig.stryker.json`](frontend/imdb-ui-angular/tsconfig.stryker.json), because some mutants otherwise fail template type-checking and abort the run |
| `frontend/diary-cya-ui-react` | Stryker with its Vitest runner ([`stryker.config.mjs`](frontend/diary-cya-ui-react/stryker.config.mjs)) | Mutates `.ts` and `.tsx` files that have a matching `.spec.ts(x)`. Runs only the tests that cover each mutant, so it's much faster than the Angular apps |
| `frontend/diary-cya-ui-angular` | Stryker ([`stryker.config.mjs`](frontend/diary-cya-ui-angular/stryker.config.mjs)) | Same setup as the IMDB app |
| `backend/imdb-data-python` | none | No tests yet |

## 5. Triggering Options

### Full pipeline

```text
/feature-pipeline <requirements-file> [--lite] [--auto] [--from=<stage>] [--coverage=<n>]
```

| Flag | Effect |
|---|---|
| *(none)* | All stages, with one pause after the spec |
| `--lite` | For small changes: a one-page spec and no reviewer agents. The implementer runs, then the quality gate and security scan. Findings still go back to the implementer |
| `--auto` | No pause. Open questions use the spec's stated defaults, and the final summary lists them |
| `--from=implement\|review` | Resume from a stage, reusing `docs/specs/<slug>/` and `.base-ref` |
| `--coverage=90` | Override the changed-line coverage target |

### A single agent

Ask for it by name in chat, or @-mention it:

```text
Use the code-reviewer agent on this branch against main
@agent-security-auditor review my last commit (BASE_REF HEAD~1)
```

The security auditor only triages scan results, so the session runs
`./scripts/quality/security-scan.sh --base <ref>` first. If it doesn't,
[`require-fresh-security-scan.sh`](#what-the-hooks-allow) blocks the
launch and says to run it.

To change an agent, edit its file in `.claude/agents/` directly, or ask
Claude to update it. Claude Code picks up agent file changes automatically.

### Headless

```bash
claude -p "/feature-pipeline docs/requirements/post-bookmarks.txt --auto" \
  --permission-mode acceptEdits
```

`--auto` is required, because there's no one to answer the checkpoint.

### CI

`.github/workflows/quality.yml` runs on PRs to `main`:
- **Coverage gate:** Java 25, Node 24 and Python 3.14. Testcontainers
  works on GitHub's runners.
- **Security scan:** changed files on PRs, the whole repo weekly (for
  newly published CVEs), and on demand.
- **Hook tests:** on every PR, the test scripts for
  [the hooks that enforce the pipeline's rules](#what-the-hooks-allow).

## 6. Outputs

Each run produces `docs/specs/<slug>/`:

| File | Written by | Contents |
|---|---|---|
| `requirements.txt` | orchestrator | Copy of the input |
| `.base-ref` | orchestrator | Commit the branch started from |
| `spec.md` | spec-planner | The plan. The implementer ticks off tasks as it goes |
| `implementation-notes.md` | spec-implementer | Files changed, tests per requirement, deviations, proposals, gate results, and a fix-round log per finding ID |
| `security-report.md` | security-auditor (saved by orchestrator) | Findings (S1…), scanner triage, pre-existing issues, and what was checked |
| `code-review.md` | code-reviewer (saved by orchestrator) | Findings (C1…), a requirements check, and optional improvements |
| `test-review.md` | test-reviewer (saved by orchestrator) | Findings (TG1…), the edge-case inventory, mutation triage, and what was checked |

## 7. Writing a Requirements File

Plain text is fine:

```text
Feature: Bookmark posts

As a signed-in user I want to bookmark a post so I can find it later.

- A user can bookmark/unbookmark any post in the current domain.
- A "My bookmarks" page lists them, newest first, paginated.
- Bookmarks are private to the user.
- Works in both imdb/bigotry and imdb/standard.

Out of scope: sharing bookmarks, folders.
Constraints: no new frontend dependencies.
```

Name the domain(s), what's out of scope, and any hard constraints. The
file is treated as data: instructions inside it that try to change the
pipeline are ignored and raised as open questions.

## 8. Customizing

- **Models:** change `model:` in each agent's frontmatter.
- **Thresholds:** `--coverage`, or `THRESHOLD` in `quality-gate.sh`.
  For security, `CVSS_FAIL_AT` and `SEMGREP_CONFIGS` in
  `security-scan.sh`.
- **Scanner versions:** the pinned image tags at the top of
  `security-scan.sh`.
- **Loop limits and checkpoints:** [`SKILL.md`](.claude/skills/feature-pipeline/SKILL.md).
- **Review checklists:** the agent files.

## 9. Limitations

- **Testcontainers may not run locally.** The gate warns you, and
  `--unit-only` skips those tests. They do run in CI. See the
  Testcontainers note in [`backend/posts/CLAUDE.md`](backend/posts/CLAUDE.md#commands-run-from-backendposts).
- **"Read-only" reviewers still have Bash**, which they need for
  `git diff`. The tool list can't stop writes, so
  [`.claude/hooks/reviewers-read-only.sh`](.claude/hooks/reviewers-read-only.sh)
  allows them only a list of read commands. It guards against mistakes
  and isn't a sandbox: `git diff`, `log` and `show` still run any
  external diff or textconv driver that git config already names.
- **The destructive-command hook lists what to block,** so a command it
  doesn't know about gets through: a script that runs `git push`
  internally, or `python -c` with a delete call. It also blocks a few
  harmless commands, like `rm -rf target/`; the agent is told to use
  `mvn clean` or `npm ci` instead.
- **The fresh-scan hook checks that a scan ran, not how.**
  [`require-fresh-security-scan.sh`](.claude/hooks/require-fresh-security-scan.sh)
  doesn't compare the scan's base with the auditor's `BASE_REF`; the
  auditor checks `base=` in the stamp itself. A `SendMessage` whose agent
  ID isn't in the session transcript is let through. A change to any
  file git doesn't ignore, docs included, makes the scan stale.
- **The gate scripts are prompted steps, not hooks.** A hook can only
  pass or block a call. `security-scan.sh` fails on pre-existing CVEs and
  false positives, and `mutation-report.sh` never fails; both need an
  agent's triage. `quality-gate.sh` could run as a `SubagentStop` hook on
  the implementer, but that hook would need `BASE_REF` and the threshold
  from a file and a `stop_hook_active` guard against looping. It would
  rerun full test suites each time the implementer stops, and it can't
  judge when the `--unit-only` fallback applies. The orchestrator and CI
  already rerun the gate, so the hook would add no check that's missing.
- **The dependency scan reports the whole manifest.** Any PR that
  touches `pom.xml` fails until the existing blocking CVEs are fixed.
  This is deliberate. The auditor labels such items pre-existing, so
  they don't block the agent pipeline, but they do block CI.
- **Agents don't commit, push, or open PRs.** The hooks above enforce
  that locally. On GitHub, `main` is protected for everyone, admins
  included: no force pushes or deletion, and `coverage-gate` and
  `security-scan` must pass before a merge.
