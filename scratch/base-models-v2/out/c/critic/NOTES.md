# Critic notes, attempt c (look + behaviour review), leg 1
HEAD reviewed: 02f6732 (branch wip/v2-c). All outputs under out/c/critic/.

## Checked so far
- Brief read; reference photos and baseline sheet_1 viewed.
- eval.sh full started (log: eval_full.log).

## Findings
(none yet)

## Left to check
1. eval full numbers (metrics.txt, sweep/sweep.txt, patdiff.txt)
2. check.sh
3. sweepall (sweep24/sweep.txt)
4. clay sheets 1-4, curv sheet, puff1 sheet
5. app shots (fur colours front + 3/4, fluffy front; jaw open on two bases)
6. slider response / breaking (lip puff 0/0.5/1, nose sliders stepped, combos)

## Leg 1 progress log
- eval full: metrics.txt read (my own run). Defaults: tilt 32.7-46 (all 24 in 30-50), tri 0.33-0.56 (all canine/feline/mustelid/rodent bases >= 0.41; bear .35/.39, deer .35/.35, dragon .34/.33), lead 2.8-9.7, offP99 6.97-14.71 (only toony cat 14.71 > 12), offMax 11.2-40.4 (toony cat 40.4, toony ferret 25.17 marginal), frontNose true on all 24, buildMs 87/95.5/136 vs 99/107/147, meshMs 20/21/36 vs 23/26.5/37 (faster than baseline).
- sweep (8 key bases): 439 builds, 22 FAIL, 63 WARN (baseline 13 FAIL, 292 WARN). GATE "0 FAIL" MISSED and FAIL count is above the baseline. See sweep/sweep.txt, sweepdiff.txt.
- chain.sh started (scratch measurements -> scratch/critic.txt, clay renders -> sheet_*.png, app shots -> app_*.png, check.sh -> check.log, sweepall -> sweepall.log). chain.log has the stage times.
