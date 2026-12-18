#!/bin/bash
# Back up the work in progress to GitHub without disturbing anyone who is working:
# each attempt's working tree (tracked changes + new files, via a private index) goes to
# claude/base-models-v2-wip-<a|b|c>, the tooling, brief and notes to claude/base-models-v2-wip-tools.
# Every snapshot is a commit on top of the previous one, so pushes are plain fast-forwards.
#   snap.sh            one snapshot now
#   snap.sh loop 900   snapshot every 900 s until $S/snap.stop exists
S=/tmp/claude-0/s/720324897355/scratchpad/v2
REPO=/home/user/FursuitPatternGenerator
BASE=2dead80
WFS=/root/.claude/projects/-home-user-FursuitPatternGenerator/26d65405-ccbf-5323-8664-65a8d1b49e2c
# the commit trailer lives outside this folder, so it is never part of what gets pushed
MSG_TAIL=$(cat $S/snap.trailer)

push_tree() { # name tree firstParent subject [head: the attempt's own last commit, kept reachable as a second parent]
  local name=$1 tree=$2 first=$3 subject=$4 head=${5:-} ref=refs/snap/$1 prev parent prevtree c extra=""

  prev=$(git -C $REPO rev-parse -q --verify $ref 2>/dev/null)
  if [ -n "$prev" ]; then parent=$prev; else parent=$first; fi
  prevtree=$(git -C $REPO rev-parse "$parent^{tree}")
  if [ -n "$head" ] && ! git -C $REPO merge-base --is-ancestor "$head" "$parent" 2>/dev/null; then extra="-p $head"; fi
  if [ "$tree" = "$prevtree" ] && [ -z "$extra" ]; then echo "$(date -u +%H:%M:%S) $name: unchanged"; return 0; fi
  c=$(git -C $REPO commit-tree "$tree" -p "$parent" $extra -m "$subject$MSG_TAIL") || return 1
  for try in 1 2 3 4; do
    if git -C $REPO push -q origin "$c:refs/heads/claude/base-models-v2-wip-$name" 2>>$S/snap.err; then
      git -C $REPO update-ref $ref "$c"; echo "$(date -u +%H:%M:%S) $name: pushed ${c:0:9}"; return 0
    fi
    sleep $((2 ** try))
  done
  echo "$(date -u +%H:%M:%S) $name: push FAILED (see $S/snap.err)"; return 1
}

snap_attempt() {
  local n=$1 wt=$S/wt/$1 idx tree
  [ -d "$wt" ] || return 0
  idx=$(mktemp)
  GIT_INDEX_FILE=$idx git -C "$wt" read-tree HEAD
  GIT_INDEX_FILE=$idx git -C "$wt" add -A 2>/dev/null
  tree=$(GIT_INDEX_FILE=$idx git -C "$wt" write-tree); rm -f "$idx"
  [ -n "$tree" ] || { echo "$n: could not write a tree"; return 1; }
  # nothing but the starting commit yet: no branch needed
  if [ -z "$(git -C $REPO rev-parse -q --verify refs/snap/$n 2>/dev/null)" ] && [ "$tree" = "$(git -C $REPO rev-parse $BASE^{tree})" ]; then echo "$(date -u +%H:%M:%S) $n: nothing yet"; return 0; fi
  push_tree "$n" "$tree" "$(git -C "$wt" rev-parse HEAD)" "WIP snapshot: base models v2, attempt $n" "$(git -C "$wt" rev-parse HEAD)"
}

snap_tools() {
  local idx tree
  idx=$(mktemp); export GIT_INDEX_FILE=$idx
  git -C $REPO read-tree $BASE
  add() { # file path-in-repo
    [ -f "$1" ] || return 0
    local mode=100644; [ -x "$1" ] && mode=100755
    git -C $REPO update-index --add --cacheinfo "$mode,$(git -C $REPO hash-object -w "$1"),scratch/base-models-v2/$2"
  }
  add $S/BRIEF.md BRIEF.md
  add $S/tools/RESTORE.md README.md
  for f in $S/tools/*; do [ "$(basename $f)" = RESTORE.md ] || add "$f" "tools/$(basename $f)"; done
  add $S/ref/ref_23878_4.png ref/ref_23878_4.png
  add $S/ref/ref_23878_5.png ref/ref_23878_5.png
  add $S/base/clay/metrics.json base/clay/metrics.json
  add $S/base/patstat.json base/patstat.json
  add $S/base/sweep/sweep.txt base/sweep/sweep.txt
  add $S/base/sweep24/sweep.txt base/sweep24/sweep.txt
  add $S/STATE.json STATE.json
  for f in $S/tools/dry/*; do add "$f" "tools/dry/$(basename $f)"; done
  for f in $WFS/workflows/scripts/*.js; do add "$f" "workflow/$(basename $f)"; done
  for j in $WFS/subagents/workflows/*/journal.jsonl; do [ -f "$j" ] && [ $(stat -c %s "$j") -lt 3000000 ] && add "$j" "workflow/$(basename $(dirname $j))-journal.jsonl"; done
  # the attempts' own prototypes, notes and scratch tests (small text files only)
  for n in a b c; do
    [ -d $S/out/$n ] && find $S/out/$n -type f -not -path '*/node_modules/*' \( -name '*.cjs' -o -name '*.mjs' -o -name '*.py' -o -name '*.ts' -o -name '*.md' -o -name '*.txt' -o -name '*.js' -o -name '*.json' -o -name '*.patch' -o -name '*.diff' \) -size -200k 2>/dev/null | while read -r f; do add "$f" "out/$n/${f#$S/out/$n/}"; done
    for f in $S/wt/$n/client/tests/_*.ts; do case "$(basename "$f")" in _clay.test.ts|_patstat.test.ts) ;; *) [ -f "$f" ] && [ ! -f "$REPO/client/tests/$(basename "$f")" ] && add "$f" "scratch-tests/$n/$(basename "$f")";; esac; done
  done
  tree=$(git -C $REPO write-tree); unset GIT_INDEX_FILE; rm -f "$idx"
  push_tree tools "$tree" "$(git -C $REPO rev-parse $BASE)" "WIP snapshot: base models v2, tooling and brief"
}

once() { for n in a b c; do snap_attempt $n; done; snap_tools; }
if [ "${1:-}" = loop ]; then
  rm -f $S/snap.stop
  while [ ! -f $S/snap.stop ]; do once >> $S/snap.log 2>&1; sleep "${2:-900}"; done
else
  once
fi
