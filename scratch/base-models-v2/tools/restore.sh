#!/bin/bash
# Rebuild the base-models-v2 working setup on a fresh machine from the backup branches on GitHub.
# Run from anywhere once the repository is cloned:
#   cd /home/user/FursuitPatternGenerator && git fetch origin claude/base-models-v2-wip-tools \
#     && git show FETCH_HEAD:scratch/base-models-v2/tools/restore.sh > /tmp/restore.sh && bash /tmp/restore.sh
# It restores: the scratch folder (tools, brief, notes, reviews, reports, state), the three attempts as git worktrees
# on local branches wip/v2-a|b|c (with their real commit history and any uncommitted work), and the snapshot refs.
# It does NOT regenerate the baseline renders (see README.md, "Baseline material") and does not start anything.
set -eu
REPO=${REPO:-/home/user/FursuitPatternGenerator}
S=${S_OVERRIDE:-/tmp/claude-0/s/720324897355/scratchpad/v2}     # the tools, the brief and the notes have this path written in
BR=${BR_PREFIX:-wip/v2-}
P=claude/base-models-v2-wip
cd "$REPO"
# explicit refspecs: a clone that only tracks some branches would otherwise leave origin/<branch> unset
for n in tools a b c; do git fetch -q origin "+refs/heads/$P-$n:refs/remotes/origin/$P-$n"; done
mkdir -p "$S" "$S/wt"
tmp=$(mktemp -d)
git archive origin/$P-tools scratch/base-models-v2 | tar -x -C "$tmp"
src=$tmp/scratch/base-models-v2
cp -r "$src/tools" "$src/ref" "$src/base" "$src/out" "$S/"
cp "$src/BRIEF.md" "$S/BRIEF.md"; cp "$src/README.md" "$S/tools/RESTORE.md"
[ -f "$src/STATE.json" ] && cp "$src/STATE.json" "$S/STATE.json"
mkdir -p "$S/workflow" && cp "$src"/workflow/* "$S/workflow/" 2>/dev/null || true
chmod +x "$S"/tools/*.sh "$S"/tools/*.py 2>/dev/null || true
rm -rf "$tmp"
if [ ! -d "$REPO/client/node_modules" ]; then echo "client/node_modules is missing: run 'cd $REPO/client && npm ci' and then run this script again (it only adds what is missing)"; fi
grep -qxF 'client/tests/_*' "$REPO/.git/info/exclude" 2>/dev/null || echo 'client/tests/_*' >> "$REPO/.git/info/exclude"
for k in a b c; do
  tip=$(git rev-parse origin/$P-$k)
  # the snapshot's second parent is the attempt's own last commit; a snapshot with one parent sits directly on it
  if git rev-parse -q --verify "$tip^2" >/dev/null; then head=$(git rev-parse "$tip^2"); else head=$(git rev-parse "$tip^1"); fi
  if [ ! -d "$S/wt/$k" ]; then git worktree add -q -B "$BR$k" "$S/wt/$k" "$head"; fi
  if [ "$(git rev-parse "$tip^{tree}")" != "$(git rev-parse "$head^{tree}")" ]; then
    git -C "$S/wt/$k" checkout -q "$tip" -- . && git -C "$S/wt/$k" reset -q     # work that was not committed when the snapshot was taken
    echo "attempt $k: restored at $(git rev-parse --short "$head") plus uncommitted work from the snapshot"
  else
    echo "attempt $k: restored at $(git rev-parse --short "$head"), clean"
  fi
  [ -d "$REPO/client/node_modules" ] && [ ! -e "$S/wt/$k/client/node_modules" ] && cp -al "$REPO/client/node_modules" "$S/wt/$k/client/node_modules"
  [ -z "${S_OVERRIDE:-}" ] && git update-ref refs/snap/$k "$tip"
done
[ -z "${S_OVERRIDE:-}" ] && git update-ref refs/snap/tools "$(git rev-parse origin/$P-tools)"
echo "scratch folder: $S"
echo "next: recreate $S/snap.trailer (see README.md), then 'python3 $S/tools/state.py' for where things stand"
