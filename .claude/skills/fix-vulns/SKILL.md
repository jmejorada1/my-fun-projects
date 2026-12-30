---
name: fix-vulns
description: Resolve a failed security scan in this repo. Finds what failed (osv-scanner dependency CVEs, Semgrep ERROR findings) in a CI run or a local scan, works out the smallest upgrade or code fix for each, applies it on a new branch, and verifies with the quality gate and a re-scan, then stops for approval before commit, push or PR. Use when the user runs /fix-vulns, says the security scan or the weekly scheduled scan failed, or asks to fix CVEs or vulnerable dependencies.
argument-hint: "[<run-id> | <run-url> | --local [--all]] [--include-below]"
---

# Fix a failed security scan

Arguments: `$ARGUMENTS`

The scan is `scripts/quality/security-scan.sh`. It **fails** on Semgrep
ERROR findings or dependency vulnerabilities at CVSS >= 7.0
(`CVSS_FAIL_AT`). Its **image** section (`images.txt`, the
`vulns= high= high_with_fix=` table) is report-only and never fails a
run. If that table is all the user pasted, say so, then find what
actually failed. CI runs `--all` on pushes to `main` and every Monday
(`.github/workflows/quality.yml`); on PRs it scans only changed files
and manifests.

**Never commit, push or open a PR** until the user says so. Never read
`.env`.

## 1. Get the findings

Use the scratchpad for downloads and logs, never the repo.

- **A run ID or URL given:** use that run.
- **No argument:** take the newest failed `quality` run on `main`:
  `gh run list --branch main --workflow quality.yml --status failure --limit 1`.
  If there is none, say so and offer `--local`.
- **CI run:** `gh run view <id> --json jobs` must show `security-scan`
  failed; if another job failed, stop and tell the user this skill
  doesn't cover it. Read the summary lines with
  `gh run view <id> --log-failed | grep -E "SUMMARY|Security scan:"`,
  then download the reports:
  `gh run download <id> -n security-reports -D <scratchpad>/reports`.
- **`--local`:** run `./scripts/quality/security-scan.sh` (add `--all`
  if given; it builds every image, about 5 minutes) and read `.quality/`.

Then list the dependency findings with the fixed versions:

```bash
python3 -I .claude/skills/fix-vulns/osv-fixes.py <reports>/osv.json
```

and the Semgrep ones from `semgrep.txt` (only `ERROR` lines block).

Fix every BLOCKING finding. Fix a below-threshold one only when the same
upgrade fixes it anyway, or when `--include-below` was given; otherwise
list it in the report. Show the user the plan (finding, current version,
target version, how) before editing, unless every fix is a patch or
minor upgrade inside the rules below.

## 2. Branch

Work on a new branch from `origin/main`, never on `main` or a feature
branch:

```bash
git fetch -q origin
git branch -a --list '*fix/dependency-cves-<YYYY-MM-DD>*'   # pick an unused name
git switch --no-track -c fix/dependency-cves-<YYYY-MM-DD> origin/main
```

`--no-track` matters: without it the branch tracks `main`, and a plain
`git push` targets `main`. If the working tree has uncommitted changes,
stop and ask; don't stash someone's work silently.

**Baseline, before editing anything.** The branch still matches `main`,
so run the suites of every component you're about to change and note
each one's test count and failures:

```bash
(cd backend/posts && ./mvnw -q clean)   # only if posts is one of them
./scripts/quality/quality-gate.sh <components>
```

Components are `posts`, `frontend` (the IMDB UI), `diary-ui-react`,
`diary-ui-angular` and `loaders`. Counts: Vitest and `ng test` print
them, pytest prints `N passed`, and for posts sum the reports, which
`clean` limits to this run:
`cat backend/posts/target/surefire-reports/*.txt | grep -o 'Tests run: [0-9]*' | awk '{s+=$3} END {print s}'`.
A suite that already fails here fails on `main` too: tell the user
before going on, since it can't count as a regression later.

## 3. Fix, by ecosystem

Pick the smallest change that reaches a fixed version. Use the fixed
versions from the helper; check the target exists before using it.

**Maven, `backend/posts/pom.xml`** (Spring Boot parent manages most versions)

1. If the package is managed by the Spring Boot parent (Tomcat, Spring,
   Jackson, Netty and most others), prefer a Boot **patch** release that
   manages a fixed version. A Boot release can lag a fix, so check what
   it pins before choosing:
   ```bash
   curl -s https://repo1.maven.org/maven2/org/springframework/boot/spring-boot-dependencies/<v>/spring-boot-dependencies-<v>.pom \
     | grep -E '<(tomcat|spring-security|jackson-bom)\.version>'
   curl -s https://repo1.maven.org/maven2/org/springframework/boot/spring-boot-dependencies/maven-metadata.xml \
     | grep -o '<version>4\.1\.[0-9]*</version>' | tail -3
   ```
2. If no Boot patch has it yet, override the managed version property in
   `<properties>` (for example `<tomcat.version>`), with a short comment
   naming the advisory, to remove at the next Boot upgrade.
