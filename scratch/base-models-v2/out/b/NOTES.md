# Attempt B notes (the relay's memory; edit in place, keep it short and true)

Checkout `/tmp/claude-0/s/720324897355/scratchpad/v2/wt/b`, branch `wip/v2-b`. Last commit: beeafe5. Tree clean, tsc clean.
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
whisker pads end at the face, denser rows) | 2aecdcb nose outline with a cap (below) | beeafe5 tilt eases past the corner (below).

## Done and verified
- Handover item 1 (leg 1, 2aecdcb): the capped shield is KEPT. Before it the widest point was at the top of the
  outline, which lies on top of the snout and is foreshortened from the front: concave "bat". Now front and 3/4 views
  read as a soft rounded triangle (r1_cmp_nose.png = old | new pairs; r1_new_nose.png). Tuned CAP 0.35 -> 0.4 and
  BOW_SOFT 0.3 -> 0.2 so the defaults reach the brief's 0.40: plan triangularity 0.41 at shape 0.6, 0.46 at 0.725,
  0.52 at 0.85, 0.56 at 1, 0.27 at 0.3, 0 at 0 (r1_cands.png shows the candidates; row C is what is in).
- Quick eval at 2aecdcb (r1q2/, r1q2.log; defaults are identical at beeafe5): tilt 32.9-36.3; tri ferret 0.42,
  wolf 0.46, cat 0.48, base 0.41, dragon 0.20, realistic wolf 0.53, rabbit 0.57, bear 0.28; topFr 0.40-0.51;
  lead 2.3-7.5; offP99 7.8-13.7; offMax 12.5-33.5 (toony cat 33.5, toony ferret 30.9); frontNose true on all 8;
  build ms median 130 vs baseline 110 (+19 %, noisy on a shared machine).
- Handover item 2 (leg 1, beeafe5): at nosePosition = 1 the tilt was 77-80 deg and the outline, projected onto the
  front face, stretched by 1/cos(tilt + lean): a "golf tee" (cap on top, thin stem down the face, lip pushed down
  14 mm; r1_pos1_old.png). With the top at 62 deg it is a nose on top with a tapered tip over the edge
  (r1_pos1_new.png). Lead at position 1: toony cat 0.5 -> 1.9, realistic rabbit 0.2 -> 0.8, wolf 3.6, dragon 1.8;
  the lip no longer moves. Position <= 0.5 is unchanged to the digit.
- Sweep of nosePosition + noseShape on ALL 24 bases at beeafe5 (r1_sw/sweep.txt): 120 builds, 4 FAIL, 4 WARN,
  lead min 0.8 (see "Known problem cases").
- Earlier (still true): sweep of 8 bases after 17f027c: 0 FAIL (x/sw5). Patterns diagnosed and fixed in e6cfab3
  (e2/patdiff.txt was the input; foam muzzle sides 0.075-0.10, were 0.11-0.18; toony cat offMax 53 -> 35).

## Left, in order
1. noseShape = 0 on fox and raccoon (the 4 FAILs below): look at one render, fix in `placeNose` if it is a real blob.
   Then toony cat at nosePosition = 0 (180 deg fold in the lip zone): look, fix or record.
2. All 24 bases in clay after the last change of shape (four sheets from the full eval): tune where a base needs it.
3. The real app on port 5202 (the screenshots under app/ are older than the nose reshaping: retake):
   Fur colours zoomed Front, 3/4, Side, Top; Fluffy fur; Toony Ferret, Wolf, Cat, Rabbit, Dragon, Realistic Wolf; one moving jaw.
4. Tests for the new behaviour: nose is a rounded triangle (plan triangularity by shape), sits on the edge (tilt 30-50
   at position 0.5, eased at 1), outline matches the bulge and encloses the front pole, lips smooth, slider extremes
   valid, foam cut to the snout without nose and lip pads. README (nose sliders incl. "Front <-> top"), and the
   guide sentence about the foam (the foam is the carved snout; nose and lip pads are separate pieces).
5. Build time: +19 % vs baseline (brief: about +15 %). Not yet looked at.
6. Full eval + check.sh on the final commit; re-read final/patdiff.txt (new warnings, pieces that stretch more).

## Known problem cases
- FAIL (all-base sweep only; the standard sweep's 8 bases have neither fox nor raccoon): noseShape = 0 gives
  "nose area does not fit its outline": toony fox 1.44, toony raccoon 1.41, realistic fox 1.52, realistic raccoon 1.49
  (limit 1.4 = surface area / (width seen x height seen)). A round nose nearly as wide as a narrow snout tip wraps it
  like a hemisphere. Not from leg 1 (the plan at shape 0 is a circle before and after). Places to look: the width
  cap `0.8 * wm0 * taper * ...`, the shelf allowance `NOSE_DROOP * min(H, 0.75 W)`, the thickness cap `T`.
- WARN at nosePosition = 0, lip off-line dihedral max: toony cat 179.8 (a fold), realistic ferret 48.9, toony ferret
  39.6, toony rabbit 39.4.
- Crease where a short snout meets the cheek (toony cat 33.5, toony ferret 30.9 at defaults): partly older than this
  work, already improved (cat 53 -> 35). Time-boxed by the coordinator: leave unless one concrete idea fits in a few steps.
- Realistic dragon Brow piece 16 % -> 19 % stretch: eye socket, 220 mm from the nose, varies 0.169-0.185 with any
  re-mesh; same warning as the baseline.
- Highest nose area ratios in the 8-base sweep: realistic bear muzzleWidth=60 1.39, muzzleTaper=0.3 1.38.
- At shape 0.85+ (realistic wolf) the sides look slightly concave from the front (straight in plan, top corners sit
  lower on the snout's shoulders). Reads as a crisp triangle; left.

## Lessons and tools
- Triangularity measured on the mesh = the plan's own triangularity within 0.01: tune the plan offline with
  `python3 r1_explore.py` (a port of `rawGauge`; prints tri by CAP / BOW / share exponent / norm).
- The standard sweep covers 8 bases. All 24 for some keys: from `client/`,
  `SWEEP=1 OUT=<dir> WHO=all KEYS=nosePosition,noseShape npx vitest run tests/_clay.test.ts` (45 s for two keys).
- Probe for the nose lead and placement: copy `probe_lead_r2.test.ts` to `client/tests/_r2.test.ts`, run with
  `OUT=<file> WHO=toony:cat POS=0.5,1 PARAMS='{...}'`; it prints the lead, where the frontmost non-nose point is, and the pad's frame.
  At a low lead that point is on the nose's rim beside its tip (gauge 1.00), not on the lip pads.
- `python3 r1_tile.py <render dir> <out.png> base_a,base_b front,q34,side 300` tiles single renders into one small image.
- The eye bed once pulled the nose's top corners in by 14 mm (found with a probe that prints what moves the rim off
  the hull): anything that displaces the surface near the nose must end short of its rim.
- vitest swallows console.log: write probe output to a file. Never commit `client/tests/_*`.
