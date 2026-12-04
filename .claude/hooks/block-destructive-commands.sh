#!/usr/bin/env bash
# PreToolUse hook (Bash, see .claude/settings.json): stops spec-implementer and
# spec-planner from committing, pushing, discarding uncommitted work or deleting
# data. The pipeline never commits, so one reset or clean wipes the whole run.
# A guardrail against mistakes, not a sandbox. Reviewers have their own
# allowlist (reviewers-read-only.sh); the main session isn't checked.

set -f
writers='spec-implementer|spec-planner'
input=$(cat)

# Without jq the commands can't be checked, so fail closed for these agents only.
if ! agent=$(jq -r '.agent_type // empty' <<<"$input" 2>/dev/null); then
  raw_writer="\"agent_type\" *: *\"($writers)\""
  [[ $input =~ $raw_writer ]] || exit 0
  echo "Blocked: block-destructive-commands.sh needs jq to check this agent's commands, and jq is missing or failed. Ask the user to install jq." >&2
  exit 2
fi
[[ $agent =~ ^($writers)$ ]] || exit 0

block() {
  echo "Blocked for $agent: $1. The pipeline never commits, pushes or discards work; the user does that after review. If you need this, stop and say so in your report." >&2
  exit 2
}

# Words that come before the real command: env assignments, options, numbers
# (timeout 60) and wrappers that run the rest of the line.
wrappers=' sudo command env nohup time exec nice timeout xargs bash sh zsh '

# git subcommands that can't commit, push or discard work.
git_allowed=' diff log show status ls-files ls-tree rev-parse rev-list merge-base blame cat-file grep shortlog describe name-rev check-ignore mv '

# Pattern, reason. Matched against " <command> <args> ".
rules=(
  '^ rm( [^ ]+)* (-[a-zA-Z]*[rR][a-zA-Z]*|--recursive) '   'recursive rm can delete uncommitted work. Delete files one by one, or use mvn clean or npm ci for build output'
  '^ find .* -delete '                                     'find -delete can delete uncommitted work'
  '^ (docker|k8s)-shutdown\.sh .*--all '                   '--all deletes the database'
  '^ docker-(hard-clean|clean-rebuild)\.sh '               'it deletes the database volume'
  '^ db-restore\.sh '                                      'it replaces the whole database'
  '^ docker( [^ ]+)* (volume (rm|prune)|system prune) '    'it deletes Docker volumes, including the database'
  '^ docker( [^ ]+)* compose( [^ ]+)* down( [^ ]+)* (-v|--volumes) ' 'down -v deletes the database volume'
  '^ kubectl( [^ ]+)* delete '                             'kubectl delete can remove the imdb namespace and its data'
)

check_git() {
  while [ $# -gt 0 ]; do
    case $1 in
      -C|-c) shift; shift ;;
      -*) shift ;;
      *) break ;;
    esac
  done
  [[ $git_allowed == *" ${1:-} "* ]] || block "git ${1:-} can commit, push or discard work"
}

check_segment() {
  local words i=0 n cmd s r
  read -ra words <<<"$1"
  n=${#words[@]}
  while [ "$i" -lt "$n" ]; do
    case ${words[i]} in
      *=*|-*|[0-9]*) ;;
      *) [[ $wrappers == *" ${words[i]} "* ]] || break ;;
    esac
    i=$((i + 1))
  done
  [ "$i" -lt "$n" ] || return 0

  cmd=${words[i]##*/}
  [ "$cmd" = git ] && check_git "${words[@]:i+1}"
  s=" $cmd ${words[*]:i+1} "
  for ((r = 0; r < ${#rules[@]}; r += 2)); do
    [[ $s =~ ${rules[r]} ]] && block "${rules[r+1]}"
  done
}

# Quotes and backslashes are dropped, so "git" push and g\it push still read as
# git push. Substitutions, groups, pipes and newlines all start a new command.
cmd=$(jq -r '.tool_input.command // empty' <<<"$input" | tr -d $'\'"\\\\' | tr $'|&(){}`\n' ';;;;;;;;')
IFS=';' read -ra segments <<<"$cmd"
for segment in "${segments[@]}"; do
  check_segment "$segment"
done
exit 0
