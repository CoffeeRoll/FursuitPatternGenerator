# Attempt B notes (the relay's memory; edit in place, keep it short and true)

Checkout `/tmp/claude-0/s/720324897355/scratchpad/v2/wt/b`, branch `wip/v2-b`. All paths below are under `/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/` unless they start with `client/`.
STATE: REVIEW ROUND in progress, review leg 2 of at most 3 done (see the line "Leg 2 ended at" below for the last commit). Dev server not running.
Two reviewers found faults in the build that was "finished" at 103e36d; "Review findings" right below says what is fixed and what is next, in order.
Everything from "Design" down describes the build at 103e36d and is still true unless "Review findings" says otherwise.
THE DEFAULT SHAPE CHANGED IN REVIEW LEG 2 (L3, commits f69c2b3 + aa158a3): on 14 bases the mouth is set lower under the nose (longer philtrum,
deeper chin). Everything recorded below about lip heights, the lower jaw's patterns and the clay / app pictures of those bases is older than that:
the clay sheets of all 24 and the app shots must be retaken and looked at in the last leg.
NOT yet re-run in this round: full eval (`final2/`), check.sh (full suite), the all-base sweep (`eval.sh <checkout> <out> sweepall`), app screenshots.

## Review findings (reviews: REVIEW_look.json = L0..L15, REVIEW_code.json = C0..C11 with details in critic_code/NOTES.md F1..F16)
### Review leg 2 (outputs in `v2/`)
- L3 major, the frown: FIXED (f69c2b3, aa158a3). `client/src/model/headModel.ts`: new `mouthDrop` (called in the constructor after the first
  `seatNosePad`, before the tables): finds the mouth corner on the volume itself (same walk as `zMouthCorner`: forward along the mouth line from
  the eye until the line is no further out than the eye) and returns how far the mouth must come down for the line to fall at most
  LIP_FALL = 4 mm from the front curve to the corner (softplus; judged at the usual philtrum LIP_PHILTRUM = 7 so the philtrum slider still moves
  the mouth one for one; never more than LIP_DROP_PAST = 5 mm below where a nose on the front of the snout would have put it). `this.lipDrop` is
  then used by `placeNose` (lipLow, so chin depth, yRecede and the lean of the snout's front are set out for the lower mouth: second
  `seatNosePad`) and by `buildLip` (`layOut(more)`: ySplit = yNose - P - more, re-checked there against the exact corner; `lipShape.philtrum` =
  more, and `lipDisp` lets the pads part at the middle as under a short philtrum).
  LESSON that cost the previous leg its estimate: the table's angle theta is NOT the geometric angle: ray j points along (gw sin th, gh cos th)
  with gw, gh the slice's half width and height. `mouthDrop.side()` now measures it the same way; the estimate then equals what `buildLip` needs
  on all 24 (v2/md2.txt: guess, used, guess on the finished head, fall) and the chin is no longer carved 3-7 mm too deep on five realistic bases.
  Numbers (v2/md2.txt, v2/lipnum_d.txt is one step older): drop toony base 7.8, bear 9.1, dragon 12.9, husky 3.9, otter 1.8, others < 1;
  realistic base 22.1, bear 19.0, cat 6.5, dragon 25.3, fox 10.8, husky 19.3, otter 17.9, rabbit 13.0, raccoon 11.9, wolf 13.1, deer / ferret < 1.
  Fall now: <= 4.9 except realistic bear 6.2, rabbit 5.9, otter 6.8, toony dragon 7.6, realistic dragon 7.7 (was up to 33; baseline up to 7).
  Looked at (before the angle fix, drop 3-7 mm larger on five realistic bases): v2/fr_ab.png (front + side of toony base, bear, dragon, husky,
  realistic base, dragon, wolf, otter, husky, fox), v2/cmp_before_after.png (realistic fox, otter, rabbit before | after): the lip line is
  level across the front with the small peak under the nose, no down-hooks; lobes fuller on the realistic bases (pad 3.2 mm where there is room).
  NOT yet looked at after the angle fix and at all 24: do it on the final clay sheets (realistic fox had a chin lump below the lip in the side
  view with the 7 mm over-carve; check that it is gone or mild).
  Quick eval at f69c2b3-before-angle-fix (v2/q1.log): tilt 32.9-37.8, tri 0.20-0.56, lead 2.1-7.1 (realistic rabbit 2.1, was 2.3), offP99
  7.5-13.7, offMax 16.4-33.5, nose frontmost on all 8. Standard sweep at f69c2b3 (v2/sw1/sweep.txt): 440 builds, 0 FAIL, 56 WARN (was 1 FAIL,
  51 WARN; the realistic bear muzzleWidth=60 ratio FAIL is gone). Patterns of all 24, with and without jaw, at f69c2b3 (v2/pat1.json,
  v2/patdiff1.txt): auto-split pieces 78 -> 24 as before, "2 new warnings" = the realistic dragon Brow as before; worse by more than 0.03: toony
  ferret foam Cheek (known) and NEW realistic otter fur 'Muzzle side - Pale muzzle' 0.088 -> 0.124 (no warning; the mouth is 18 mm lower on a
  very short snout and the piece takes in more of the rounded front).
  Build time: `mouthDrop` adds about 100 marches and a second `seatNosePad`; quick eval medians 137.5 vs 110 ms were taken on a loaded machine
  and are NOT a fair comparison: time it in the full eval (budget +15 %; if over, take 2 mm steps in `mouthDrop`'s walk and refine the last one).
- Side effects of L3, fixed in aa158a3: (1) `buildLip`: `frontStart >= 1` (on the toony bear the corner is now within one sample of the front
  curve's end; `edgeClearOfLip` and the tests need a side part of at least one step). (2) Lower-face markings: with the mouth back down, the
  pale underside of realistic wolf and realistic base ran 5.5 mm below the mouth on average, inside the old easing zone [8, 4] of
  `edgeClearOfLip`, which left a 2-4 mm sliver above the line (the baseline had a 337 mm2 sliver 'Lower jaw' there too). LIP_STRIP_BELOW is now
  [6.6, 5.9]: those two are lifted to an even 6.2-7.5 mm strip above the lip like fox and husky; everything 6.6 mm or more below is untouched
  (v2/strip2.txt: realistic dragon -6.9 and realistic rabbit -7.2 are the nearest, 0.3 mm from the zone: if the mouth moves again, re-run the
  probe idea in v2/strip2.txt). TEST CHANGED (ours, mouthLip.test.ts): realistic wolf moved from "stays below the mouth" to "leaves a strip wide
  enough to sew", realistic base added there, realistic ferret added to "stays below".
- C0/F1 major, Nose height sawtooth: VERIFIED AND FIXED (1473904), the reviewer's prototype taken over: `seatNose` (client/src/model/noseShape.ts)
  finds the tallest nose that fits by halving between a height that fits and one that does not (`fit(H)`), instead of `H * 0.88` up to 12 times.
  Built half-height by slider 15..90 in steps of 5 (v2/saw.txt): toony cat ... 25.0 26.9 27.1 27.3 27.5 27.5 27.6 27.6 27.6; realistic wolf
  ... 35.0 35.8 36.0 36.2 36.4; toony ferret ... 27.5 29.4 29.6 29.8 30.0 30.2 30.2 30.3: rises, then stays (was 26.5 -> 23.76 at 53 -> 54 on the
  cat). Defaults unchanged (the fit is only searched when the asked height does not fit). Test: nosePad.test.ts "Nose height: the built nose
  grows with the slider, then stays at the tallest that fits" (toony cat, realistic wolf, toony rabbit, 15..90 in steps of 3; uses `noseFrame`,
  so C10/F4 "unused getter" is moot).
- C1/F6 major, stop seam jumps onto the nose pad: VERIFIED AND FIXED (8ddd273), the reviewer's one-line fix: `findStop` reads the top line on
  the carved snout (`foamPoint(z, 0)`, no nose pad, no lip pads). v2/stop_before.txt / stop_after.txt: toony bear noseProtrusion 18 -> 19:
  stop 152.3 -> 182.0 before, 152.3 -> 149.4 after (149.4-152.3 over 12..35); toony base nosePosition 0.75 -> 0.8: 156.3 -> 195.3 before,
  156.3 -> 156.2 after; zStop on all 24 defaults identical before and after. Test: nosePad.test.ts "the stop behind the snout stays where it
  is when the nose is pushed out or moved on top" (spread < 5 mm).
- Tests at 8ddd273: nosePad (105), features, seams, mouthLip, splitHead: 215 passed (v2/t4.log); markingClip, fur, picking passed at aa158a3.
  The FULL suite (check.sh) has NOT been run since L3. tsc clean at 8ddd273.
- Quick eval at 8ddd273 (v2/q2.log, 8 key bases): tilt 32.9-38.0, tri 0.20-0.56, topFr 0.40-0.50, lead 2.2-7.1 (realistic rabbit 2.2), offP99
  7.5-13.7, offMax 14.0-33.5 (toony cat 33.5, the known cheek crease), nose frontmost on all 8; ms median 131.5 vs 110 (loaded machine).
- Leg 2 ended at commit 8ddd273 (f69c2b3, aa158a3, 1473904, 8ddd273 are this leg's). Tree clean, no tests/_* tracked, nothing on port 5202.
  (Untracked scratch left in client/tests: _clay.test.ts, _patstat.test.ts, _lipnum.test.ts: the tools' own copies, ignored by git.)

Done in review leg 1 (commits 10358a6, 7c1a2c3, dafc50a, 0683945; outputs in `v1/`):
- L0 blocker, moving jaw: 37-71 mm triangles across the lip line. FIXED (10358a6). Cause as the reviewer said: `meshPolygon` kept triangles by the
  middle of their (u, v) while they were chosen on the flat map `plane`. With `plane` the keep-test is now done on the flat map against the mapped
  boundary rings (`client/src/pattern/meshPiece.ts`; without `plane` nothing changes: patterns bit-for-bit as before). Reviewer's probe on all 24
  (v1/jawmesh_fix.json): jaw above the lip line 0 mm2 everywhere (was up to 1451), longest edge at the front 3.2-10.5 mm jaw / 3.8-12.7 head
  (baseline 4-11.5 / 14-21). Test: splitHead.test.ts "the meshes keep to their side of the lip line (all 24 bases)".
  Not yet looked at in the app with the jaw open (OPEN=25, last argument `jaw`): do it with the other app shots.
- L1 blocker, the throw on toony bear at Chin recede 0.98 / 1: FIXED (7c1a2c3). It was `polygonClipping.union(big, rest.small)` in the marking loop
  of `buildRegions`. New helper `clipSteady` (`client/src/model/regions.ts`): on a throw the operation is retried with both shapes rounded onto a
  grid (1e-9, 1e-7, 1e-5); null if all fail and the caller keeps what it had; used for the four clip calls of the marking loop. chinRecede 0.9..1
  in 13 steps, with and without jaw: all build, the marked area runs smoothly through 0.98 and 1 (v1/throw_bear_fix.txt). Test: tests/markingClip.test.ts.
- L1 blocker, the "nose area does not fit its outline" FAILs (realistic bear muzzleWidth=60 on the key bases; 17 more on the other 16 bases):
  NOT A DEFECT OF SHAPE, EXPLAINED under "Known problem cases" (the sweep's ratio check, tools/_clay.test.ts:629, is a heuristic for an outline that
  has left the front pole; here the outline is one ring round the pole and the pad is a thick thimble on a narrow tip; the reviewer's renders are
  "clean domes"). Left. Toony rabbit muzzleVertical=-110 "nose region empty" fails in the baseline too.
- L4 major, Lip puff dead above 0.5: FIXED (0683945). `lipDisp` and `buildLip`: the pad's width (the fit `size`, the roll width `w`, the reach
  `rFront`) goes by the pad height capped at its value at LIP_PUFF_FIT = 0.5 (`ampFoot`, `tuckFoot`), so up to 0.5 nothing changes (defaults
  identical: v1/lipnum_puff.txt) and above it the pad keeps its width and gets higher: largest pad at 1 = 2.0 x at 0.5 on every base (toony base
  2.8 -> 5.6 mm, like the baseline's 2.9 -> 5.8; before: 2.8 -> 2.6). All 24 at lipPuff 1 (v1/puff1/metrics.json): off-line folds p99 10.5-22.5,
  max 20.7-34.9 (toony cat 45.0, its cheek crease); lead 2.6-7.7, nose frontmost everywhere. Looked at v1/puff1_tile.png (toony base, cat,
  realistic wolf at 1): plump smooth rolls, no ridges. Tests: nosePad.test.ts "lip puff" (24 bases: 0.25 < 0.5 < 0.75 < 1, and 1 >= 1.5 x 0.5);
  CHANGED existing test "stay smooth with the lip puff all the way up": limits p99 16 -> 24, max 36 -> 32 (40 on the short toony snouts), because
  the pads are now twice as high at 1 (they did not grow at all when the limit was set). The extremes test got a 60 s timeout (40 builds ran
  into vitest's 5 s default on the shared machine).
- L15 polish: label 'Round <-> triangle' (params.ts, README), Lip puff hint says what happens above 0.5. C11/F5 polish: headMeshRows comment 85 / 110. DONE.
- Housekeeping: the reviewers' probes `client/tests/_cc_*`, `_critic.test.ts` and `_baseHeadModel.ts` (untracked) moved to probe_stash/cc/ so the
  full suite does not run them. AMONG THEM ARE THE CODE REVIEWER'S OWN PROTOTYPE FIXES (not read by me, diff them against the sources before
  writing your own): `_cc_noseShape_fix.ts` + `_cc_sawfix.test.ts` (C0/F1 sawtooth), `_cc_headModel_fix.ts`, `_cc_headModel_fix2.ts` +
  `_cc_stopfix.test.ts`, `_cc_stop*.test.ts` (C1/F6 stop seam), `_cc_width.test.ts`, `_cc_sliders.test.ts` (C3/F2 dead ranges),
  `_cc_meshPiece_fix.ts`, `_cc_splitHead_fix.ts` + `_cc_jawfix.test.ts` (L0, already fixed here), `_cc_shape.test.ts` (C2/F7).

NEXT for the LAST leg, in this order (items 1-3 of the old list, L3 / C0 / C1, are done: see "Review leg 2" above):
A. Gates first, they take 15 steps and the pictures decide: (1) `tools/eval.sh <checkout> out/b/final2` (6 min): look at final2/clay/sheet_1..4
   (all 24 after L3: is the lip line level with its small peak, are the lobes clean, is the chin under the lowered mouth natural; look hardest
   at realistic fox, raccoon, cat, wolf, rabbit, otter, base, bear, dragon and toony base, bear, dragon), final2/puff1 sheet, sweep.txt (expect
   0 FAIL), patdiff.txt (expect: auto-split 78 -> 24, "2 new warnings" = realistic dragon Brow, worse > 0.03: toony ferret foam Cheek and
   realistic otter fur Muzzle side 0.124; and read the Lower jaw lines: L3 should have brought L11 back toward the baseline), buildMs against
   the baseline (+15 % budget; `mouthDrop` is about 120 marches plus one more `seatNosePad`: if over, walk in 3 mm steps and refine).
   (2) `tools/eval.sh <checkout> out/b/sweep24b sweepall` (8 min): list every FAIL here (the ratio FAILs are explained under Known problem
   cases; anything that throws is a blocker). (3) `tools/check.sh <checkout>` (4 min). (4) the app on port 5202: `r2_app.sh` and `r4_jaw.sh`
   (jaw open: OPEN=25, last argument `jaw`): Fur colours zoomed Front, 3/4, Side, Top + Fluffy fur on Toony Ferret, Wolf, Cat, Rabbit, Dragon,
   Realistic Wolf; NEW to look at: the pale band above the lip on Realistic Wolf and Realistic Generic base (marking lifted, see leg 2), the
   slot between upper lip and mouth lining with the jaw open (L2), no stretched triangles (L0). Stop the server.
B. Then, only with steps to spare, the remaining majors below (4, 5); otherwise explain them in the report as written there.
C. README: add one sentence that the mouth is set lower under the nose where the lip line would otherwise droop to its corners (Muzzle >
   Mouth), if the README describes where the mouth sits; check `grep -n philtrum README.md`.
4. C3/F2 major: dead ranges (Nose width capped at the default on 8 of 24 bases, toony ferret dead from 41.9 to 120; Nose protrusion dead above
   11-20 of 35): let the caps in `placeNose` ease in. Not verified by me. If there is no time: explain (the pad cannot be wider than the snout's
   tip or thicker than it is deep; the sweep's ratio FAILs above show what happens when it gets close).
5. C2/F7 major, the rest: snout planform bowed (up to -15.6 mm half-width at mid-snout), mouth corner moved (toony otter -21.8 mm): not looked
   at yet; critic_code/shape.txt, elsewhere.txt. At least state each in the report with its reason.
6. Then the gates: sweepall (list every FAIL here), eval `final2/`, check.sh, clay sheets by eye, app shots (Fur colours zoomed Front, 3/4, Side,
   Top; Fluffy fur; Toony Ferret, Wolf, Cat, Rabbit, Dragon, Realistic Wolf; one base with the jaw open: `r2_app.sh`, `r4_jaw.sh`).
Minor, not started (take only if a few minutes): L5 hairpin at the realistic bear's mouth corner (model.lip turns 176 deg at the corner; let
`steadyLip` cover the first segments, frontStart = 1; test "largest turn <= 45 deg on all 24"); L6 folds 25-34 on the three short toony snouts
(time-boxed before, leave); L7 / C7 moving-jaw mesh 1.7 x slower (re-time now that the flaps are gone; leave); L8 outline at muzzleLength = 0;
L9 sharp tip on small noses (floor the tip radius in mm); L10 pedestal on realistic rabbit / cat; C4/F8 build time; C5/F11 lift outside the paint
at muzzleVertical -110; C6/F12 steadyLip drops samples (resample after dropping); C8/F14 foam bevels measured on the finished surface (use
foamPoint / foamNormal in buildPattern.ts:234-262); C9/F16; L13, L14 polish; C10/F4 unused `noseFrame` getter.
L12 (tests): split-head and clip tests are in, lip puff is in; still wanted: largest turn of model.lip (with L5).

### Plan for the lip line (L3): HISTORY, built in review leg 2 (see above; the corner is found on the volume before the tables, so chin and line agree). Kept for the numbers before the change.
Now: `buildLip` puts the split a philtrum below the nose's bottom tip (`ySplit = yNose - P`), the outer end of the front curve at
`yJoin = ySplit - 0.3 D`, and the line then comes down (or up) to the mouth corner by `fall = yJoin - ySide`. The nose moved up onto the edge, the
corner stayed: fall (v1/lipnum_before.txt, column "fall") is toony base 11.0, bear 12.3, dragon 20.7, husky 6.9; realistic base 25.6, bear 21.4,
cat 9.2, dragon 33.0, fox 14.1, husky 22.3, otter 20.9, rabbit 16.6, raccoon 15.0, wolf 16.2. The other ten are fine and should stay as they are:
toony fox 1.4, rabbit 1.2, raccoon 1.5, wolf 0.6, otter 4.2, cat -5.2, ferret -10.0, deer -12.7; realistic deer 1.9, ferret 2.0.
(The baseline had -5.2 on toony base, 6-7 on realistic base / husky / dragon: up to about 7 does not read as a frown.)
Wanted: the front curve lower by E = smooth-positive(fall - 5) where the fall is too big (a longer philtrum; the nose stays; the reference
photo's philtrum is about 0.9 of the nose's visible height, so 15-25 mm is in character), nothing elsewhere.
The catch: the snout is carved for the lip in `placeNose` (parameters only, before the tables): `lipLow = seat.yTip - philtrumLength - lipCurve`
sets `hhChin` (how deep the chin reaches), `yRecede` (where the chin starts to recede), `yStop` / `lean` (the front leans back by `boss` from the
nose corner down to the lip). Lower the line in `buildLip` alone and the lobes land on the receding chin. But the corner's height is only known
from the tables (zMouthCorner comes from the eye and the stop).
Tried on paper:
 (a) "the mouth stays where a nose on the front of the snout put it": parameters only, E_full = seat.yTip - yFrontOld with
     yFrontOld = ycTip + 0.45 hm0 taper - 0.5 noseHeight (1 + 0.08 noseShape) (the baseline's nose bottom; v1/calib.txt, columns yTipSeat,
     yFrontOld, lift = 10.0-20.9 mm). Falls become about: toony base -3.6, bear -1.6, cat -15.2, deer -28.3, dragon 0.5, ferret -20.7, fox -10.5,
     husky -5.9, otter -8.2, rabbit -10.8, raccoon -10.0, wolf -11.8; realistic base 9.5, bear 6.0, cat -1.5, deer -14.9, dragon 12.1, ferret
     -9.7, fox 1.1, husky 8.1, otter 7.4, rabbit 3.2, raccoon 2.3, wolf 2.7. No frown anywhere and chin / lower jaw / jaw slot back to the
     baseline at once, but the toony lines that are level now would climb 10-28 mm to the corner again, as in the baseline.
 (b) a parameters-only guess of the corner's height (ycm - 0.1 hm0): off by -21..+8 mm, useless. (NB the yCorn column in v1/calib.txt is wrong,
     it was read at 96 deg instead of THETA_MOUTH; the right corner heights are column yCorn of v1/lipnum_before.txt.)
 (c) RECOMMENDED, two steps: in `placeNose` carve for the lowest mouth the line may take (lipLow from min(seat.yTip, yFrontOld), as in (a): chin
     depth and yRecede become the baseline's, the front stays upright-leaning from the nose corner down to there); in `buildLip`, where the corner
     is known, take E = min(E_full, smooth-positive(fall - 5)) and `ySplit = yNose - P - E` (keep P <= 0.4 room, P + E + D <= 0.75 room). Then
     check: the lead (the "Room for the pads" loop in the constructor probes at placed.lipLow + 3 + 6 j: make it probe where the line can be),
     `lipShape.yTip` / the pads' room (they get taller room: fuller pads at the default), the chin's look on bases with E = 0 (deeper chin under
     an unchanged line: toony fox, wolf, rabbit, raccoon; compare with base/clay), the tests in mouthLip.test.ts, patterns of the lower jaw.
     If (c) looks wrong on the E = 0 bases, fall back to (a) for the realistic set only via the same clamp with E_full.
Measure with the probe `probe_lipnum_v1.test.ts` (copy to client/tests/_lipnum.test.ts): fall should end at <= about 6 on every base.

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
- Moving jaw (leg 4), `client/src/render/splitHead.ts`: with a moving jaw the head is drawn from two meshes of its own (head without
  jaw, jaw), triangulated region by region with `meshPolygon`, not on the viewport grid. Now: the front (`fineFrontEdge`: 50 mm back
  from the front, or 8 mm behind the nose / the front curve of the lips where they reach further, at most 110) is meshed at 2 mm
  (edges 1.5), the rest at 5 mm as before (edges 1.5 too, so the two parts meet point for point: 0 gap on all 24); the front's
  triangles are chosen on `frontPlane`, a flat map around the front pole (rings -> circles, spaced so small squares stay square),
  handed to `meshPolygon` as the new option `plane` (nobody else passes it: patterns and the printed base are bit-for-bit unchanged);
  `poleNormals`: normals within 8 mm of the pole from four points around the vertex; `fanPole`: every triangle at the pole gets its
  own copy of the pole vertex with the texture coordinate of its own direction.
- Markings (leg 3): `edgeClearOfLip` in `client/src/model/regions.ts`, used by the 'lowerFace' marking. Where the marking
  comes up to the mouth (its edge on average less than 4 mm below the lip line along the snout's side; eased in between
  8 and 4, LIP_STRIP_BELOW), the edge is lifted to leave a strip of at least LIP_STRIP = 7 mm of marked fur above the
  line. A marking 8 mm or more below on average keeps its own course exactly. Why: the nose sits higher now, so the
  lip line under it is higher at the front (realistic fox: 12 mm; mouth corner unchanged), and on fox and husky the
  marking's old edge ran within +-4..8 mm of the new line, crossing it twice: slivers of white (629 and 537 mm2) and
  a 16 % stretch warning on the realistic fox.

## Commits (after 2dead80)
6406199 WIP nose pad + smooth lip | 28ca5af shield plan, seat, softer toony noses | 17f027c shelf, corner radius
corrected for slope, eye bed clear of nose | e6cfab3 lips and patterns (gentler roll, foam cut to the carved snout,
whisker pads end at the face, denser rows) | 2aecdcb nose outline with a cap | beeafe5 tilt eases past the corner |
8839e37 lower-face markings keep a strip of upper lip (+ 8 tests in mouthLip.test.ts) | acd47e0 tests/nosePad.test.ts,
README, guide text | 8027a24 marking threshold 9/5 -> 8/4 (ferret's edge exactly untouched) |
92b592d moving-jaw mesh: fine front, flat map, pole normals, tests/splitHead.test.ts | 103e36d pole vertex per triangle (texture).
Review round: 10358a6 jaw-mesh keep-test on the flat map + all-base test | 7c1a2c3 clipSteady (marking clipping retried on a grid) + test |
dafc50a test timeout | 0683945 Lip puff grows all the way (LIP_PUFF_FIT), label Round <-> triangle, tests, README word.

## Done and verified
- Leg 1: capped shield kept (plan triangularity 0.41 at shape 0.6, 0.46 at 0.725, 0.52 at 0.85, 0.56 at 1, 0.27 at
  0.3, 0 at 0); nosePosition = 1 is a nose on top with a tapered tip (r1_pos1_new.png), lead there cat 1.9, rabbit 0.8.
- Leg 2 (at beeafe5), full eval `r2full/` (log r2full.log, numbers r2full/metrics.txt), all 24 bases at defaults:
  tilt 32.8-37.2; triangularity base 0.41, raccoon 0.41, ferret 0.42/0.43, fox 0.43/0.45, husky 0.44/0.48, wolf
  0.46/0.53, cat 0.48/0.55, rabbit 0.49/0.57 (toony/realistic), bear 0.27/0.28, otter 0.31, deer 0.20, dragon 0.20;
  topFr 0.40-0.51; lead 2.3-7.7 (lowest: realistic rabbit 2.3, dragon 2.8/2.9, cat 2.9/3.2, toony rabbit 3.0);
  offP99 6.8-13.7 (median 11.9; baseline 10.5-39.8); offMax 12.5-33.5 (toony cat 33.5, toony ferret 30.9, toony
  rabbit 25.5, all others <= 23.4; baseline 17-177); frontNose true on all 24.
  Build ms median 114.5 vs baseline 107 (+7 %), mesh 22.5 vs 26.5. Closed.
- Leg 2, all 24 bases looked at in clay (r2full/clay/sheet_1..4.png): on every base the nose is a rounded triangle
  (rounder on bear / otter / deer, a small oval tip on the dragon) seated on the top front corner, caps the corner in
  the side view, shows as a band from above, paint = bulge; the lips are two smooth lobes over one line.
  No base needed tuning. Not looked at by eye: r2full/curv and r2full/puff1 sheets.
- Leg 2, the real app at beeafe5 (port 5202; script r2_app.sh): app2/col_grid.png (Fur colours zoomed; Front, 3/4,
  Side, Top; Toony Ferret, Wolf, Cat, Rabbit, Dragon, Realistic Wolf), app2/fluf_grid.png (Fluffy fur; Toony
  Ferret, Wolf, Cat, Realistic Wolf), app2/jaw_grid.png (Toony Wolf and Cat, moving jaw open 18 deg). No console
  errors. Nose and lips read right in all of them. These still stand: no shape change since, and leg 3 measured that
  the marking edges of ferret, rabbit, dragon, wolf, cat, deer, base are unchanged (0.00 mm; r3/lipmark_*.txt).
- Leg 2, standard sweep (r2full/sweep/sweep.txt): 440 builds, 1 FAIL, 51 WARN (baseline 13 FAIL, 292 WARN).
- Leg 2, patterns (r2full/patdiff.txt): auto-split pieces fewer on 13 bases, never more (toony cat 6 -> 0, otter
  5 -> 2, rabbit 4 -> 1, ferret 2 -> 0, husky 2 -> 1, raccoon 2 -> 1; realistic cat, fox, husky, otter 2 -> 0, deer,
  raccoon 1 -> 0, dragon 2 -> 1).
- Leg 3, the fox warning fixed (commit 8839e37 + 8027a24). Fox and husky patterns with and without jaw
  (r3/pat_fix.json against the baseline): 0 new warnings; realistic fox pieces 24 -> 22, auto-split 2 -> 0, the white
  upper lip is one piece again ("Muzzle side - White cheeks" about 2750 mm2 at 0.067; baseline 2270 at 0.101);
  toony fox 24 -> 23; realistic husky 26 -> 24 (auto-split 2 -> 0); toony husky 26 -> 25 (2 -> 1). Strip of white above
  the lip now >= 6.0 mm on all four (r3/lipmark_fix.txt). Looked at in the app (r3/app_fox_grid.png: fox and husky,
  both styles, 3/4 and Side, Fur colours): an even white band along the upper lip, no slivers, no console errors.
- Leg 3, tests (commit acd47e0): `client/tests/nosePad.test.ts` (78 tests: plan triangularity 0 / >= 0.40 / >= 0.55 at
  shape 0 / 0.6 / 1 and rising, widest above the middle, largest turn of the outline < 20 deg; on all 24 bases tilt
  30-50, more than a third shows from above, lead > 2 mm, gauge < 1 inside the rim and > 1 outside, bulge > 3 mm inside
  and < 0.15 mm beside it, rim >= 5 mm from the front pole, one ring; Front <-> top: |tilt| < 8 at 0, +15 at 0.5, +10
  more at 1; 40 slider extremes on 4 bases; lip folds p99 < 16 and max < 25 (36 on toony cat / ferret / rabbit) on
  all 24 and with lipPuff 1; foam = snout without nose and lip pads) and 8 tests in `client/tests/mouthLip.test.ts`
  (fox / husky strip > 5.5 mm; wolf, cat, deer markings stay below the mouth). No existing test was changed in any leg.
  The measured values behind the thresholds: r3/nose_dump.txt.
- Leg 3, README: a "Nose" bullet (Muzzle > Nose: the pad, Triangle <-> round, Front <-> top, foam, markings), the model
  paragraph (the nose is no longer "an ellipsoid"; the pads are a function of the height above the line). Guide
  (`client/src/guide/assembly.ts`): "Clean up the base" says the foam is the plain snout and the lip pads are glued on
  under the fur; "Nose and finishing" says the nose goes over the top front edge.
- Leg 3, `check.sh` at acd47e0's code (r3/check2.log): tsc clean, lint 15 warnings 0 errors, build OK, 26 files /
  514 tests passed. After it only README text and the one-number threshold change 8027a24 (tsc + mouthLip + nosePad
  tests re-run: 114 passed).

- Leg 4, "Back of head" fur piece (old item 1): it is noise, closed. Same code, nosePosition 0.5 -> 0.52 (cannot change the back of the
  head): toony base 0.117 -> 0.095 (baseline 0.089), toony otter 0.111 -> 0.095 (baseline 0.095), realistic otter 0.137 -> 0.110, and the
  piece's area moves too (32140 -> 31866 mm2) while the foam piece under it stays (28864, 0.090). The largest stretch of this big piece
  moves +-0.02..0.03 whenever its outline is re-sampled (r4/pat_noise_a.json, r4/pat_noise_b.json).
- Leg 4, moving jaw (old item 2): it was ours, fixed (92b592d + 103e36d). Cause: the jaw-mode meshes had 5 mm triangles, long slivers
  fanning out from the front pole, and one shared pole vertex; the baseline's round button nose hid that, the pad with its rim does not.
  Measured on the head-without-jaw mesh (probe_jawmesh_r4, angle between a triangle and the normals it is shaded with, on the nose):
  toony cat median 18.0 -> 7.5, p90 39.9 -> 15.5; wolf 10.2 -> 3.9, 25.5 -> 9.7; realistic rabbit 27.0 -> 12.9, 45.3 -> 20.9; realistic
  otter 16.4 -> 8.8, 39.5 -> 25.3; nose triangles 62-394 -> 246-2418, their longest edge p95 10-16 mm -> 3.0-3.9 (realistic cat 4.3, otter
  5.4); triangles facing away from their normals 2-6 on five of seven bases measured -> 0 on all 24; lip zone median 6-14 -> 2.6-6.5.
  All 24 bases: r4/jawmesh_all2.txt (before, 7 bases: r4/jawmesh_old.txt). Build of the two meshes: 85-160 ms -> 130-260 ms (machine
  shared, noisy; it runs after the regions settle, not on every drag frame).
  Looked at in the app at 103e36d (script r4_jaw.sh, shots in app5/): Fur colours, jaw open 18 deg, toony cat and wolf (Front, 3/4,
  Side), realistic otter and rabbit (Front, 3/4); Fluffy fur toony cat. r4/cat_jaw_before_after.png (before | after: streaks and
  scalloped lip edge gone), r4/jaw_after_sheet.png (six crops, all clean, no line where the fine front meets the rest),
  r4/cat_nose_fan_cmp.png (fluffy: dark triangle at the pole before 103e36d | gone after | colours view). No console errors.
- Leg 4, Fluffy fur for the two bases leg 2 had not looked at in that view: toony rabbit and toony dragon, Front and 3/4
  (app5/fluf_grid.png, at 103e36d): nose and lips read right, no console errors. With leg 2's set that makes Fluffy fur looked at on
  toony ferret, wolf, cat, rabbit, dragon and realistic wolf.
- Leg 4, tests: `client/tests/splitHead.test.ts` (16 tests on toony cat, toony wolf, realistic otter, realistic rabbit: nose made of
  > 200 triangles with edges p95 < 6 mm, normals within 15 deg median / 27 deg p90 of the triangles, none facing away; one normal at the
  pole; pole triangles span < 0.35 of the texture; fine front and rest meet within 0.001 mm). No existing test changed.
- Leg 4, FINAL at 103e36d: eval.sh (`final/`): sweep 440 builds, 1 FAIL (realistic bear muzzleWidth=60, explained below), 51 WARN
  (baseline 13 FAIL, 292 WARN); patterns: auto-split pieces over all bases 78 -> 24, never more on any base; "2 new warnings" = realistic
  dragon Brow (fur) 19 % with and without jaw, the same piece that warned at 16 % in the baseline (explained below); metrics identical
  to leg 2 (tilt 32.8-37.2, tri 0.20-0.57 median 0.415, topFr 0.40-0.51, lead 2.3-7.7, offP99 6.8-13.7, offMax 12.5-33.5).
  Build time median over the 24 bases: 114.5 (leg 2), 117.5 and 124.5 ms (two runs in leg 4, same model code, machine shared) against
  107 baseline: +7..+16 %. check.sh: tsc clean, lint 15 warnings 0 errors, build OK, 27 files / 530 tests passed.
  Stale probe files moved out of `client/tests` to `probe_stash/` (they were never tracked).

## Left
See "Review findings" > NEXT at the top (that list is the current one). Older leftovers from the build, lower priority:
1. Look at `final/curv/sheet_1.png` and `final/puff1/sheet_1.png` (curvature of the true surface and lip puff at maximum, 8 key
   bases). Nobody has looked at them by eye; the numbers and the tests cover them (lip folds with lipPuff 1: p99 < 16, max < 25 / 36).
2. Realistic otter and realistic cat with a moving jaw: nose triangles 3.4 / 2.8 mm instead of 2.2 (see known problem cases).

## Pattern differences that stay, with their reason (for the report)
- Lower jaw more stretched (toony otter foam 0.018 -> 0.097, realistic rabbit foam 0.013 -> 0.096, realistic otter
  0.023 -> 0.078, realistic cat 0.013 -> 0.065, realistic raccoon Pale muzzle 0.026 -> 0.060; all under 0.10, no
  warning, no split): the nose now sits on the top front edge, so the mouth line under it is higher at the front
  (measured on the realistic fox: y -60..-65 -> -47.5..-52, the mouth corner where it was), and the lower-jaw piece is
  bigger and takes in the chin's rounded front (realistic rabbit fur 2267 -> 2722 mm2, foam 1991 -> 2330).
- Muzzle side: toony raccoon 0.025 -> 0.077, realistic raccoon 0.046 -> 0.100: one piece now where the baseline
  auto-split it in two (the price of not splitting, no warning). Realistic cat Head top strip - White muzzle
  0.076 -> 0.111 and Brow - White muzzle 0.022 -> 0.056 (small marking pieces beside the higher nose). Toony ferret
  foam Cheek 0.086 -> 0.116 (whisker pads end at the face).
- Realistic dragon Brow 16 % -> 19 % (a warning in the baseline too): eye socket 220 mm from the nose, the number
  moves 0.169-0.185 with any re-mesh.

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
  Decision: leave it, explained (the new test pins the real requirement instead: one ring round the pole, gauge < 1
  inside and > 1 outside, at 40 slider extremes).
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
- Crease where a short snout meets the cheek (toony cat 33.5, toony ferret 30.9, toony rabbit 25.5 at defaults):
  partly older than this work, already improved (cat 53 -> 35). Time-boxed by the coordinator: leave. The lip test
  gives those three bases a limit of 36 deg and says why.
- At shape 0.85+ (realistic wolf) the sides look slightly concave from the front (straight in plan, top corners sit
  lower on the snout's shoulders). Reads as a crisp triangle; left.
- A lower-face marking whose edge is on average 4-8 mm below the mouth is in the eased zone of `edgeClearOfLip`
  and can still leave a narrow strip (as any marking edge near a seam could before). No preset is in that zone.

- Moving jaw, realistic otter (and less so realistic cat, bear): the nose's triangles are 3.4 mm (2.8, 2.7) instead of 2.2, because
  `meshPolygon` spaces its rows by the region's typical length per unit v, and beside the pole of a wide flat snout a unit of v is
  longer. Still twice as fine as before and it looks clean (r4/jaw_after_sheet.png, bottom left). A fix would be rows spaced by the
  local length per unit v in `meshPolygon` (only when `plane` is given, to leave patterns alone).
- Fluffy fur at the front pole: a faint diamond (moving jaw) or a few specks (regular mesh, older than this work) where the top row
  of the fur mask is read; r4/cat_nose_fan_cmp.png.

## Lessons and tools
- The lip line is higher at the front than in the baseline by as much as the nose's bottom tip rose (12 mm on the
  realistic fox). Anything defined against the old mouth height (markings, the lower jaw's size) shifts with it.
- Triangularity measured on the mesh = the plan's own triangularity within 0.01: tune the plan offline with
  `python3 r1_explore.py` (a port of `rawGauge`; prints tri by CAP / BOW / share exponent / norm).
- The standard sweep covers 8 bases. All 24 for some keys: from `client/`,
  `SWEEP=1 OUT=<dir> WHO=all KEYS=nosePosition,noseShape npx vitest run tests/_clay.test.ts` (45 s for two keys).
- Probes (copy into `client/tests/` under a `_` name, never commit them):
  `probe_lipmark_r3.test.ts` -> `_lipmark.test.ts`: `OUT=<file> WHO=realistic:fox [FORMULA=1]` prints, along the lip
  line, the width of lower-face marking left above it (FORMULA=1: the marking's own course, without the lift).
  `probe_fold_r3.test.ts` -> `_fold.test.ts`: `OUT=<file> WHO=toony:cat PARAMS='{"nosePosition":0}' MIN=50 TOP=8` lists
  the folded quads near the lip line with their position, distance to the line and nose gauge.
  `probe_pad_r2.test.ts` -> `_pad.test.ts`: `OUT=<file>` prints the pad's W, H, T, the asked size and the snout tip's size per base.
  `probe_lead_r2.test.ts` -> `_r2.test.ts`: `OUT=<file> WHO=toony:cat POS=0.5,1 PARAMS='{...}'` prints the lead, where
  the frontmost non-nose point is, and the pad's frame (at a low lead that point is on the nose's rim beside its tip).
- Which piece is behind a "(worse)" line: load `<eval dir>/patstat.json` and `base/patstat.json` in python, each is
  `{base: {pieces, warnings, worstStretch, list: [{name, group, area, mean, max}]}}`; sort `list` by `max`.
- Patterns for a few bases only: from `client/`, `OUT=<file.json> WHO=realistic:fox,toony:fox JAW=both npx vitest run
  tests/_patstat.test.ts` (3 s per base), then `python3 tools/patdiff.py base/patstat.json <file.json>`.
- App shots with ZOOM=5 cut the tip of a long snout (fox, husky, wolf) off in the Side view; the 3/4 view shows it.
- `python3 r1_tile.py <render dir> <out.png> base_a,base_b front,q34,side 300` tiles single renders into one small image.
- App screenshots in one go: `r2_app.sh` (serves on 5202, takes the three sets, stops the server, makes the grids; about 4 min).
- The eye bed once pulled the nose's top corners in by 14 mm: anything that displaces the surface near the nose must
  end short of its rim.
- vitest swallows console.log: write probe output to a file.
- Moving-jaw mesh probes (copy into `client/tests/` under a `_` name): `probe_jawmesh_r4.test.ts` -> `_jawmesh.test.ts`:
  `COMPACT=1 OUT=<file> WHO=toony:cat,...` one line per base (vertices, ms, triangles facing away, nose and lip statistics, seam gap).
  `probe_jawtime_r4` / `probe_jawplane_r4` time the parts and try other flat maps; they need `frontPlane` exported and a recorder in
  the catch of `constrainedTriangles` (neither is in the code now).
- `constrainedTriangles` falls back to a much slower triangulator when Constrainautor throws, silently (430-700 ms instead of
  40-80). It threw "Infinite loop: no further intersect after non-convex" when the centre-line points of the flat map were not
  exactly in line (sin(pi) is 1.2e-16, not 0): keep edge points that should be collinear exactly collinear.
- The front pole is one point on the head but the whole top edge of the texture: a mesh that shares one pole vertex smears the
  paint and the fur mask across the triangles around it (light streaks on the nose, a dark triangle of fur).
- The surface normal at the front pole points straight ahead (it is the frontmost point of the field, nose core included), even though
  the nose as a whole is tilted 33-37 deg.
- Who uses the viewport mesh and its rows (grep at the end of leg 3; note: nothing under src/pattern):
  src/hooks/useHeadScene.ts:44:  return { key, model, head: buildHeadMesh(model) }
  src/render/headGeometry.ts:56: * (see `headMeshRows`). Column nu duplicates column 0 so the texture can wrap; normals are
  src/render/headGeometry.ts:66:  const vs = headMeshRows(model, nv)
  src/guide/renderSteps.ts:158:    const hm = buildHeadMesh(this.model, 60, 50)
  src/guide/renderSteps.ts:232:    const hm = buildHeadMesh(this.model, 160, 130)
  src/workers/head.worker.ts:10:    return { tables: model.tables, head: buildHeadMesh(model) }
- Review round: `polygon-clipping` throws ("Unable to find segment ... in SweepLine tree", "Infinite loop when passing sweep line over
  endpoints") on near-coincident edges; rounding both operands onto one grid (1e-9 was enough on the bear) cures it: `clipSteady` in regions.ts.
- Review round: THETA_MOUTH is not 96 deg; read the mouth corner as `model.lip.params[0]` or `lipShape.yCorner`, never from a guessed angle.
- Review round: a test with 40 head builds sits right at vitest's 5 s default on this shared machine: give such tests an explicit timeout.
- Review round: `lipDisp` pads are limited by the room between the lip line and the nose (`size` < 1 nearly everywhere at the defaults: the largest
  pad is 1.8-3.2 mm of the 3.2 asked). Lowering the lip line (the L3 plan) gives them room, and the default lobes will get fuller with it: re-check
  the lead, the folds and the patterns after that change, at the default and at lipPuff 1.

