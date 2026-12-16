#!/usr/bin/env bash
# Runs the posts API contract suite (backend/posts-python/tests/contract) against
# the Java or the Python backend, each built into a throwaway image.
# Usage: ./scripts/posts-contract-test.sh [java|python] [pytest args...]

if [ -n "${ZSH_VERSION:-}" ] || { [ -n "${BASH_VERSION:-}" ] && [ "${BASH_SOURCE[0]}" != "${0}" ]; }; then
  echo "Run this directly — ./scripts/posts-contract-test.sh — don't source it with '.' or 'source'." >&2
  echo "Sourcing runs it in your current shell instead of a fresh bash process, which breaks here" >&2
  echo "and can terminate your interactive shell entirely instead of just this script." >&2
  return 1 2>/dev/null || exit 1
fi

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$ROOT_DIR"

BACKEND="${1:-java}"
[ $# -gt 0 ] && shift
case "$BACKEND" in
  java) CONTEXT="backend/posts" ;;
  python) CONTEXT="backend/posts-python" ;;
  *) echo "Usage: $0 [java|python] [pytest args...]" >&2; exit 1 ;;
esac

if ! docker info >/dev/null 2>&1; then
  echo "Docker isn't running. Start Docker Desktop and re-run; this script never starts it." >&2
  exit 1
fi

if [ ! -f "$CONTEXT/Dockerfile" ]; then
  echo "$CONTEXT has no Dockerfile yet." >&2
  exit 1
fi

IMAGE="posts-contract-$BACKEND:local"
echo "Building $IMAGE from $CONTEXT ..."
docker build -q -t "$IMAGE" "$CONTEXT" >/dev/null

PY_DIR="$ROOT_DIR/backend/posts-python"
VENV="$PY_DIR/.venv"
STAMP="$VENV/.requirements-stamp"
if [ ! -x "$VENV/bin/python" ] || [ ! -f "$STAMP" ] || [ "$PY_DIR/requirements-dev.txt" -nt "$STAMP" ] || [ "$PY_DIR/requirements.txt" -nt "$STAMP" ]; then
  echo "Setting up backend/posts-python/.venv ..."
  python3 -m venv "$VENV"
  "$VENV/bin/pip" install -q -r "$PY_DIR/requirements-dev.txt"
  touch "$STAMP"
fi

cd "$PY_DIR"
CONTRACT_BACKEND="$BACKEND" CONTRACT_IMAGE="$IMAGE" exec "$VENV/bin/pytest" -m contract tests/contract "$@"
