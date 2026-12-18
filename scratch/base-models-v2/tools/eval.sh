#!/bin/bash
# Standard evaluation of one checkout. Everything is written under <outdir>.
#   eval.sh <checkout-dir> <outdir> [quick|sweepall]
# quick: shape renders + metrics for the 8 key bases only (about 15 s)
# sweepall: only the slider sweep, on all 24 bases (about 8 min), into <outdir>/sweep24
# full : all 24 bases (clay sheets, metrics), curvature sheets, slider sweep, pattern stats vs baseline (about 6 min)
set -u
T=/tmp/claude-0/s/720324897355/scratchpad/v2/tools
BASE=/tmp/claude-0/s/720324897355/scratchpad/v2/base
dir=$(cd "$1" && pwd); out=$2; mode=${3:-full}
mkdir -p "$out"; out=$(cd "$out" && pwd)
cp "$T/_clay.test.ts" "$T/_patstat.test.ts" "$dir/client/tests/"
cd "$dir/client" || exit 1
run() { "$@" 2>&1 | grep -E "passed|failed|Error|FAIL" | head -20; }
KEY=toony:ferret,toony:wolf,toony:cat,toony:base,toony:dragon,realistic:wolf,realistic:rabbit,realistic:bear
if [ "$mode" = sweepall ]; then
  # the slider sweep on all 24 bases instead of the 8 key ones (about 3 times as long); written to <outdir>/sweep24
  SWEEP=1 WHO=all OUT="$out/sweep24" run npx vitest run tests/_clay.test.ts
  head -90 "$out/sweep24/sweep.txt"; [ -f "$BASE/sweep24/sweep.txt" ] && echo "(baseline: $(head -1 $BASE/sweep24/sweep.txt))"
  exit 0
fi
if [ "$mode" = quick ]; then
  OUT="$out/clay" WHO=$KEY VIEWS=front,q34,side,top run npx vitest run tests/_clay.test.ts
  python3 "$T/claysheet.py" "$out/clay" --rows 8 --cell 240
  python3 "$T/metsum.py" "$out/clay/metrics.json" "$BASE/clay/metrics.json" > "$out/metrics.txt"; cat "$out/metrics.txt"
  exit 0
fi
echo "== clay, all 24 bases"
OUT="$out/clay" WHO=all VIEWS=front,q34,side,top run npx vitest run tests/_clay.test.ts
python3 "$T/claysheet.py" "$out/clay" --rows 6 --cell 240
python3 "$T/metsum.py" "$out/clay/metrics.json" "$BASE/clay/metrics.json" > "$out/metrics.txt"; cat "$out/metrics.txt"
echo "== curvature (true surface), 8 key bases"
OUT="$out/curv" WHO=$KEY VIEWS=front,q34,low34 MESH=fine SHADE=curv LINES=0 run npx vitest run tests/_clay.test.ts
python3 "$T/claysheet.py" "$out/curv" --rows 8 --cell 240
echo "== lip puff at maximum, 8 key bases"
OUT="$out/puff1" WHO=$KEY VIEWS=front,q34 PARAMS='{"lipPuff":1}' run npx vitest run tests/_clay.test.ts
python3 "$T/claysheet.py" "$out/puff1" --rows 8 --cell 240
echo "== slider sweep (every muzzle / nose / mouth slider at its min and max, 8 key bases)"
SWEEP=1 OUT="$out/sweep" run npx vitest run tests/_clay.test.ts
head -60 "$out/sweep/sweep.txt"; echo "(baseline: $(head -1 $BASE/sweep/sweep.txt))"
echo "== patterns, all bases, with and without a moving jaw"
OUT="$out/patstat.json" JAW=both run npx vitest run tests/_patstat.test.ts
python3 "$T/patdiff.py" "$BASE/patstat.json" "$out/patstat.json" > "$out/patdiff.txt"; tail -80 "$out/patdiff.txt"
