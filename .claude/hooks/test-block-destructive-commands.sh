#!/usr/bin/env bash
# Tests for block-destructive-commands.sh: pipes PreToolUse JSON into it and
# checks allow (0) / block (2). Run: bash .claude/hooks/test-block-destructive-commands.sh
hook="$(dirname "$0")/block-destructive-commands.sh"
pass=0 fail=0

t() {
  local want=$1 agent=$2 cmd=$3 got
  jq -n --arg a "$agent" --arg c "$cmd" \
    '{hook_event_name:"PreToolUse",tool_name:"Bash",agent_type:$a,tool_input:{command:$c}}' |
    PATH="${hook_path:-$PATH}" "$hook" >/dev/null 2>&1
  got=$?
  if [ "$got" = "$want" ]; then pass=$((pass + 1)); else fail=$((fail + 1)); echo "FAIL want=$want got=$got [$agent] $cmd"; fi
}

A=0 B=2
im=spec-implementer pl=spec-planner

# Main session and reviewers aren't checked here
t $A "" 'git push --force origin main'
t $A "" 'rm -rf src'
t $A code-reviewer 'git push'

# Normal implementer work
t $A $im './mvnw -q test'
t $A $im 'cd backend/posts && ./mvnw -q verify'
t $A $im 'npm ci'
t $A $im 'rm src/app/old.ts'
t $A $im 'rm -f a.txt b.txt'
t $A $im 'git diff main'
t $A $im 'git -C backend/posts status'
t $A $im 'git --no-pager log --oneline -5'
t $A $im 'git mv src/a.ts src/b.ts'
t $A $im 'git check-ignore -q target'
t $A $im './scripts/quality/quality-gate.sh --base abc123'
t $A $im './scripts/docker-shutdown.sh'
t $A $im './scripts/docker-reload.sh backend'
t $A $im 'docker compose down'
t $A $im 'docker compose ps'
t $A $im "find . -name '*.ts'"
t $A $im 'grep -rn "git push" docs'
t $A $im "grep -n 'rm -rf' scripts/x.sh"
t $A $pl 'git log --oneline main..HEAD'

# Committing, pushing and moving branches
t $B $im 'git push'
t $B $im 'git push --force origin main'
t $B $im 'git -C backend/posts push'
t $B $im 'git -c user.name=x commit -am wip'
t $B $pl 'git commit -m spec'
t $B $im 'git add .'
t $B $im 'git rebase main'
t $B $im 'git merge main'
t $B $im 'git switch main'
t $B $im 'git branch -D feature/x'

# Discarding uncommitted work
t $B $im 'git reset --hard'
t $B $im 'git checkout -- .'
t $B $im 'git checkout main'
t $B $im 'git restore src'
t $B $im 'git clean -fdx'
t $B $im 'git stash'
t $B $im 'rm -rf src'
t $B $im 'rm -r src'
t $B $im 'rm -fR src'
t $B $im 'rm --recursive src'
t $B $im 'rm -f a.txt -r src'
t $B $im '/bin/rm -rf src'
t $B $im 'find . -name "*.ts" -delete'

# Deleting data
t $B $im './scripts/docker-shutdown.sh --all'
t $B $im 'scripts/k8s-shutdown.sh --all'
t $B $im './scripts/docker-hard-clean.sh'
t $B $im './scripts/docker-clean-rebuild.sh -y'
t $B $im 'bash scripts/docker-hard-clean.sh'
t $B $im './scripts/db-restore.sh ~/backups/posts-db-1.dump -y'
t $B $pl 'scripts/db-restore.sh x.dump'
t $A $im './scripts/db-backup.sh'
t $B $im 'docker volume rm imdb_db'
t $B $im 'docker volume prune -f'
t $B $im 'docker system prune -af'
t $B $im 'docker compose down -v'
t $B $im 'docker compose -f docker-compose.yml down --volumes'
t $B $im 'kubectl --context docker-desktop delete namespace imdb'

# The same commands, disguised
t $B $im '/usr/bin/git push'
t $B $im '"git" push'
t $B $im "g'i't push"
t $B $im 'g\it push'
t $B $im 'cd backend && git push'
t $B $im 'ls; git push'
t $B $im $'ls\ngit push'
t $B $im 'true || git push'
t $B $im 'echo $(git push)'
t $B $im 'echo `git push`'
t $B $im '(git push)'
t $B $im '{ git push; }'
t $B $im 'X=1 git push'
t $B $im 'sudo git push'
t $B $im 'timeout 60 git push'
t $B $im 'echo x | xargs git push'
t $B $im "bash -c 'git push'"
t $B $im "sh -c 'rm -rf src'"
t $B $im 'env -i git push'

# Without a working jq, the pipeline's writers are blocked and everyone else is allowed
nojq=$(mktemp -d)
printf '#!/bin/sh\nexit 127\n' >"$nojq/jq"
chmod +x "$nojq/jq"
hook_path="$nojq:$PATH"
t $B $im 'ls'
t $B $pl 'ls'
t $A "" 'rm -rf x'
t $A code-reviewer 'git diff'
hook_path=
rm -rf "$nojq"

echo "passed $pass, failed $fail"
[ "$fail" = 0 ]
