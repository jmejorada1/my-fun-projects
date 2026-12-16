#!/usr/bin/env bash
# Deterministic security scan, run through Docker so nothing is installed
# locally:
#   - Semgrep (OWASP Top 10 + language rules + secrets) on changed source files
#   - osv-scanner for known CVEs in dependency manifests (Maven incl.
#     transitive, npm lockfile, pip requirements) when a manifest changed
#   - with --all, also Dockerfiles, deploy/, compose files, workflows and
#     scripts for Semgrep, and an osv-scanner scan of every image that
#     ships: each Dockerfile built, plus compose's stock images
# Fails on Semgrep ERROR findings or dependency vulns with CVSS >= 7.0.
# The image scan is report-only.
# Pattern-level only: authorization/IDOR/domain-scoping logic still needs
# the security-auditor agent (or a human).
#
# Usage:
#   ./scripts/quality/security-scan.sh                     # changed files vs. main
#   ./scripts/quality/security-scan.sh --base origin/main
#   ./scripts/quality/security-scan.sh --all               # whole repo, all manifests
#
# Reports: .quality/semgrep.{json,txt}, .quality/osv.{json,txt}, and with
# --all .quality/images.txt and .quality/images/ (all gitignored).
# .quality/security-scan.stamp records the working tree and base it scanned;
# .claude/hooks/require-fresh-security-scan.sh checks it before the
# security-auditor agent runs.

if [ -n "${ZSH_VERSION:-}" ] || { [ -n "${BASH_VERSION:-}" ] && [ "${BASH_SOURCE[0]}" != "${0}" ]; }; then
  echo "Run this directly — ./scripts/quality/security-scan.sh — don't source it." >&2
  return 1 2>/dev/null || exit 1
fi

set -uo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/../.." && pwd)"
cd "$ROOT_DIR"
source "$SCRIPT_DIR/lib-tools.sh"

SEMGREP_IMAGE="semgrep/semgrep:1.177.0"
OSV_IMAGE="ghcr.io/google/osv-scanner:v2.6.0"
SEMGREP_CONFIGS="p/owasp-top-ten p/java p/typescript p/python p/secrets"
CVSS_FAIL_AT="7.0"

BASE_REF="main"
SCAN_ALL=0
while [ $# -gt 0 ]; do
  case "$1" in
    --base) BASE_REF="${2:?--base needs a ref}"; shift 2 ;;
    --all) SCAN_ALL=1; shift ;;
    -h|--help) sed -n '2,25p' "$0"; exit 0 ;;
    *) echo "Unknown argument: $1 (see --help)" >&2; exit 2 ;;
  esac
done

if ! docker info >/dev/null 2>&1; then
  echo "Docker is unreachable — the scanners run in containers. Start Docker Desktop and retry." >&2
  exit 2
fi
mkdir -p "$OUT_DIR"
STAMP="$OUT_DIR/security-scan.stamp"
rm -f "$STAMP"
SCANNED_TREE="$(worktree_hash)"

ANGULAR_APPS="frontend/imdb-ui-angular frontend/diary-cya-ui-angular"
MANIFESTS="backend/posts/pom.xml frontend/imdb-ui-angular/package-lock.json frontend/diary-cya-ui-angular/package-lock.json backend/imdb-data-python/requirements.txt backend/posts-python/requirements.txt backend/posts-python/requirements-dev.txt"
if [ "$SCAN_ALL" -eq 1 ]; then
  SOURCES="backend/posts/src frontend/imdb-ui-angular/src frontend/diary-cya-ui-angular/src backend/imdb-data-python backend/posts-python docker-compose.posts-python.yml"
  SCAN_MANIFESTS="$MANIFESTS"
  SOURCES="$SOURCES $(git ls-files '*Dockerfile' 'docker-compose*.yml' 'deploy/*.yaml' 'deploy/*.yml' '.github/workflows/*.yml' 'scripts/*.sh' | tr '\n' ' ')"
else
  MERGE_BASE="$(resolve_base "$BASE_REF")" || exit 2
  CHANGED="$(changed_files "$MERGE_BASE")"
  # Existing source files only (deleted files show up in the diff too).
  SOURCES=""
  for f in $(echo "$CHANGED" | grep -E '\.(java|ts|py|html|ya?ml|json|properties|sh)$|Dockerfile$' \
             | grep -v -E '(^|/)(package-lock\.json)$'); do
    [ -f "$f" ] && SOURCES="$SOURCES $f"
  done
  SCAN_MANIFESTS=""
  for m in $MANIFESTS; do
    echo "$CHANGED" | grep -qx "$m" && SCAN_MANIFESTS="$SCAN_MANIFESTS $m"
  done
  # A package.json change without a lockfile change still alters resolved deps.
  for app in $ANGULAR_APPS; do
    echo "$CHANGED" | grep -qx "$app/package.json" \
      && ! echo "$SCAN_MANIFESTS" | grep -q "$app/package-lock.json" \
      && SCAN_MANIFESTS="$SCAN_MANIFESTS $app/package-lock.json"
  done
