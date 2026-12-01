#!/usr/bin/env bash
# PreToolUse hook (Bash, see .claude/settings.json): keeps the review agents
# read-only, which their tool lists can't enforce. It allows a short list of
# read commands and blocks the rest: a guardrail against mistakes, not a sandbox.
# Lives in settings, not agent frontmatter: frontmatter hooks skip `claude -p`.

set -f
reviewers='code-reviewer|security-auditor|test-reviewer'
input=$(cat)

# Without jq the commands can't be checked, so fail closed for reviewers only.
if ! agent=$(jq -r '.agent_type // empty' <<<"$input" 2>/dev/null); then
  raw_reviewer="\"agent_type\" *: *\"($reviewers)\""
  [[ $input =~ $raw_reviewer ]] || exit 0
  echo "Blocked: reviewers-read-only.sh needs jq to check reviewer commands, and jq is missing or failed. Ask the user to install jq." >&2
  exit 2
fi
[[ $agent =~ ^($reviewers)$ ]] || exit 0

block() {
  echo "Blocked for $agent, which is read-only: $1. Use the Read, Grep and Glob tools, or a read command (git diff/log/show, grep, cat, head, tail, ls, find, wc). Quote patterns with single quotes." >&2
  exit 2
}

# Quoted text can't run anything, so dropping it lets patterns like 'a|b' through.
# Double quotes holding $ or ` stay, for the substitution check below.
strip_quotes() {
  local rest=$1 out='' token
  local re=$'^([^\\\\\'"]*)(\\\\.|\'[^\']*\'|"([^"\\\\]|\\\\.)*")(.*)$'
  while [[ $rest =~ $re ]]; do
    token=${BASH_REMATCH[2]}
    rest=${BASH_REMATCH[4]}
    out+=${BASH_REMATCH[1]}
    case $token in
      \\$'\n') ;;
      \\*) out+=_ ;;
      \'*) out+="''" ;;
      *[\$\`]*) out+=$token ;;
      *) out+='""' ;;
    esac
  done
  printf '%s' "$out$rest"
}

count_operands() {
  local n=0 arg
  for arg; do [[ $arg == -* ]] || n=$((n + 1)); done
  echo "$n"
}

check_git() {
  while [ "${1:-}" = --no-pager ] || [ "${1:-}" = -C ]; do
    [ "$1" = -C ] && shift
    shift
  done
  [[ " $* " == *" --output"* ]] && block "git --output writes a file"
  [[ ${1:-} == grep && " $* " =~ \ (-[a-zA-Z]*O|--open-files-in-pager) ]] && block "git grep -O runs a program"
  case "${1:-}" in
    diff|log|show|status|ls-files|ls-tree|rev-parse|rev-list|merge-base|blame|cat-file|grep|shortlog|describe|name-rev) ;;
    *) block "git ${1:-} isn't a read command" ;;
  esac
}

check_segment() {
  [ $# -eq 0 ] && return
  case "$1" in
    cat|head|tail|grep|ls|wc|cut|tr|diff|jq|nl|stat|echo|printf|pwd|cd|basename|dirname|true) ;;
    rg) [[ " $* " == *" --pre"* || " $* " == *" --hostname-bin"* ]] && block "rg --pre and --hostname-bin run programs" ;;
    sort) [[ " $* " =~ \ -[a-zA-Z]*o || " $* " == *" --output"* || " $* " == *" --compress-program"* ]] && block "sort -o writes a file and --compress-program runs one" ;;
    uniq) [ "$(count_operands "${@:2}")" -lt 2 ] || block "uniq writes its second file" ;;
    file) [[ " $* " =~ \ -[a-zA-Z]*C || " $* " == *" --compile"* ]] && block "file -C writes a file" ;;
    find) [[ " $* " =~ \ -(delete|exec|execdir|ok|okdir|fprint|fprint0|fprintf|fls)\  ]] && block "find ${BASH_REMATCH[0]}" ;;
    git) shift; check_git "$@" ;;
    ./scripts/security-scan.sh|scripts/security-scan.sh)
      [ "$agent" = security-auditor ] || block "only security-auditor runs the scan" ;;
    *) block "'$1' isn't on the read-only list" ;;
  esac
}

cmd=$(strip_quotes "$(jq -r '.tool_input.command // empty' <<<"$input")")
cmd=$(sed -E 's#[0-9]*>[[:space:]]*/dev/null|[0-9]*>&[0-9]##g' <<<"$cmd")

[[ $cmd == *'>'* ]] && block "output redirection writes a file"
[[ $cmd == *'$('* || $cmd == *'`'* || $cmd == *'<('* ]] && block "command or process substitution can run anything"

cmd=${cmd//&&/;}; cmd=${cmd//||/;}; cmd=${cmd//|/;}; cmd=${cmd//&/;}; cmd=${cmd//$'\n'/;}
IFS=';' read -ra segments <<<"$cmd"
for segment in "${segments[@]}"; do
  check_segment $segment
done
exit 0
