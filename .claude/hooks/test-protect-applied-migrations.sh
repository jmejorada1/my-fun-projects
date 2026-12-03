#!/usr/bin/env bash
# Tests for protect-applied-migrations.sh: builds a throwaway git repo, pipes
# PreToolUse JSON into the hook and checks allow (0) / block (2).
# Run: bash .claude/hooks/test-protect-applied-migrations.sh
hook="$(cd "$(dirname "$0")" && pwd)/protect-applied-migrations.sh"
pass=0 fail=0

repo=$(mktemp -d)
norepo=$(mktemp -d)
nojq=$(mktemp -d)
trap 'rm -rf "$repo" "$norepo" "$nojq"' EXIT

commit() { git -c user.name=t -c user.email=t@t commit -qm "$1"; }

cd "$repo" || exit 1
mig=backend/posts/src/main/resources/db/migration
mkdir -p "$mig"
echo 'create table a (id int);' >"$mig/V1__init.sql"
echo 'create view v as select 1;' >"$mig/R__views.sql"
git init -q -b main && git add -A && commit init

git switch -qc remote-only
echo 'alter table a add b int;' >"$mig/V2__remote.sql"
git add -A && commit remote
git update-ref refs/remotes/origin/main HEAD

git switch -q main
git switch -qc feature
echo 'alter table a add c int;' >"$mig/V3__feature.sql"
git add -A && commit feature

t() {
  local want=$1 tool=$2 file=$3 got
  jq -n --arg t "$tool" --arg f "$file" \
    '{hook_event_name:"PreToolUse",tool_name:$t,tool_input:{file_path:$f}}' |
    PATH="${hook_path:-$PATH}" "$hook" >/dev/null 2>&1
  got=$?
  if [ "$got" = "$want" ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL want=$want got=$got [$tool] $file"; fi
}

A=0 B=2

# Already on main or origin/main: blocked for Edit and Write
t $B Edit "$repo/$mig/V1__init.sql"
t $B Write "$repo/$mig/V1__init.sql"
t $B Edit "$repo/$mig/V2__remote.sql"

# Not on main yet: allowed
t $A Edit "$repo/$mig/V3__feature.sql"
t $A Write "$repo/$mig/V4__new.sql"
t $A Write "$repo/backend/newcomponent/src/main/resources/db/migration/V1__init.sql"

# Not a versioned migration: allowed
t $A Edit "$repo/$mig/R__views.sql"
t $A Edit "$repo/$mig/README.md"
t $A Edit "$repo/backend/posts/V1__init.sql"
t $A Edit "$repo/backend/posts/pom.xml"
t $A Edit ""

# Outside any git repo: allowed
mkdir -p "$norepo/db/migration"
t $A Edit "$norepo/db/migration/V1__init.sql"

# Without a working jq, any versioned migration is blocked and everything else is allowed
printf '#!/bin/sh\nexit 127\n' >"$nojq/jq"
chmod +x "$nojq/jq"
hook_path="$nojq:$PATH"
t $B Edit "$repo/$mig/V1__init.sql"
t $B Write "$repo/$mig/V4__new.sql"
t $A Edit "$repo/$mig/R__views.sql"
t $A Edit "$repo/backend/posts/V1__init.sql"
t $A Edit "$repo/backend/posts/pom.xml"
hook_path=

echo "passed $pass, failed $fail"
[ "$fail" = 0 ]
