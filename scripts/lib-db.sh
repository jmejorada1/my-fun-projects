# Shared helpers for db-backup.sh, db-restore.sh, db-verify-backup.sh and
# the wipe guard in docker-shutdown.sh and docker-hard-clean.sh. Source it,
# don't run it.
# Expects the caller to have cd'd to the repo root.

DB_NAME=posts-db
RESTORE_DB="$DB_NAME-restoring"
DB_USER=postgres
DIARY_DOMAIN=diary/cya
KEEP_BACKUPS=10

# The environment wins over .env, as it does for docker compose.
backup_dir() {
  local dir="${BACKUP_DIR:-}"
  if [ -z "$dir" ] && [ -f .env ]; then
    dir="$(set -a && . ./.env >/dev/null 2>&1; printf '%s' "${BACKUP_DIR:-}")"
  fi
  dir="${dir:-$HOME/my-fun-projects-backups}"
  printf '%s' "${dir/#\~/$HOME}"
}

service_running() {
  docker compose ps --status running --services 2>/dev/null | grep -qx "$1"
}

# Runs SQL in the postgres container. Extra args go to psql.
db_psql() {
  docker compose exec -T -e PGOPTIONS='-c client_min_messages=warning' postgres \
    psql -U "$DB_USER" -X -q -v ON_ERROR_STOP=1 "$@"
}

# Counts soft-deleted posts too: they're still real data. Reads 0 while the
# domain doesn't exist.
diary_post_count() {
  db_psql -d "$DB_NAME" -tA -c \
    "SELECT count(*) FROM posts.post p JOIN posts.domain d ON d.id = p.domain_id WHERE d.name = '$DIARY_DOMAIN'"
}

refuse_unless_forced() {
  local force="$1" reason="$2"
  if [ "$force" = true ]; then
    echo "Can't check for diary posts ($reason). Wiping anyway, as --force asked."
    return 0
  fi
  echo "Refusing to wipe: can't check for diary posts to back up ($reason)." >&2
  echo "Start Postgres (docker compose up -d postgres) and retry, or pass --force to wipe without a backup." >&2
  return 1
}

# Spec Q5: before the database volume is deleted, back up if diary/cya has
# posts, and cancel the wipe if that backup fails. --force only covers the
# case where Postgres can't be checked; it never skips a backup that can run.
guard_wipe() {
  local force="$1" count
  service_running postgres || { refuse_unless_forced "$force" "Postgres isn't running"; return; }
  count="$(diary_post_count 2>/dev/null)" || { refuse_unless_forced "$force" "the post count query failed"; return; }
  case "$count" in
    ''|*[!0-9]*) refuse_unless_forced "$force" "the post count query returned '$count'"; return ;;
    0) return 0 ;;
  esac
  echo "$DIARY_DOMAIN has $count posts. Backing up before the wipe..."
  if ! ./scripts/db-backup.sh; then
    echo "The backup failed, so the wipe is cancelled. Nothing was deleted." >&2
    return 1
  fi
}
