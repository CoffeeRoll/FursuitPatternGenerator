#!/bin/bash
# App screenshots of every base for judging: appshots.sh <port> <outdir> [presets] [styles]
T=/tmp/claude-0/s/720324897355/scratchpad/v2/tools
port=$1; out=$2
P=${3:-"Generic base,Bear,Cat,Deer,Dragon,Ferret,Red fox,Husky,Otter,Rabbit,Raccoon,Wolf"}
St=${4:-"Toony,Realistic"}
mkdir -p "$out"
PORT=$port DSF=2 VIEW="Fur colours" ZOOM=5 CAMS="Front,¾" node $T/shots.cjs "$out/col5" "$P" "$St" || echo "col5 failed"
PORT=$port VIEW="Fur colours" ZOOM=1 CAMS="Side,Top" node $T/shots.cjs "$out/col1" "$P" "$St" || echo "col1 failed"
PORT=$port VIEW="Fluffy fur" ZOOM=3 CAMS="Front,¾" node $T/shots.cjs "$out/fluf3" "$P" "$St" || echo "fluf3 failed"
# moving jaw on, mouth open 25 degrees (four species, both styles)
PORT=$port DSF=2 VIEW="Fur colours" ZOOM=4 OPEN=25 CAMS="Front,¾" node $T/shots.cjs "$out/jaw" "${JAWP:-Wolf,Cat,Ferret,Otter}" "$St" jaw || echo "jaw failed"
for d in col5 col1 fluf3 jaw; do echo "$d errors: $(cat $out/$d/errors.txt 2>/dev/null)"; done
