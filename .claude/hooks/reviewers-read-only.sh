#!/usr/bin/env bash
# PreToolUse hook (Bash, see .claude/settings.json): keeps the review agents
# read-only, which their tool lists can't enforce. It allows a short list of
# read commands and blocks the rest: a guardrail against mistakes, not a sandbox.
# Lives in settings, not agent frontmatter: frontmatter hooks skip `claude -p`.

set -f
input=$(cat)
agent=$(jq -r '.agent_type // empty' <<<"$input")
case "$agent" in
  code-reviewer|security-auditor|test-reviewer) ;;
  *) exit 0 ;;
esac

block() {
  echo "Blocked for $agent, which is read-only: $1. Use the Read, Grep and Glob tools, or a read command (git diff/log/show, grep, cat, head, sed -n, ls, find, wc). Quote patterns with single quotes." >&2
  exit 2
}

check_git() {
  while [ "${1:-}" = --no-pager ] || [ "${1:-}" = -C ]; do
    [ "$1" = -C ] && shift
    shift
  done
  [[ " $* " == *" --output"* ]] && block "git --output writes a file"
  case "${1:-}" in
    diff|log|show|status|ls-files|ls-tree|rev-parse|rev-list|merge-base|blame|cat-file|grep|shortlog|describe|name-rev) ;;
    *) block "git ${1:-} isn't a read command" ;;
  esac
}

check_segment() {
  [ $# -eq 0 ] && return
  case "$1" in
    cat|head|tail|grep|rg|ls|wc|uniq|cut|tr|diff|jq|nl|stat|file|echo|printf|pwd|cd|basename|dirname|true) ;;
    sed) [[ " $* " =~ \ -[a-zA-Z]*i || " $* " == *" --in-place"* ]] && block "sed -i edits files" ;;
    sort) [[ " $* " =~ \ -[a-zA-Z]*o || " $* " == *" --output"* ]] && block "sort -o writes a file" ;;
    find) [[ " $* " =~ \ -(delete|exec|execdir|ok|okdir|fprint|fprint0|fprintf|fls)\  ]] && block "find ${BASH_REMATCH[0]}" ;;
    git) shift; check_git "$@" ;;
    ./scripts/security-scan.sh|scripts/security-scan.sh)
      [ "$agent" = security-auditor ] || block "only security-auditor runs the scan" ;;
    *) block "'$1' isn't on the read-only list" ;;
  esac
}

# Single-quoted text can't expand, so dropping it lets patterns like 'a|b' through.
cmd=$(jq -r '.tool_input.command // empty' <<<"$input" | sed "s/'[^']*'/''/g")
cmd=$(sed -E 's#[0-9]*>[[:space:]]*/dev/null|[0-9]*>&[0-9]##g' <<<"$cmd")

[[ $cmd == *'>'* ]] && block "output redirection writes a file"
[[ $cmd == *'$('* || $cmd == *'`'* ]] && block "command substitution can run anything"

cmd=${cmd//&&/;}; cmd=${cmd//||/;}; cmd=${cmd//|/;}; cmd=${cmd//&/;}; cmd=${cmd//$'\n'/;}
IFS=';' read -ra segments <<<"$cmd"
for segment in "${segments[@]}"; do
  check_segment $segment
done
exit 0
