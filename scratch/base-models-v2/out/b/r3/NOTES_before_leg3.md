# Attempt B notes (the relay's memory; edit in place, keep it short and true)

Checkout `/tmp/claude-0/s/720324897355/scratchpad/v2/wt/b`, branch `wip/v2-b`. Last commit: beeafe5 (leg 2 changed no code). Tree clean, tsc clean, dev server stopped.
All paths below are under `/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/` unless they start with `client/`.

## Design (maker-built nose piece)
- Nose = a pad with its own outline, seated on the snout's top front corner.
  `client/src/model/noseShape.ts`: `nosePlan(shape)` = outline gauge in the plane square to the nose's axis
  (circle at shape 0 mixed into a shield: two sides from the bottom tip to the widest point at CAP = 0.4,
  half-ellipse cap above, corners joined by a 6-norm; sides bow by BOW_SOFT = 0.2 up to shape 0.6, straight at 1);
  `seatNose` = where the pad sits on the corner (balanced, tip below the snout's frontmost point).
  `client/src/model/headModel.ts`: `placeNose` / `seatNosePad` (parameters only), `noseGaugeAt` (1 on the edge),
  `noseLift` (core dome in the field via `muz`, the rest laid over in `featured`), `traceNoseRim` -> `noseRim` -> `regions.nose`.
  The snout is carved to suit: corner radius under the nose (NOSE_SEAT), shelf under a wide nose (NOSE_DROOP),
  boss forward of the mouth so the lip pads stay behind the nose (NOSE_LEAD, BOSS_MAX), eye beds kept 4 mm clear.
- Slider `nosePosition` (0 front .. 0.5 edge .. 1 top): tilt = `noseTiltAt` = 80 deg x position up to 0.5 (40 deg on
  the edge), easing to 62 deg at 1 (NOSE_TILT_EDGE / NOSE_TILT_TOP), times the corner's turn / 90 deg.
- `toonify`: noseShape = min(p, halfway to 0.6) (toony wolf 0.725, cat 0.75, ferret 0.625, base 0.6).
- Lips: `lipFrontY` (smooth omega height), `lipDisp` = function of height above the line (no closest-point distance);
  half-cosine rise, roll angle 50 deg (LIP_ROLL_ANGLE), pad height x min(1, xEnd/40) (LIP_FULL_WIDTH). `steadyLip` drops back-stepping samples.
- Mesh: `headMeshRows` (rows twice as dense to 85 mm from the front, easing to 110).
- Foam: `foamPoint` = the carved snout (`featured(z, th, true)`: no nose, no lip pads). Whisker pads end at the face (`rzBack`).

## Commits (after 2dead80)
6406199 WIP nose pad + smooth lip | 28ca5af shield plan, seat, softer toony noses | 17f027c shelf, corner radius
corrected for slope, eye bed clear of nose | e6cfab3 lips and patterns (gentler roll, foam cut to the carved snout,
whisker pads end at the face, denser rows) | 2aecdcb nose outline with a cap | beeafe5 tilt eases past the corner.

## Done and verified (all at beeafe5 = the last change of shape)
- Leg 1: capped shield kept (plan triangularity 0.41 at shape 0.6, 0.46 at 0.725, 0.52 at 0.85, 0.56 at 1, 0.27 at
  0.3, 0 at 0); nosePosition = 1 is a nose on top with a tapered tip (r1_pos1_new.png), lead there cat 1.9, rabbit 0.8.
- Leg 2, full eval `r2full/` (log r2full.log, numbers r2full/metrics.txt), all 24 bases at defaults:
  tilt 32.8-37.2; triangularity base 0.41, raccoon 0.41, ferret 0.42/0.43, fox 0.43/0.45, husky 0.44/0.48, wolf
  0.46/0.53, cat 0.48/0.55, rabbit 0.49/0.57 (toony/realistic), bear 0.27/0.28, otter 0.31, deer 0.20, dragon 0.20;
  topFr 0.40-0.51; lead 2.3-7.7 (lowest: realistic rabbit 2.3, dragon 2.8/2.9, cat 2.9/3.2, toony rabbit 3.0);
  offP99 6.8-13.7 (median 11.9; baseline 10.5-39.8); offMax 12.5-33.5 (toony cat 33.5, toony ferret 30.9, toony
  rabbit 25.5, all others <= 23.4; baseline 17-177); frontNose true on all 24.
  Build ms median 114.5 vs baseline 107 (+7 %), mesh 22.5 vs 26.5: the earlier +19 % was machine noise. Closed.
- Leg 2, all 24 bases looked at in clay (r2full/clay/sheet_1..4.png): on every base the nose is a rounded triangle
  (rounder on bear / otter / deer, a small oval tip on the dragon) seated on the top front corner, caps the corner in
  the side view, shows as a band from above, paint = bulge; the lips are two smooth lobes over one line.
  No base needed tuning. Not looked at by eye in leg 2: r2full/curv and r2full/puff1 sheets.
- Leg 2, the real app at beeafe5 (port 5202; script r2_app.sh): app2/col_grid.png (Fur colours zoomed; Front, 3/4,
  Side, Top; Toony Ferret, Wolf, Cat, Rabbit, Dragon, Realistic Wolf), app2/fluf_grid.png (Fluffy fur; Toony
  Ferret, Wolf, Cat, Realistic Wolf), app2/jaw_grid.png (Toony Wolf and Cat, moving jaw open 18 deg). No console
  errors. Nose and lips read right in all of them (the ferret is close to the fursuit reference). One open point: item 3 below.
- Leg 2, standard sweep (r2full/sweep/sweep.txt): 440 builds, 1 FAIL, 51 WARN (baseline 13 FAIL, 292 WARN).
- Leg 2, patterns (r2full/patdiff.txt): auto-split pieces fewer on 13 bases, never more (toony cat 6 -> 0, otter
  5 -> 2, rabbit 4 -> 1, ferret 2 -> 0, husky 2 -> 1, raccoon 2 -> 1; realistic cat, fox, husky, otter 2 -> 0, deer,
  raccoon 1 -> 0, dragon 2 -> 1). Open points: item 1 below.

## Left, in order
1. Patterns (the brief: no new warnings, no piece more than 0.03 worse without a reason). From r2full/patdiff.txt:
   - NEW WARNING realistic fox: "Muzzle side · White cheeks (1) (fur) needs up to 16% stretch" (area 629 mm2, a
     sliver the white-cheek marking cuts off the muzzle side now that the side is no longer auto-split; worst fur
     0.101 -> 0.164). Find where on the snout it is (nose corner? lip pad?) and fix or explain.
   - Lower jaw more stretched: toony otter 0.018 -> 0.097, realistic rabbit 0.013 -> 0.096, realistic otter
     0.023 -> 0.078, realistic cat 0.013 -> 0.065, realistic raccoon (Pale muzzle) 0.026 -> 0.060. Suspect: the
     lower-lip tuck under the line (`L.tuck` in `lipDisp`, a 9 mm Gaussian) and the chin set out in `placeNose`.
   - Muzzle side: toony raccoon 0.025 -> 0.077, realistic raccoon 0.046 -> 0.100 (one piece now, was auto-split
     in two: the price of not splitting, no warning). Realistic cat Brow · White muzzle 0.022 -> 0.056, Head top
     strip · White muzzle 0.076 -> 0.111. Toony ferret foam Cheek 0.086 -> 0.116.
   - Realistic dragon Brow 16 % -> 19 %: eye socket 220 mm from the nose, moves 0.169-0.185 with any re-mesh.
2. Tests for the new behaviour: nose is a rounded triangle (plan triangularity by shape), sits on the edge (tilt 30-50
   at position 0.5, eased at 1), outline matches the bulge and encloses the front pole, lips smooth, slider extremes
   valid, foam cut to the snout without nose and lip pads. README (nose sliders incl. "Front <-> top"), and the
   guide sentence about the foam (the foam is the carved snout; nose and lip pads are separate pieces).
3. Toony cat with the moving jaw open (app2/jaw/Toony_Cat_Front.png): the nose shows light streaks and the lower
   edge of the upper lip looks scalloped; the wolf is clean. Take one DSF=2 shot and compare with the same view of the
   baseline app (2dead80) before deciding whether it is ours.
4. The sweep FAIL (see "Known problem cases"): leave it explained, or fix it without touching the defaults.
5. Full eval + check.sh on the final commit. If no code that changes shape is touched after beeafe5, the clay and
   app looks above still stand (items 1 and 3 of the definition of finished).

## Known problem cases
- FAIL in the standard sweep: realistic bear muzzleWidth=60, "nose area 2162 mm2 does not fit its outline
  36.4 x 42.2 (ratio 1.41)", limit 1.4 (it was 1.39 before the outline got its cap). Same thing in the all-base
  sweep at noseShape = 0: toony fox 1.44, toony raccoon 1.41, realistic fox 1.52, realistic raccoon 1.49 (r1_sw/).
  Explanation: the check is a heuristic for an outline that no longer goes round the front pole; here the outline is
  one ring round the pole and paint = bulge (r2a/fox_tile.png: a round ball nose capping the narrow tip, flat-bottomed
  from the front because the tilted ball hides its own lower rim). The ratio is high because the pad is thick for its
  size and round: T = 8.7 mm (noseProtrusion 12) on a half-size of 14-18 mm, a plateau with a steep rim on a tightly
  curved tip. Numbers per base in r2_pad.txt: T / min(W, H) is 0.52-0.62 on fox and raccoon at their defaults too
  (ratio 1.25-1.31, they look right), the round outline (fills 0.79 of its box, no thinning toward the tip) adds the rest.
  Tried on paper in leg 2 and rejected, do not repeat: a lower width cap (0.8 x tip width) shrinks the default noses
  of wolf, fox, deer, ferret; a thickness cap by the tip's width (T <= 0.34 x half-width) leaves the protrusion slider
  dead on fox / raccoon / deer / ferret; scaling the height by the width the snout allows makes the height shrink
  when the user drags nose width to 120; a height cap of 0.9 x width gives a nose like the fox's, same ratio.
  What would work but changes every default pad: a rim that rounds over across at least the pad's thickness.
- Folds near 180 deg in the lip zone at slider extremes (WARN): toony cat nosePosition=0, philtrumLength=40,
  noseHeight=90, muzzleLength=0, muzzleTaper=0.3, muzzleHeight=50; toony ferret muzzleLength=0; realistic rabbit
  muzzleVertical=30, chinRecede=0; muzzleVertical=-110 on most bases. Located for toony cat nosePosition=0
  (r2_fold.txt): 28 quads over 50 deg at x = 27-31, y = -74..-75.5, z = 165, about 3 mm below the lip line's height
  and 10 mm from its samples, quads only 1 mm across, nowhere near the nose. Hypothesis, not verified: the lip line
  has come down onto the sharp edge where the front of the snout turns under into the receding chin (yStop / yRecede
  in `placeNose`), and the tuck (inward, along the normal) is deeper than that edge's radius, so the surface folds
  over. If so: fade `L.tuck` out where the line is close to yStop, or round that edge. The table surface itself
  cannot fold (it is a graph over the ray angle), only a displacement can.
- Other WARN at nosePosition = 0: realistic ferret 48.9, toony ferret 39.6, toony rabbit 39.4. Lead at
  nosePosition = 1: realistic rabbit 0.8 (the sweep's lowest), toony cat 1.9.
- Crease where a short snout meets the cheek (toony cat 33.5, toony ferret 30.9 at defaults): partly older than this
  work, already improved (cat 53 -> 35). Time-boxed by the coordinator: leave unless one concrete idea fits in a few steps.
- At shape 0.85+ (realistic wolf) the sides look slightly concave from the front (straight in plan, top corners sit
  lower on the snout's shoulders). Reads as a crisp triangle; left.

## Lessons and tools
- Triangularity measured on the mesh = the plan's own triangularity within 0.01: tune the plan offline with
  `python3 r1_explore.py` (a port of `rawGauge`; prints tri by CAP / BOW / share exponent / norm).
- The standard sweep covers 8 bases. All 24 for some keys: from `client/`,
  `SWEEP=1 OUT=<dir> WHO=all KEYS=nosePosition,noseShape npx vitest run tests/_clay.test.ts` (45 s for two keys).
- Probes (copy into `client/tests/` under a `_` name, never commit them):
  `probe_fold_r3.test.ts` -> `_fold.test.ts`: `OUT=<file> WHO=toony:cat PARAMS='{"nosePosition":0}' MIN=50 TOP=8` lists
  the folded quads near the lip line with their position, distance to the line and nose gauge.
  `probe_pad_r2.test.ts` -> `_pad.test.ts`: `OUT=<file>` prints the pad's W, H, T, the asked size and the snout tip's size per base.
  `probe_lead_r2.test.ts` -> `_r2.test.ts`: `OUT=<file> WHO=toony:cat POS=0.5,1 PARAMS='{...}'` prints the lead, where
  the frontmost non-nose point is, and the pad's frame (at a low lead that point is on the nose's rim beside its tip).
- `python3 r1_tile.py <render dir> <out.png> base_a,base_b front,q34,side 300` tiles single renders into one small image.
- App screenshots in one go: `r2_app.sh` (serves on 5202, takes the three sets, stops the server, makes the grids; about 4 min).
- Summary of patdiff.txt per base (new warnings, "(worse)", pieces more than 0.03 worse): the python snippet at the
  end of leg 2 was ad hoc; `grep -n "warning\|(worse)\|auto-split" r2full/patdiff.txt` gives most of it.
- The eye bed once pulled the nose's top corners in by 14 mm: anything that displaces the surface near the nose must
  end short of its rim.
- vitest swallows console.log: write probe output to a file.