3. Otherwise bump the dependency's own `<version>`.
4. Confirm what resolves:
   `JAVA_HOME=$(/usr/libexec/java_home -v 25) ./mvnw dependency:list -DincludeArtifactIds=<ids>`
   (not with `-q`, which hides the list).

A Boot **minor** or **major** upgrade needs the user's OK first.

**npm, the three `package-lock.json` files**

1. `npm ls <pkg>` to see who pulls it in.
2. If the fixed version is inside the parents' ranges:
   `npm update <pkg>`. Only the lockfile changes. Check the lockfile diff:
   it may move the package's own dependencies too, which is fine;
   anything unrelated is not.
3. If the fix needs a version outside the range (often a major), first
   look for a newer version of the **parent** that depends on the fix.
   Otherwise add a scoped override in `package.json`, as the Angular apps
   do for Stryker:
   ```json
   "overrides": { "<parent>": { "<pkg>": "^<fixed>" } }
   ```
   then `npm install`. An override is temporary: ask the user first, and
   once they agree, save a project memory naming it and when to remove
   it (like the existing Stryker overrides memory).
4. A direct dependency's major upgrade needs the user's OK first.

**pip, `backend/imdb-data-python/requirements.txt`:** bump the pin to the
lowest fixed version on the same major line.

**Semgrep ERROR findings:** fix the code, following `.claude/rules/` for
that kind of file. Suppressing one (`# nosemgrep: <rule-id>` with a
one-line reason) needs the user's OK, as does a finding that turns out
to be a false positive.

**Images** (only when the user asks, since they're report-only): bump
the base image tag in the Dockerfile or `docker-compose.yml` to a newer
patch, or, for Alpine images that lag their distro, an
`apk upgrade --no-cache` layer, as the diary Dockerfiles do. Verify with
`docker compose build <service>`.

## 4. Verify: no regressions

An upgrade can break what already works without failing any new test,
so every step here is required unless it says when it applies. From the
repo root:

1. **Full suites.** `(cd backend/posts && ./mvnw -q clean)` if posts
   changed, then `./scripts/quality/quality-gate.sh`. It runs the whole
   suite of every touched component (Testcontainers included for posts),
   not just new tests. Expect 0 failures and the baseline's test count.
   A lower count means tests stopped running, which happens after a
   framework or test-runner upgrade: find out why before going on.
2. **Builds.** `npm run build` in each npm app touched.
3. **End to end.** Run `./scripts/quality/e2e-diary-react.sh` when
   anything under `backend/posts/` or `frontend/diary-cya-ui-react/`, or
   `docker-compose.yml`, changed: the same rule CI uses to run it. It
   builds the posts and React diary images and drives the diary, plus
   one IMDB API check, against the upgraded API on a throwaway stack.
   Never point tests at the real stack.
4. **Images.** Build the image of each component whose dependencies or
   Dockerfile changed, under a throwaway tag, so the real stack's images
   stay as they are, then remove it:
   ```bash
   docker build -q -t fix-vulns/<name> <context>   # e.g. fix-vulns/posts backend/posts
   docker image rm fix-vulns/<name>
   ```
   Contexts: `backend/posts`, `frontend/imdb-ui-angular`,
   `frontend/diary-cya-ui-react`, `frontend/diary-cya-ui-angular`,
   `backend/imdb-data-python`. Step 3 already covers posts and the React
   diary when it ran.
5. **What isn't covered.** The IMDB UI and the Angular diary have no
   end-to-end tests. If their runtime dependencies changed, or posts did
   (they call its API), tell the user so and suggest a quick manual check
   of the screens that use the changed code.
6. **Re-scan.** `./scripts/quality/security-scan.sh` re-scans the changed
   manifests and must PASS with 0 blocking. It doesn't re-scan untouched
   manifests; the weekly `--all` run on `main` does.

When a test fails, check whether it failed in the baseline. If it did,
it isn't a regression: report it separately. If it didn't, the upgrade
broke it: fix the code for the new version, or choose a different
target version, and report the failure with its output if neither
works. Don't weaken a test or the threshold to get through.

## 5. Report and stop

Tell the user:

- what failed and where (run link or local), and that the image table
  is report-only if it came up;
- each fix: package, from, to, advisory IDs, CVSS, and why that version
  (for example "Boot 4.1.3 still pinned the vulnerable Tomcat");
- findings left alone and why (below threshold, needs a major, no fix
  published);
- the checks run and their results: each suite's test count against
  the baseline, the builds, the end-to-end run, the image builds and the
  re-scan, plus any check skipped and why;
- what the tests don't cover (step 4.5), and any failure that was
  already in the baseline;
- any override or temporary change that must be removed later.

Then ask, in a paragraph of its own, whether to commit on the branch,
push it and open a PR against `main`.

When the user agrees:

- **Commit:** `fix(deps): <what>`, a body listing each package, from
  and to, with its advisory, ending with the repo's co-author line.
- **Push:** `git push -u origin <branch>`.
- **PR body:** link the failed run, give a table (package, was, now,
  advisory, CVSS), what was left out and why, and the checks with
  results, ending with the repo's PR attribution line.
- Report the PR link and that its CI is running.