fi

FAILURES=""

# ── Semgrep ──────────────────────────────────────────────────────────────
if [ -z "${SOURCES// /}" ]; then
  echo "Semgrep: no changed source files — skipped."
  rm -f "$OUT_DIR/semgrep.json" "$OUT_DIR/semgrep.txt"
else
  echo "Semgrep ($SEMGREP_IMAGE) on:$([ "$SCAN_ALL" -eq 1 ] && echo " whole repo" || echo " $(echo $SOURCES | wc -w | tr -d " ") changed files")"
  config_args=""
  for c in $SEMGREP_CONFIGS; do config_args="$config_args --config $c"; done
  # shellcheck disable=SC2086
  docker run --rm -v "$ROOT_DIR:/src" -w /src "$SEMGREP_IMAGE" \
    semgrep scan $config_args --metrics=off --quiet --json --output /src/.quality/semgrep.json $SOURCES
  python3 - "$OUT_DIR/semgrep.json" >"$OUT_DIR/semgrep.txt" <<'EOF'
import json, sys
results = json.load(open(sys.argv[1])).get("results", [])
counts: dict[str, int] = {}
for r in results:
    sev = r["extra"].get("severity", "INFO")
    counts[sev] = counts.get(sev, 0) + 1
    print(f"{sev:8} {r['path']}:{r['start']['line']}  {r['check_id']}\n         {r['extra'].get('message', '').strip()[:300]}")
print(f"SUMMARY errors={counts.get('ERROR', 0)} warnings={counts.get('WARNING', 0)} info={counts.get('INFO', 0)}")
EOF
  summary="$(tail -1 "$OUT_DIR/semgrep.txt")"
  echo "  $summary (details: .quality/semgrep.txt)"
  echo "$summary" | grep -q 'errors=0 ' || FAILURES="$FAILURES semgrep"
fi

# ── osv-scanner ──────────────────────────────────────────────────────────
if [ -z "${SCAN_MANIFESTS// /}" ]; then
  echo "osv-scanner: no dependency manifest changed — skipped."
  rm -f "$OUT_DIR/osv.json" "$OUT_DIR/osv.txt"
else
  echo "osv-scanner ($OSV_IMAGE) on:$SCAN_MANIFESTS"
  lockfile_args=""
  for m in $SCAN_MANIFESTS; do
    case "$m" in
      *requirements.txt) lockfile_args="$lockfile_args -L requirements.txt:$m" ;;
      *) lockfile_args="$lockfile_args -L $m" ;;
    esac
  done
  # shellcheck disable=SC2086
  docker run --rm -v "$ROOT_DIR:/src" -w /src "$OSV_IMAGE" \
    scan source $lockfile_args --format json >"$OUT_DIR/osv.json" 2>/dev/null
  python3 - "$OUT_DIR/osv.json" "$CVSS_FAIL_AT" >"$OUT_DIR/osv.txt" <<'EOF'
import json, sys
data = json.load(open(sys.argv[1]))
fail_at = float(sys.argv[2])
blocking = total = 0
for result in data.get("results", []):
    source = result["source"]["path"]
    for pkg in result.get("packages", []):
        name, version = pkg["package"]["name"], pkg["package"]["version"]
        for group in pkg.get("groups", []):
            total += 1
            sev = group.get("max_severity") or "0"
            score = float(sev) if sev.replace(".", "", 1).isdigit() else 0.0
            if score >= fail_at:
                blocking += 1
            ids = ", ".join(group.get("aliases") or group.get("ids", []))
            print(f"CVSS {sev:>4}  {name}@{version}  ({source.removeprefix('/src/')})\n           {ids}")
print(f"SUMMARY vulns={total} blocking={blocking} (CVSS >= {fail_at})")
EOF
  summary="$(tail -1 "$OUT_DIR/osv.txt")"
  echo "  $summary (details: .quality/osv.txt)"
  echo "$summary" | grep -q 'blocking=0 ' || FAILURES="$FAILURES osv"
fi

# ── Images (--all only, report-only) ─────────────────────────────────────
# Upstream base images lag their distros' fixes, so any threshold here would
# fail every run. The counts are for reading, not for gating.
IMAGE_DIR="$OUT_DIR/images"

record_image_failure() {
  echo "$2" >"$IMAGE_DIR/$1.failed"
  echo "  $1: $2"
}

