#!/usr/bin/env bash
# PreToolUse hook (Agent|SendMessage, see .claude/settings.json): blocks
# launching or messaging security-auditor until scripts/quality/security-scan.sh has
# run on the current working tree, so the auditor never triages missing or
# stale results. It checks that the scan ran, not what it found.

auditor=security-auditor
input=$(cat)

# Without jq the target can't be read, so fail closed for anything that may reach the auditor.
if ! tool=$(jq -r '.tool_name // empty' <<<"$input" 2>/dev/null); then
  [[ $input == *"\"$auditor\""* || $input =~ \"tool_name\"\ *:\ *\"SendMessage\" ]] || exit 0
  echo "Blocked: require-fresh-security-scan.sh needs jq to tell whether this call reaches $auditor, and jq is missing or failed. Ask the user to install jq." >&2
  exit 2
fi

# SendMessage names an agent by ID; the transcript records each ID's agent type.
reaches_auditor() {
  local to transcript
  case $tool in
    Agent) [ "$(jq -r '.tool_input.subagent_type // empty' <<<"$input")" = "$auditor" ] ;;
    SendMessage)
      to=$(jq -r '.tool_input.to // empty' <<<"$input")
      transcript=$(jq -r '.transcript_path // empty' <<<"$input")
      [ "$to" = "$auditor" ] && return 0
      [ -n "$to" ] && [ -f "$transcript" ] || return 1
      grep -F -e "\"agentId\":\"$to\"" "$transcript" | grep -q -F -e "\"agentType\":\"$auditor\""
      ;;
    *) return 1 ;;
  esac
}
reaches_auditor || exit 0

ROOT_DIR=${CLAUDE_PROJECT_DIR:-$PWD}
cd "$ROOT_DIR" && source scripts/quality/lib-tools.sh || {
  echo "Blocked: require-fresh-security-scan.sh couldn't load scripts/quality/lib-tools.sh from $ROOT_DIR." >&2
  exit 2
}

scanned=$(sed -n 's/^tree=//p' "$OUT_DIR/security-scan.stamp" 2>/dev/null)
[ -n "$scanned" ] && [ "$scanned" = "$(worktree_hash)" ] && exit 0

reason="the code changed since the last scan"
[ -n "$scanned" ] || reason="no scan result was found"
echo "Blocked: $auditor triages the results of scripts/quality/security-scan.sh, and $reason. Run ./scripts/quality/security-scan.sh --base <BASE_REF> yourself, then retry." >&2
exit 2
