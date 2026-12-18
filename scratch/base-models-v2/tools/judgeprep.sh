#!/bin/bash
# judgeprep.sh <key> <checkout> <port>
# Everything the judges need from one candidate, measured the same way for all of them:
# full evaluation (clay, curvature, lip puff max, sweep, patterns) and app screenshots, into v2/judge/src/<key>/.
S=/tmp/claude-0/s/720324897355/scratchpad/v2; T=$S/tools
k=$1; dir=$2; port=$3; out=$S/judge/src/$k
mkdir -p "$out"
{ git -C "$dir" log --oneline -1; git -C "$dir" status --short | grep -v 'tests/_' ; } > "$out/commit.txt"
"$T/eval.sh" "$dir" "$out" > "$out/eval.log" 2>&1
"$T/eval.sh" "$dir" "$out" sweepall > "$out/sweep24.log" 2>&1
"$T/wt.sh" serve "$dir" "$port" && "$T/appshots.sh" "$port" "$out/app" > "$out/appshots.log" 2>&1
"$T/wt.sh" stop "$dir" "$port"
echo "done $k: $(head -1 $out/sweep/sweep.txt 2>/dev/null) | all bases: $(head -1 $out/sweep24/sweep.txt 2>/dev/null) | jaw $(ls $out/app/jaw 2>/dev/null | wc -l) | app $(ls $out/app/col5 2>/dev/null | wc -l)/$(ls $out/app/col1 2>/dev/null | wc -l)/$(ls $out/app/fluf3 2>/dev/null | wc -l)"
