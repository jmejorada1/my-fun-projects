#!/usr/bin/env bash
# Tests for require-fresh-security-scan.sh: builds a throwaway git repo, pipes
# PreToolUse JSON into the hook and checks allow (0) / block (2).
# Run: bash .claude/hooks/test-require-fresh-security-scan.sh
hook="$(cd "$(dirname "$0")" && pwd)/require-fresh-security-scan.sh"
lib="$(cd "$(dirname "$0")/../../scripts/quality" && pwd)/lib-tools.sh"
pass=0 fail=0

repo=$(mktemp -d)
transcript=$(mktemp)
nojq=$(mktemp -d)
trap 'rm -rf "$repo" "$transcript" "$nojq"' EXIT

cd "$repo" || exit 1
mkdir -p scripts/quality && cp "$lib" scripts/quality/
printf '.quality/\n' >.gitignore
echo a >a.txt
git init -q && git add -A && git -c user.name=t -c user.email=t@t commit -qm init
printf '%s\n' \
  '{"toolUseResult":{"agentId":"aaud1","agentType":"security-auditor"}}' \
  '{"toolUseResult":{"agentId":"acode1","agentType":"code-reviewer"}}' >"$transcript"

stamp() {
  mkdir -p .quality
  (ROOT_DIR=$repo; source scripts/quality/lib-tools.sh; printf 'tree=%s\nbase=main\n' "$(worktree_hash)" >.quality/security-scan.stamp)
}

t() {
  local want=$1 tool=$2 tool_input=$3 tp=${4-$transcript} got
  jq -n --arg t "$tool" --argjson i "$tool_input" --arg tp "$tp" \
    '{hook_event_name:"PreToolUse",tool_name:$t,tool_input:$i,transcript_path:$tp}' |
    CLAUDE_PROJECT_DIR="$repo" PATH="${hook_path:-$PATH}" "$hook" >/dev/null 2>&1
  got=$?
  if [ "$got" = "$want" ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL want=$want got=$got [$tool] $tool_input"; fi
}

A=0 B=2
launch_sa='{"subagent_type":"security-auditor","description":"d","prompt":"p"}'
launch_cr='{"subagent_type":"code-reviewer","description":"d","prompt":"p"}'
msg_sa='{"to":"aaud1","summary":"s","message":"VERIFY: S1"}'
msg_sa_name='{"to":"security-auditor","summary":"s","message":"VERIFY: S1"}'
msg_cr='{"to":"acode1","summary":"s","message":"VERIFY: C1"}'
msg_unknown='{"to":"azzz9","summary":"s","message":"hi"}'

# No scan yet: only calls that reach the auditor are blocked
t $B Agent "$launch_sa"
t $B SendMessage "$msg_sa"
t $B SendMessage "$msg_sa_name"
t $A Agent "$launch_cr"
t $A SendMessage "$msg_cr"
t $A SendMessage "$msg_unknown"
t $A Bash '{"command":"ls"}'

# Fresh scan
stamp
t $A Agent "$launch_sa"
t $A SendMessage "$msg_sa"

# Ignored files don't count as changes
echo x >.quality/semgrep.txt
t $A Agent "$launch_sa"

# Tracked edit, untracked file, and commit each make the scan stale
echo b >>a.txt
t $B Agent "$launch_sa"
t $B SendMessage "$msg_sa"
t $A Agent "$launch_cr"
stamp
t $A Agent "$launch_sa"
echo new >b.txt
t $B Agent "$launch_sa"
stamp
t $A Agent "$launch_sa"
git add -A && git -c user.name=t -c user.email=t@t commit -qm more
t $B Agent "$launch_sa"
stamp
t $A Agent "$launch_sa"

# A stamp without a tree line counts as no scan
printf 'base=main\n' >.quality/security-scan.stamp
t $B Agent "$launch_sa"

# An agent ID the transcript can't resolve is let through
t $A SendMessage "$msg_sa" "$repo/missing.jsonl"

# Without a working jq, anything that may reach the auditor is blocked
printf '#!/bin/sh\nexit 127\n' >"$nojq/jq"
chmod +x "$nojq/jq"
hook_path="$nojq:$PATH"
t $B Agent "$launch_sa"
t $B SendMessage "$msg_cr"
t $A Agent "$launch_cr"
hook_path=

echo "passed $pass, failed $fail"
[ "$fail" = 0 ]
