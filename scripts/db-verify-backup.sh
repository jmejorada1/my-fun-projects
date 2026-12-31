#!/usr/bin/env bash
# Checks that a backup restores whole: the T8 round trip in
# docs/specs/diary-cya-ui-react/spec.md, and the React diary plan's Phase 7
# check 4. Snapshots every post's revision and recorded time, every
# revision, and every screenshot's hash and size, in every domain; backs up
# with db-backup.sh; restores that dump with db-restore.sh; snapshots again
# and compares.
#
# By default the dump goes into a scratch database, so posts-db is never
# touched. --wipe deletes the Postgres volume instead and restores into a
# fresh one, as after a real loss; posts is stopped meanwhile.
#
# Usage:
#   ./scripts/db-verify-backup.sh             # restore into a scratch database
#   ./scripts/db-verify-backup.sh --wipe      # delete the volume and restore; prompts
#   ./scripts/db-verify-backup.sh --wipe -y   # skip the prompt
#
# Postgres must be running, and the database must hold at least one
# screenshot and one edited post. Set COMPOSE_PROJECT_NAME and BACKUP_DIR
# to run it on another Compose project, as e2e-diary-react.sh does.

if [ -n "${ZSH_VERSION:-}" ] || { [ -n "${BASH_VERSION:-}" ] && [ "${BASH_SOURCE[0]}" != "${0}" ]; }; then
  echo "Run this directly — ./scripts/db-verify-backup.sh — don't source it with '.' or 'source'." >&2
  return 1 2>/dev/null || exit 1
fi

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"
source "$SCRIPT_DIR/lib-db.sh"

PGDATA_PATH=/var/lib/postgresql/data

usage() {
  echo "Usage: $(basename "$0") [--wipe [-y|--yes]]"
  echo "  Backs up posts-db, restores the dump and compares the two."
  echo "  (no args)  Restore into a scratch database; posts-db isn't touched."
  echo "  --wipe     Delete the Postgres volume and restore into a fresh one."
  echo "  -y, --yes  With --wipe: skip the confirmation prompt."
}

WIPE=false
SKIP_CONFIRM=false
for arg in "$@"; do
  case "$arg" in
    -h|--help) usage; exit 0 ;;
    --wipe) WIPE=true ;;
    -y|--yes) SKIP_CONFIRM=true ;;
    *) usage >&2; exit 1 ;;
  esac
done

snapshot() {
  db_psql -d "$1" -tA -c "
    SELECT concat_ws(' ', 'post', id, revision, created_at) FROM posts.post
    UNION ALL
    SELECT concat_ws(' ', 'revision', post_id, revision_number, created_at, superseded_at)
      FROM posts.post_revision
    UNION ALL
    SELECT concat_ws(' ', 'attachment', id, post_id, size_bytes, sha256,
                     encode(sha256(content), 'hex'), created_at)
      FROM posts.post_attachment
    ORDER BY 1"
}

# An empty diff proves nothing without screenshots and revisions to compare.
require_something_to_compare() {
  local counts
  counts="$(db_psql -d "$DB_NAME" -tA -F ' ' -c \
    "SELECT (SELECT count(*) FROM posts.post_attachment), (SELECT count(*) FROM posts.post_revision)" 2>/dev/null)"
  case "$counts" in
    0\ *|*\ 0|'')
      echo "Nothing to compare: $DB_NAME needs at least one screenshot and one edited post (and migration V21)." >&2
      exit 1
      ;;
  esac
}

postgres_volume() {
  docker inspect -f "{{range .Mounts}}{{if eq .Destination \"$PGDATA_PATH\"}}{{.Name}}{{end}}{{end}}" \
    "$(docker compose ps -q postgres)"
}

confirm_wipe() {
  [ "$SKIP_CONFIRM" = true ] && return 0
  echo "This deletes the Postgres volume $1 and restores it from a backup taken first."
  echo "posts is stopped until the restore is done."
  if [ ! -t 0 ]; then
    echo "Not running in an interactive terminal — pass -y/--yes to confirm non-interactively." >&2
    exit 1
  fi
  read -r -p "Continue? [y/N] " REPLY
  case "$REPLY" in
    [yY]|[yY][eE][sS]) ;;
    *) echo "Aborted — nothing was changed."; exit 1 ;;
  esac
}

restore_into_scratch() {
  local status
  ./scripts/db-restore.sh "$1" --scratch-only || exit 1
  snapshot "$RESTORE_DB" >"$2"
  status=$?
  db_psql -d postgres -c "DROP DATABASE IF EXISTS \"$RESTORE_DB\""
  [ "$status" -eq 0 ] || exit 1
}

stopped_after_wipe() {
  echo "Stopped partway through. The backup is $1." >&2
  echo "Start Postgres (docker compose up -d --wait postgres), then: ./scripts/db-restore.sh $1 -y" >&2
  exit 1
}

wipe_and_restore() {
  local file="$1" volume="$2" posts_was_running=false
  service_running posts && posts_was_running=true
  [ "$posts_was_running" = true ] && { docker compose stop posts || exit 1; }
  echo "Deleting $volume..."
  docker compose rm -sf postgres || stopped_after_wipe "$file"
  docker volume rm "$volume" >/dev/null || stopped_after_wipe "$file"
  docker compose up -d --wait postgres || stopped_after_wipe "$file"
  ./scripts/db-restore.sh "$file" -y || stopped_after_wipe "$file"
  snapshot "$DB_NAME" >"$3" || stopped_after_wipe "$file"
  [ "$posts_was_running" = true ] && docker compose start posts
  return 0
}

if ! service_running postgres; then
  echo "Postgres isn't running. Start it with ./scripts/docker-run.sh (or docker compose up -d postgres) first." >&2
  exit 1
fi
require_something_to_compare

if [ "$WIPE" = true ]; then
  volume="$(postgres_volume)"
  [ -n "$volume" ] || { echo "Can't find the volume mounted at $PGDATA_PATH in postgres." >&2; exit 1; }
  confirm_wipe "$volume"
fi

work="$(mktemp -d)" || exit 1
trap 'rm -rf "$work"' EXIT

snapshot "$DB_NAME" >"$work/before.txt" || exit 1
backup_output="$(./scripts/db-backup.sh)" || exit 1
printf '%s\n' "$backup_output"
file="$(printf '%s\n' "$backup_output" | sed -n "s/^Backed up $DB_NAME to //p")"
[ -n "$file" ] || { echo "Can't tell which file db-backup.sh wrote." >&2; exit 1; }

if [ "$WIPE" = true ]; then
  wipe_and_restore "$file" "$volume" "$work/after.txt"
else
  restore_into_scratch "$file" "$work/after.txt"
fi

if ! diff "$work/before.txt" "$work/after.txt" >"$work/diff.txt"; then
  echo "Round trip FAILED: the restored data differs (< before, > after):" >&2
  head -n 40 "$work/diff.txt" >&2
  exit 1
fi
echo "Round trip OK: $(grep -c '^post ' "$work/before.txt") posts," \
  "$(grep -c '^revision ' "$work/before.txt") revisions and" \
  "$(grep -c '^attachment ' "$work/before.txt") screenshots match after the restore."
