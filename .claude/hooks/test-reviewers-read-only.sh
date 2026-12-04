#!/usr/bin/env bash
# Tests for reviewers-read-only.sh: pipes PreToolUse JSON into it and checks
# allow (0) / block (2). Run: bash .claude/hooks/test-reviewers-read-only.sh
hook="$(dirname "$0")/reviewers-read-only.sh"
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
cr=code-reviewer sa=security-auditor tr=test-reviewer

# Not a reviewer: always allowed
t $A "" 'rm -rf x'
t $A spec-implementer 'rm -rf x'

# Plain reads
t $A $cr 'git diff main...HEAD'
t $A $cr 'git --no-pager log --oneline -5'
t $A $cr 'git -C backend/posts show HEAD:pom.xml'
t $A $cr 'git diff --stat main | tail -5'
t $A $tr 'grep -rn foo src | head -20'
t $A $tr 'cat a.txt && wc -l a.txt'
t $A $cr 'find . -name "*.java" -type f'
t $A $cr 'ls -la 2>/dev/null'
t $A $cr 'git diff main 2>&1 | head'
t $A $cr 'cd backend/posts && git status'
t $A $cr 'sort -u a.txt | uniq -c'
t $A $cr 'uniq -c a.txt'
t $A $cr 'rg -n foo src'
t $A $cr 'git grep -n foo'
t $A $cr 'file README.md'
t $A $cr 'jq -r .name package.json'

# Quoted patterns
t $A $cr "grep -E 'foo|bar' src/a.java"
t $A $cr 'grep -E "foo|bar" src/a.java'
t $A $cr 'grep "a > b" src/a.java'
t $A $cr "grep -n \"it's\" src/a.java"
t $A $cr "grep -n 'say \"hi\"' src/a.java"
t $A $cr 'grep -n "a\"|b" src/a.java'
t $A $cr "grep -n '\$(x)' src/a.java"

# Writes and non-read commands
t $B $cr 'rm -rf src'
t $B $cr 'echo x > a.txt'
t $B $cr 'cat a >> b'
t $B $cr 'touch a'
t $B $cr 'git commit -am x'
t $B $cr 'git checkout -- .'
t $B $cr 'git -c core.pager=sh log'
t $B $cr 'git diff --output=x'
t $B $cr 'find . -delete'
t $B $cr 'find . -exec rm {} \;'
t $B $cr 'sort -o out a.txt'
t $B $cr 'X=1 cat a'
t $B $cr 'cat a | sh'
t $B $cr 'cat a; python3 -c 1'
t $B $sa './scripts/quality/security-scan.sh'
t $B $cr './scripts/quality/security-scan.sh'
t $B $tr 'scripts/quality/security-scan.sh'
t $B $cr './scripts/quality/quality-gate.sh'

# sed is no longer allowed
t $B $cr "sed -n '1,20p' a.txt"
t $B $cr "sed -n '1w out' a.txt"
t $B $cr 'sed -i s/a/b/ a.txt'

# Substitution
t $B $cr 'cat $(rm x)'
t $B $cr 'cat `rm x`'
t $B $cr 'cat "$(rm x)"'
t $B $cr 'cat <(rm x)'
t $B $cr 'diff <(git show a) <(git show b)'
t $B $cr 'cat >(rm x)'

# Quote tricks that used to slip through
t $B $cr "echo \"'\" ; rm x ; echo \"'\""
t $B $cr "echo \\' ; rm x ; echo \\'"
t $B $cr 'echo \" ; rm x ; echo \"'
t $B $cr 'echo "a\" ; rm x ; echo \"b"x; rm y'

# Allowed commands that write or run programs
t $B $cr 'uniq a.txt out.txt'
t $B $cr 'file -C -m magic'
t $B $cr 'sort --compress-program=sh a.txt'
t $B $cr 'rg --pre sh foo'
t $B $cr 'rg --pre=./x.sh foo'
t $B $cr 'rg --hostname-bin=sh foo'
t $B $cr 'git grep -Ovim foo'
t $B $cr 'git grep --open-files-in-pager=sh foo'
t $B $cr 'git grep -iO foo'

# Newlines split commands
t $B $cr $'cat a\nrm x'
t $A $cr $'grep -n \'a\nb\' x'

# Without a working jq, reviewers are blocked and everyone else is allowed
nojq=$(mktemp -d)
printf '#!/bin/sh\nexit 127\n' >"$nojq/jq"
chmod +x "$nojq/jq"
hook_path="$nojq:$PATH"
t $B $cr 'git diff'
t $B $sa 'ls'
t $A spec-implementer 'git diff'
t $A "" 'rm -rf x'
hook_path=
rm -rf "$nojq"

echo "passed $pass, failed $fail"
[ "$fail" = 0 ]