scan_image() {
  local ref="$1" name="$2"
  if ! docker save "$ref" -o "$IMAGE_DIR/$name.tar"; then
    record_image_failure "$name" "docker save failed"
    return
  fi
  docker run --rm -v "$IMAGE_DIR:/img" "$OSV_IMAGE" \
    scan image --archive "/img/$name.tar" --format json >"$IMAGE_DIR/$name.json" 2>/dev/null
  rm -f "$IMAGE_DIR/$name.tar"
}

build_and_scan() {
  local dir="$1" name
  name="$(basename "$dir")"
  if ! docker build -q -t "security-scan/$name" "$dir" >"$IMAGE_DIR/$name.build.log" 2>&1; then
    record_image_failure "$name" "build failed (see .quality/images/$name.build.log)"
    return
  fi
  rm -f "$IMAGE_DIR/$name.build.log"
  scan_image "security-scan/$name" "$name"
}

pull_and_scan() {
  local ref="$1" name
  name="$(echo "$ref" | tr '/:' '__')"
  if ! docker pull -q "$ref" >/dev/null 2>&1; then
    record_image_failure "$name" "pull failed"
    return
  fi
  scan_image "$ref" "$name"
}

scan_images() {
  [ "$SCAN_ALL" -eq 1 ] || { rm -rf "${OUT_DIR:?}/images" "$OUT_DIR/images.txt"; return; }
  echo "Images ($OSV_IMAGE, report-only): building and scanning everything that ships"
  rm -rf "${OUT_DIR:?}/images"
  mkdir -p "$IMAGE_DIR"
  for dockerfile in $(git ls-files '*Dockerfile'); do
    build_and_scan "$(dirname "$dockerfile")"
  done
  for ref in $(sed -n 's/^ *image: *//p' docker-compose.yml); do
    pull_and_scan "$ref"
  done
  python3 - "$IMAGE_DIR" "$CVSS_FAIL_AT" >"$OUT_DIR/images.txt" <<'EOF'
import json, pathlib, sys
image_dir, high_at = pathlib.Path(sys.argv[1]), float(sys.argv[2])

def score(group):
    sev = group.get("max_severity") or "0"
    return float(sev) if sev.replace(".", "", 1).isdigit() else 0.0

def fixed_ids(pkg):
    return {v["id"] for v in pkg.get("vulnerabilities", [])
            for a in v.get("affected", []) for r in a.get("ranges", [])
            if any("fixed" in e for e in r.get("events", []))}

def findings(report):
    for result in report.get("results", []):
        for pkg in result.get("packages", []):
            fixed = fixed_ids(pkg)
            for group in pkg.get("groups", []):
                yield pkg["package"], group, bool(fixed & set(group["ids"]))

rows, details, totals = [], [], {"vulns": 0, "high": 0, "high_with_fix": 0}
for failed in sorted(image_dir.glob("*.failed")):
    rows.append(f"{failed.stem:40} {failed.read_text().strip()}")
for path in sorted(image_dir.glob("*.json")):
    try:
        report = json.loads(path.read_text())
    except json.JSONDecodeError:
        rows.append(f"{path.stem:40} scan failed")
        continue
    found = sorted(findings(report), key=lambda f: -score(f[1]))
    counts = {"vulns": len(found),
              "high": sum(score(g) >= high_at for _, g, _ in found),
              "high_with_fix": sum(score(g) >= high_at and fix for _, g, fix in found)}
    for key in totals:
        totals[key] += counts[key]
    rows.append(f"{path.stem:40} " + " ".join(f"{k}={v}" for k, v in counts.items()))
    for pkg, group, fix in found:
        ids = ", ".join(group.get("aliases") or group.get("ids", []))
        details.append(f"CVSS {score(group):4.1f}  {pkg['name']}@{pkg['version']}  ({path.stem}){'  fix available' if fix else ''}\n           {ids}")
print("\n".join(rows), "", *details, sep="\n")
print(f"SUMMARY images={len(rows)} " + " ".join(f"{k}={v}" for k, v in totals.items()) + f" (high: CVSS >= {high_at}, report-only)")
EOF
  sed -n '1,/^$/p' "$OUT_DIR/images.txt" | sed '/^$/d; s/^/  /'
  echo "  $(tail -1 "$OUT_DIR/images.txt") (details: .quality/images.txt)"
}

scan_images

printf 'tree=%s\nbase=%s\n' "$SCANNED_TREE" "$([ "$SCAN_ALL" -eq 1 ] && echo all || echo "$BASE_REF")" >"$STAMP"

echo
if [ -z "$FAILURES" ]; then
  echo "Security scan: PASS"
  exit 0
fi
echo "Security scan: FAIL ($FAILURES ) — see .quality/"
exit 1
