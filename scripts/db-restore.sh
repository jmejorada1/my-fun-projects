#!/usr/bin/env bash
# Replaces the whole posts-db database (every domain) with a dump made by
# db-backup.sh. The dump is restored into a scratch database first and
# swapped in only if that works, so a bad dump leaves the current data
# alone. posts is stopped for the swap and started again afterwards.
# Postgres must be running. Asks for confirmation unless -y.
# --scratch-only stops after the scratch restore, for db-verify-backup.sh.
#
# Usage:
#   ./scripts/db-restore.sh <file>        # prompts for confirmation
#   ./scripts/db-restore.sh <file> -y     # skip the prompt
#   ./scripts/db-restore.sh <file> --scratch-only   # restore into posts-db-restoring only

if [ -n "${ZSH_VERSION:-}" ] || { [ -n "${BASH_VERSION:-}" ] && [ "${BASH_SOURCE[0]}" != "${0}" ]; }; then
  echo "Run this directly — ./scripts/db-restore.sh — don't source it with '.' or 'source'." >&2
  return 1 2>/dev/null || exit 1
fi

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
source "$SCRIPT_DIR/lib-db.sh"

usage() {
  echo "Usage: $(basename "$0") <file> [-y|--yes] [--scratch-only]"
  echo "  Replaces the whole posts-db database with <file>, a dump from db-backup.sh."
  echo "  -y, --yes       Skip the confirmation prompt."
  echo "  --scratch-only  Restore into $RESTORE_DB and stop there; $DB_NAME isn't touched."
}

FILE=""
SKIP_CONFIRM=false
SCRATCH_ONLY=false
for arg in "$@"; do
  case "$arg" in
    -h|--help) usage; exit 0 ;;
    -y|--yes) SKIP_CONFIRM=true ;;
    --scratch-only) SCRATCH_ONLY=true ;;
    -*) usage >&2; exit 1 ;;
    *)
      [ -z "$FILE" ] || { usage >&2; exit 1; }
      FILE="$arg"
      ;;
  esac
done
[ -n "$FILE" ] || { usage >&2; exit 1; }
[ -f "$FILE" ] && [ -r "$FILE" ] || { echo "Can't read $FILE" >&2; exit 1; }
FILE="$(cd "$(dirname "$FILE")" && pwd)/$(basename "$FILE")"
cd "$ROOT_DIR"

if ! service_running postgres; then
  echo "Postgres isn't running. Start it with ./scripts/docker-run.sh (or docker compose up -d postgres) first." >&2
  exit 1
fi

if ! docker compose exec -T postgres pg_restore --list <"$FILE" >/dev/null; then
  echo "$FILE isn't a readable pg_dump custom-format dump. Nothing was changed." >&2
  exit 1
fi

if [ "$SKIP_CONFIRM" = false ] && [ "$SCRATCH_ONLY" = false ]; then
  echo "This replaces the entire $DB_NAME database, every domain, with:"
  echo "  $FILE"
  echo "Anything not in that dump is lost. Run ./scripts/db-backup.sh first if you might want it."
  echo
  if [ ! -t 0 ]; then
    echo "Not running in an interactive terminal — pass -y/--yes to confirm non-interactively." >&2
    exit 1
  fi
  read -r -p "Continue? [y/N] " REPLY
  case "$REPLY" in
    [yY]|[yY][eE][sS]) ;;
    *) echo "Aborted — nothing was changed."; exit 1 ;;
  esac
fi

echo "Restoring into a scratch database..."
db_psql -d postgres -c "DROP DATABASE IF EXISTS \"$RESTORE_DB\"" -c "CREATE DATABASE \"$RESTORE_DB\"" || exit 1
if ! docker compose exec -T postgres pg_restore -U "$DB_USER" -d "$RESTORE_DB" --exit-on-error <"$FILE"; then
  db_psql -d postgres -c "DROP DATABASE IF EXISTS \"$RESTORE_DB\""
  echo "Restore failed. $DB_NAME wasn't touched." >&2
  exit 1
fi

if [ "$SCRATCH_ONLY" = true ]; then
  echo "Restored $FILE into $RESTORE_DB. $DB_NAME wasn't touched."
  exit 0
fi

posts_was_running=false
service_running posts && posts_was_running=true
[ "$posts_was_running" = true ] && { docker compose stop posts || exit 1; }

echo "Swapping it in for $DB_NAME..."
if ! db_psql -d postgres \
  -c "DROP DATABASE IF EXISTS \"$DB_NAME\" WITH (FORCE)" \
  -c "ALTER DATABASE \"$RESTORE_DB\" RENAME TO \"$DB_NAME\""; then
  echo "The swap failed. Check the databases with: docker compose exec postgres psql -U $DB_USER -l" >&2
  exit 1
fi

[ "$posts_was_running" = true ] && docker compose start posts
echo "Restored $DB_NAME from $FILE"
