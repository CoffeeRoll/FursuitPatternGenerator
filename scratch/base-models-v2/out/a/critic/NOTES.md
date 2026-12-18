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
- GATES (my run, check.log): tsc exit 0; lint 15 warnings 0 errors; build OK; tests 26 files 441 passed.
- SWEEP 8 bases (sweep/sweep.txt): 440 builds, 0 FAIL, 60 WARN (all 'lip off-line dihedral max > 35'): 36 toony cat (default itself 48.5), worst ~180 deg at muzzleLength=0 (5 bases), muzzleVertical=-110 (3), toony cat muzzleSlope=-25 169.5 / mouthCornerOffset=-60 156, realistic rabbit noseWidth=120 180 / muzzleTaper=1.15 179 / noseTilt=60 97. Baseline had the muzzleLength/muzzleVertical/muzzleSlope/mouthCorner folds too (13 FAIL 292 WARN) -> not regressions; rabbit noseWidth=120 + noseTilt=60 still to compare.
- PATTERNS (patdiff.txt): auto-split 78 -> 100, 38 new warnings = GATE MISSED (brief: fewer splits, no new warnings). Also 'Lower jaw' max stretch up on several (0.027->0.077, 0.037->0.076), one foam 'Muzzle top' 0.007 -> 0.263. To summarise per base.
- cmp_front.png / cmp_side.png (baseline vs new): CONFIRMED in clay: lip line at the front sits ~15-25 px higher on the snout than baseline while the mouth corner stays -> on Realistic bases the line slopes DOWN to the corner (side view) and the front view shows drooping ends (frown) on realistic base/wolf/husky/fox/raccoon/dragon + toony dragon. Baseline lines were level. Severity to settle with app screenshots + numbers (changed_base.json vs changed_new.json).
- cmp_top.png: snout planform more tapered to the nose (toony base), boxier on toony cat/otter; to quantify.
- curv/sheet_1.png: lip crease is ONE clean line, no W spikes, no centre kink in the pads. Faint ridge streaks inside each lobe (toony wolf/base, realistic wolf/bear); radial comb streaks at muzzle/face fillet on toony cat + ferret (older artefact; compare with baseline); realistic rabbit: thin crease on the centre line of the chin below the lip + scallops by the nose; realistic bear: sharp red/blue pair at the outer ends of the lip line.
- master.sh (background) does: scratch numbers (changed_base.json, changed_new.json), app shots (app_*/, grid_*.png), clay combos (combo/, combo_nose.png, combo_lip.png, combo/metrics.txt), slider stepping (changed_new_steps.json). Markers in master.log.
- puff1/sheet_1.png (lipPuff=1): toony ferret/wolf/base get plump round lobes (good, close to the fursuit reference). Toony cat and realistic rabbit look UNCHANGED vs default (flat lobes; report admits lipPuff >0.5 is dead on cat+rabbit because pads are held behind the nose tip, lead only ~2 mm) -> to confirm with stepping numbers. Realistic wolf: frown ends visible.
- cmp_curv.png (baseline vs new curvature): W spikes / medial kinks / centre kink of the baseline are GONE - clear win. Radial comb streaks at muzzle-face fillet (toony cat, ferret) are the same as baseline (not worse). Realistic rabbit chin centre-line crease is in baseline too. New-only small things: red scallops by the nose on realistic rabbit; realistic bear has a strong ridge+crease arc at each outer end of the lip pads; faint ridge 'veins' inside the lobes (toony wolf/base).
- PATTERN per base, no jaw (from patdiff.txt): split pieces sum 34 -> 45. MORE splits on 12 bases (toony base/bear/deer/ferret/fox/raccoon/wolf +2 each, realistic deer/dragon/raccoon/wolf +1, ferret +2); fewer on 6 (toony cat, otter, rabbit, realistic cat, fox, otter). New stretch warnings on 7 bases: toony cat foam 'Muzzle side lower back' 78%, realistic husky foam 34%, realistic rabbit foam 'Muzzle top' 26% (0.007 -> 0.263), toony raccoon foam 21%, realistic ferret fur 18%, realistic base foam 16%, realistic wolf foam 15%. NOT in the report: 'Lower jaw' max stretch up by >0.03 on 9 bases (e.g. rabbit 0.013->0.069, raccoon 0.027->0.077, wolf 0.037->0.076, husky 0.050->0.085, toony dragon 0.073->0.116) and 'Muzzle top' up on 7 (realistic cat 0.012->0.141, toony cat 0.022->0.079, toony rabbit 0.013->0.065).
