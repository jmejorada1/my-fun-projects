"""Lists osv-scanner findings with the versions that fix them.

Usage: python3 -I osv-fixes.py <osv.json> [fail_at]   (fail_at defaults to 7.0)

Scores the way scripts/quality/security-scan.sh does: one row per group
(an advisory and its aliases), scored by the group's max_severity.
"""

import json
import sys


def score(group):
    sev = group.get("max_severity") or "0"
    return float(sev) if sev.replace(".", "", 1).isdigit() else 0.0


def fixed_versions(pkg, ids):
    name = pkg["package"]["name"]
    fixes = set()
    for vuln in pkg.get("vulnerabilities", []):
        if vuln["id"] not in ids:
            continue
        for affected in vuln.get("affected", []):
            if affected.get("package", {}).get("name") != name:
                continue
            for rng in affected.get("ranges", []):
                fixes.update(e["fixed"] for e in rng.get("events", []) if "fixed" in e)
    return sorted(fixes)


def summary(pkg, ids):
    for vuln in pkg.get("vulnerabilities", []):
        if vuln["id"] in ids and vuln.get("summary"):
            return vuln["summary"]
    return ""


def rows(report):
    for result in report.get("results", []):
        source = result["source"]["path"].removeprefix("/src/")
        for pkg in result.get("packages", []):
            for group in pkg.get("groups", []):
                ids = set(group.get("ids", []))
                yield {
                    "score": score(group),
                    "package": f'{pkg["package"]["name"]}@{pkg["package"]["version"]}',
                    "manifest": source,
                    "ids": ", ".join(group.get("aliases") or sorted(ids)),
                    "fixed": ", ".join(fixed_versions(pkg, ids)) or "none published",
                    "summary": summary(pkg, ids)[:100],
                }


def main():
    report = json.load(open(sys.argv[1]))
    fail_at = float(sys.argv[2]) if len(sys.argv) > 2 else 7.0
    found = sorted(rows(report), key=lambda r: -r["score"])
    for r in found:
        flag = "BLOCKING" if r["score"] >= fail_at else "below   "
        print(f'{flag} CVSS {r["score"]:>4}  {r["package"]}  ({r["manifest"]})')
        print(f'         fixed in: {r["fixed"]}')
        print(f'         {r["ids"]}')
        if r["summary"]:
            print(f'         {r["summary"]}')
    blocking = sum(r["score"] >= fail_at for r in found)
    print(f"SUMMARY findings={len(found)} blocking={blocking} (CVSS >= {fail_at})")


if __name__ == "__main__":
    main()
