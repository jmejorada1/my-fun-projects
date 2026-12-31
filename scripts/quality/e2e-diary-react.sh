#!/usr/bin/env bash
# Playwright tests for the React diary, against a throwaway stack: its own
# Compose project (my-fun-projects-e2e), database volume and ports, so the
# tests never touch the real diary's data. The stack is built fresh, and its
# volume deleted afterwards. After a full run (no Playwright args), it
# also runs db-verify-backup.sh both ways on the data the tests left: the
# Phase 7 check 4 backup round trip.
#
# Usage:
#   ./scripts/quality/e2e-diary-react.sh                   # whole suite
#   ./scripts/quality/e2e-diary-react.sh login.e2e.ts      # args go to `playwright test`
#   ./scripts/quality/e2e-diary-react.sh --keep [args]     # leave the stack up after
#
# Ports: UI 14300, API 18080, Postgres 15433. Safe while the real stack is up.
# Reports: frontend/diary-cya-ui-react/e2e-output/ (git-ignored): the HTML
# report, failure traces, and screenshots of every screen.
# Needs Chromium for Playwright once: `npx playwright install chromium` in
# frontend/diary-cya-ui-react.

if [ -n "${ZSH_VERSION:-}" ] || { [ -n "${BASH_VERSION:-}" ] && [ "${BASH_SOURCE[0]}" != "${0}" ]; }; then
  echo "Run this directly — ./scripts/quality/e2e-diary-react.sh — don't source it." >&2
  return 1 2>/dev/null || exit 1
fi

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
APP_DIR="$ROOT_DIR/frontend/diary-cya-ui-react"
cd "$ROOT_DIR"

PROJECT="my-fun-projects-e2e"
SERVICES=(postgres posts diary-ui-react)

# The shell environment wins over .env, and the CORS origin and the UI's
# API_BASE_URL are built from these, so they stay consistent.
export BIND_ADDRESS=127.0.0.1 API_PORT=18080 DIARY_REACT_UI_PORT=14300 POSTGRES_PORT=15433
export E2E_BASE_URL="http://localhost:$DIARY_REACT_UI_PORT"
export E2E_API_URL="http://localhost:$API_PORT"

KEEP=0
PLAYWRIGHT_ARGS=()
for arg in "$@"; do
  case "$arg" in
    --keep) KEEP=1 ;;
    -h|--help) sed -n '2,18p' "$0"; exit 0 ;;
    *) PLAYWRIGHT_ARGS+=("$arg") ;;
  esac
done

if ! docker info >/dev/null 2>&1; then
  echo "Docker is unreachable. Start Docker Desktop and retry." >&2
  exit 2
fi

e2e_compose() {
  docker compose -p "$PROJECT" "$@"
}

cleanup() {
  if [ "$KEEP" -eq 1 ]; then
    echo "Stack left up (--keep). Remove it with: docker compose -p $PROJECT down -v"
    return
  fi
  e2e_compose down -v --remove-orphans >/dev/null 2>&1
}

wait_for_api() {
  for _ in $(seq 1 90); do
    # 200 once Flyway has run and the diary/cya domain exists.
    if curl -sf -H 'X-Domain: diary/cya' "$E2E_API_URL/resource-categories" >/dev/null; then
      return 0
    fi
    if [ "$(e2e_compose ps -a --format '{{.State}}' posts)" = "exited" ]; then
      echo "posts exited. Check: docker compose -p $PROJECT logs posts" >&2
      return 1
    fi
    sleep 2
  done
  echo "The API didn't come up within 3 minutes. Check: docker compose -p $PROJECT logs posts" >&2
  return 1
}

backup_round_trip() {
  local dir status
  # --wipe deletes the volume it finds, so it must find this project's.
  if [ "$(COMPOSE_PROJECT_NAME="$PROJECT" docker compose ps -q postgres)" != "$(e2e_compose ps -q postgres)" ]; then
    echo "COMPOSE_PROJECT_NAME doesn't select $PROJECT's postgres. Round trip skipped." >&2
    return 1
  fi
  dir="$(mktemp -d)" || return 1
  echo "Backup round trip, into a scratch database and then into a fresh volume..."
  COMPOSE_PROJECT_NAME="$PROJECT" BACKUP_DIR="$dir" ./scripts/db-verify-backup.sh &&
    COMPOSE_PROJECT_NAME="$PROJECT" BACKUP_DIR="$dir" ./scripts/db-verify-backup.sh --wipe -y
  status=$?
  rm -rf "$dir"
  return "$status"
}

# A run left up with --keep would otherwise carry its data into this one.
e2e_compose down -v --remove-orphans >/dev/null 2>&1
trap cleanup EXIT

echo "Building and starting the e2e stack ($PROJECT)..."
e2e_compose up --build --detach "${SERVICES[@]}" || exit 1
wait_for_api || exit 1

cd "$APP_DIR"
npx playwright test ${PLAYWRIGHT_ARGS[@]+"${PLAYWRIGHT_ARGS[@]}"} || exit
[ "${#PLAYWRIGHT_ARGS[@]}" -eq 0 ] || exit 0
cd "$ROOT_DIR"
backup_round_trip
