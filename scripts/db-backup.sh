#!/usr/bin/env bash
# Backs up the whole posts-db database (every domain) with `pg_dump -Fc`
# into BACKUP_DIR (from .env; default ~/my-fun-projects-backups), as
# posts-db-<timestamp>.dump with mode 600, and keeps the newest 10.
# Postgres must be running. Restore one with ./scripts/db-restore.sh.
#
# Usage:
#   ./scripts/db-backup.sh

if [ -n "${ZSH_VERSION:-}" ] || { [ -n "${BASH_VERSION:-}" ] && [ "${BASH_SOURCE[0]}" != "${0}" ]; }; then
  echo "Run this directly — ./scripts/db-backup.sh — don't source it with '.' or 'source'." >&2
  return 1 2>/dev/null || exit 1
fi

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"
source "$SCRIPT_DIR/lib-db.sh"

usage() {
  echo "Usage: $(basename "$0")"
  echo "  Dumps posts-db into BACKUP_DIR (mode 600) and keeps the newest $KEEP_BACKUPS dumps."
}

case "${1:-}" in
  -h|--help) usage; exit 0 ;;
  '') ;;
  *) usage >&2; exit 1 ;;
esac

if ! service_running postgres; then
  echo "Postgres isn't running. Start it with ./scripts/docker-run.sh (or docker compose up -d postgres) first." >&2
  exit 1
fi

dir="$(backup_dir)"
case "$dir/" in
  "$ROOT_DIR"/*)
    echo "BACKUP_DIR ($dir) is inside the repo, where a dump could be committed. Set it to a folder outside the repo in .env." >&2
    exit 1
    ;;
esac

umask 077
mkdir -p "$dir" || exit 1

new_file() { printf '%s/posts-db-%s.dump' "$dir" "$(date +%Y%m%d-%H%M%S)"; }
file="$(new_file)"
while [ -e "$file" ]; do
  sleep 1
  file="$(new_file)"
done

partial="$file.partial"
if ! docker compose exec -T postgres pg_dump -U "$DB_USER" -d "$DB_NAME" -Fc >"$partial" \
  || ! docker compose exec -T postgres pg_restore --list <"$partial" >/dev/null; then
  rm -f "$partial"
  echo "Backup failed; no dump was written." >&2
  exit 1
fi
chmod 600 "$partial" && mv "$partial" "$file" || exit 1
echo "Backed up posts-db to $file"

# Timestamped names sort oldest first, so everything after the newest
# KEEP_BACKUPS (in reverse order) goes.
find "$dir" -maxdepth 1 -name 'posts-db-*.dump' | sort -r | tail -n +$((KEEP_BACKUPS + 1)) |
  while IFS= read -r old; do
    rm -f -- "$old" && echo "Removed old backup $old"
  done
