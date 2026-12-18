# Critic notes (looks + behaviour), attempt A
HEAD reviewed: 6284971 (wip/v2-a). Leg 1 started.
Outputs of my runs: this folder (eval.log, check.log, sweepall.log, clay/, curv/, puff1/, sweep/, sweep24/, patstat.json, patdiff.txt, metrics.txt).

## Checked so far
- (leg 1) Brief + REPORT.json read. Measurement chain (eval full -> check -> sweepall) started in background, see chain.log.

## Findings
(none yet)

## Left to check
1. numbers from my own eval/check/sweepall
2. default clay sheets (4), curvature sheet, puff1 sheet
3. app screenshots (Fur colours DSF=2 ZOOM=5 Front + 3/4; Fluffy Front; jaw open on two bases), errors.txt
4. slider response: lipPuff 0/.5/1; nose sliders stepped on two bases; combos (huge nose tiny snout; noseTilt 0/60 x protrusion 0/35; lipPuff1+lipCurve30+lipWidth1.6; muzzleLength 0)
5. build/mesh time vs baseline

## Leg 1 progress log
- My eval (clay/metrics.txt) matches the report: tilt 32.1/38.65/49.1, tri .23/.465/.56, lead 2.1/5.8/8.8 (cat 2.2, rabbit 2.1), offP99 8.44/12.17/18.03, offMax 12.94/21.5/48.52 (only toony cat >25), frontmostIsNose all 24. buildMs median 114.5 vs 107 (+7%), meshMs 28.5 vs 26.5 (+7.5%).
- noseWidthSeen / noseHeightSeen are 5-12% SMALLER than baseline at the same slider values (toony base 61.8x37.7 vs 65.7x43; fox 43.1x29.6 vs 47.8x34.1) -> saved designs get a smaller nose. (minor, to confirm with slider stepping)
- Viewed all 4 clay sheets (critic/clay/sheet_1..4.png).
  GOOD: clear rounded triangle on base/wolf/husky/fox/cat/rabbit/raccoon/ferret both styles; bear/otter/deer rounder but wider at top; nose caps the top-front corner in side view and shows a clear band from above on all 24; outline sits on the bulge; lip pads are broad smooth domes, one clean line.
  SUSPECT 1 (major?): front view, Realistic set: lip line ends in strong DOWN-HOOKS at both corners (realistic base, husky, wolf, fox, raccoon, dragon = 'table'/frown shape; toony dragon too). Side views show the line sloping down toward the mouth corner. Need baseline comparison -> critic/cmp_front.png
  SUSPECT 2 (minor/major?): side view: nose pad sits proud of the bridge with a step at its rear top edge (toony fox, wolf, husky, realistic wolf) -> critic/cmp_side.png
  SUSPECT 3: toony cat: step/fold where snout meets cheek (side), boxy slab planform from top; toony rabbit / realistic rabbit / realistic cat: lip centre is a small sharp '^' touching the nose apex, lobes flat. -> critic/cmp_top.png
  SUSPECT 4: snout planform more tapered toward the nose than baseline (top views) - check cmp_top.
