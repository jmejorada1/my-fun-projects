#!/usr/bin/env bash
# Tests for post-compact-context.sh: builds a throwaway git repo, stubs gh on
# PATH, pipes SessionStart JSON into the hook and checks what it adds.
# Run: bash .claude/hooks/test-post-compact-context.sh
hook="$(cd "$(dirname "$0")" && pwd)/post-compact-context.sh"
pass=0 fail=0

repo=$(mktemp -d)
norepo=$(mktemp -d)
stubs=$(mktemp -d)
trap 'rm -rf "$repo" "$norepo" "$stubs"' EXIT

commit() { git -c user.name=t -c user.email=t@t commit -qm "$1"; }

cd "$repo" || exit 1
git init -q -b feature-x
echo a >a.txt && git add -A && commit "first subject"
echo b >b.txt && git add -A && commit "second subject"
echo dirty >>a.txt
echo new >untracked.txt

mkstub() { mkdir -p "$stubs/$1" && printf '#!/bin/sh\n%s\n' "$2" >"$stubs/$1/gh" && chmod +x "$stubs/$1/gh"; }
mkstub ok 'case "$2" in view) echo "#7 OPEN: stub pr title";; list) echo "#7 stub pr title [feature-x]";; esac'
mkstub broken 'exit 1'
mkstub slow 'exec sleep 30'
mkdir -p "$stubs/badjq" && printf '#!/bin/sh\nexit 127\n' >"$stubs/badjq/jq" && chmod +x "$stubs/badjq/jq"

run() {
  local dir=$1
  jq -n --arg d "$dir" '{hook_event_name:"SessionStart",source:"compact",cwd:$d}' |
    PATH="${stub_path:-$PATH}" "$hook" 2>/dev/null
}

check() {
  local name=$1 cond=$2
  if eval "$cond"; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL $name"; fi
}

context() { jq -r '.hookSpecificOutput.additionalContext' <<<"$out"; }

stub_path="$stubs/ok:$PATH"
out=$(run "$repo"); code=$?
check "exits 0" '[ "$code" = 0 ]'
check "SessionStart event" '[ "$(jq -r .hookSpecificOutput.hookEventName <<<"$out")" = SessionStart ]'
check "branch" 'context | grep -q "## feature-x"'
check "uncommitted count" 'context | grep -q "Uncommitted changes (2)"'
check "modified file" 'context | grep -q "M a.txt"'
check "untracked file" 'context | grep -q "?? untracked.txt"'
check "commit subjects" 'context | grep -q "second subject" && context | grep -q "first subject"'
check "branch PR" 'context | grep -q "#7 OPEN: stub pr title"'
check "open PRs" 'context | grep -q "#7 stub pr title \[feature-x\]"'

stub_path="$stubs/broken:$PATH"
out=$(run "$repo"); code=$?
check "gh failing: exits 0" '[ "$code" = 0 ]'
check "gh failing: branch PR fallback" 'context | grep -q "(none found, or gh unavailable)"'
check "gh failing: open PRs fallback" 'context | grep -qx "(gh unavailable)"'

stub_path="$stubs/slow:$PATH"
start=$SECONDS
out=$(POST_COMPACT_GH_TIMEOUT=1 run "$repo"); code=$?
check "gh hanging: exits 0" '[ "$code" = 0 ]'
check "gh hanging: bounded by timeout" '[ $((SECONDS - start)) -lt 10 ]'
check "gh hanging: still reports git state" 'context | grep -q "second subject"'

stub_path="$stubs/ok:$PATH"
for i in $(seq 1 45); do echo x >"many$i.txt"; done
out=$(run "$repo")
check "long status truncated" 'context | grep -q "\.\.\. and 7 more"'
check "long status count" 'context | grep -q "Uncommitted changes (47)"'
rm -f many*.txt

out=$(jq -n '{hook_event_name:"SessionStart",source:"compact"}' |
  CLAUDE_PROJECT_DIR="$repo" PATH="$stub_path" "$hook" 2>/dev/null)
check "no cwd: falls back to CLAUDE_PROJECT_DIR" 'context | grep -q "## feature-x"'

out=$(run "$norepo"); code=$?
check "outside a repo: exits 0" '[ "$code" = 0 ]'
check "outside a repo: no output" '[ -z "$out" ]'

out=$(run "$repo/does-not-exist"); code=$?
check "missing cwd: exits 0 with no output" '[ "$code" = 0 ] && [ -z "$out" ]'

stub_path="$stubs/badjq:$stubs/ok:$PATH"
out=$(run "$repo"); code=$?
check "broken jq: exits 0" '[ "$code" = 0 ]'
check "broken jq: no output" '[ -z "$out" ]'
stub_path=

echo "passed $pass, failed $fail"
[ "$fail" = 0 ]
