#!/usr/bin/env bash
# SessionStart hook (matcher "compact", see .claude/settings.json): after a
# compaction, adds the live git and PR state to the context, since a summary
# can be stale or wrong about which branch is checked out, what is uncommitted
# and which PRs are open or merged. Never blocks: on any problem it adds less.

GH_TIMEOUT=${POST_COMPACT_GH_TIMEOUT:-8}

input=$(cat)
jq -n 1 >/dev/null 2>&1 || exit 0
cwd=$(jq -r '.cwd // empty' <<<"$input" 2>/dev/null)
cd "${cwd:-${CLAUDE_PROJECT_DIR:-.}}" 2>/dev/null || exit 0
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0

# gh goes over the network; perl's alarm bounds it without GNU timeout.
gh_bounded() {
  command -v gh >/dev/null || return 1
  perl -e 'alarm shift; exec @ARGV' "$GH_TIMEOUT" gh "$@" 2>/dev/null
}

section() {
  printf '\n%s:\n%s\n' "$1" "${2:-(none)}"
}

dirty=$(git status --short)
dirty_count=$(grep -c . <<<"$dirty")
[ "$dirty_count" -gt 40 ] && dirty="$(head -40 <<<"$dirty")
... and $((dirty_count - 40)) more"

branch_pr=$(gh_bounded pr view --json number,state,title \
  --jq '"#\(.number) \(.state): \(.title)"') || branch_pr="(none found, or gh unavailable)"
open_prs=$(gh_bounded pr list --author @me --state open --limit 10 \
  --json number,title,headRefName --jq '.[] | "#\(.number) \(.title) [\(.headRefName)]"') ||
  open_prs="(gh unavailable)"

context="Live repo state after compaction (trust this over the summary where they differ):"
context+=$(section "Branch" "$(git status --short --branch | head -1)")
context+=$(section "Uncommitted changes ($dirty_count)" "$dirty")
context+=$(section "Last commits on this branch" "$(git log --oneline -5 2>/dev/null)")
context+=$(section "PR for this branch" "$branch_pr")
context+=$(section "My open PRs" "$open_prs")

jq -n --arg c "$context" \
  '{hookSpecificOutput: {hookEventName: "SessionStart", additionalContext: $c}}'
