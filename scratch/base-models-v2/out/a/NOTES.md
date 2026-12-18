# NOTES: attempt A (conforming geometry). Relay memory, kept current

(last edit: end of REFINE leg 2 of at most 3. NOT finished. HEAD 9d3324a, tree clean, type-checks; mouthLip + noseAndLips
41 / 41 green; the FULL test suite, the full eval and the 24-base sweep have NOT been run on this commit: see "Left".
The notes of the build round as they were when it ended are in NOTES_build_round.md; everything still true is carried over here.)

## Design (all in client/src/model/headModel.ts unless said)
- sculpt = cranium + muzzle + cheeks; the ray tables are built from it. The snout tip has its foremost point
  (apexY/apexZ) under the lower half of the nose; the front leans back from it (LEAN).
- Nose = rounded-triangle gauge `noseGauge` (4-norm of three half-planes, blended to an ellipse by noseShape) in a
  frame on the top-front corner (slider `noseTilt`, default 36). The pad (`noseDome`) is laid on along the frame
  normal in `surface()` (`noseLift`); the outline is the same gauge carried along that normal (`traceNose`) ->
  regions.nose. Bulge == outline by construction. A nose too big for the snout is retried smaller.
- Lips = mouth sheet `lipLevel` (y - side(z) - front(|x|), normalised); the lip line is its zero set, traced in
  `buildLip`; pads / philtrum / tuck in `lipDisp` are functions of the sheet value.
  - REFINE leg 1: **the lip hangs from `yLipHang`**, not from the nose's bottom: `yLipHang = yGuard - H (1 + 0.08
    noseShape)` (yGuard = tip centre + 0.45 hm0 taper; H = built half height), which is where the starting code's
    front-facing nose ended. So the lip, the mouth corner and the chin (`chinFor`) are at the starting code's
    heights again and the philtrum is longer by `hang` = nose bottom - yLipHang (6-15 mm at the defaults). The hang
    gives way where the philtrum and curves need the room (`hang <= 0.75 room - P - D`, room measured from the
    nose's real bottom), so at slider extremes the lip is where the build round had it. `apexZ` leans by the
    longer drop.
  - REFINE leg 1: **pads are low broad domes, the lobes are drawn by grooves on seams.** `PAD_HEIGHT` 5 mm at Lip
    puff 1 (2.5 at the default 0.5; was 10 / 5), `PAD_REACH` 0.6 of (hang + P + D + 2H) (was 0.85 without hang);
    a philtrum groove of its own (`shape.phil` = `PHIL_DEPTH` 3 x puff: 1.5 mm at default, half width max(6, 0.6
    xLobe), from the split to the nose's bottom point, `PHIL_CLEAR` 1.25); tuck 0.6 + 1.2 puff (1.2 mm default).
    `puff = lipPuff x size`, `size = min(1, xEnd / 25, 2 xLobe / 25)`. Pad height = lipPuff x min(PAD_HEIGHT x
    size, PAD_ROOM x room behind the nose tip): linear in the slider, no threshold. Lip puff 0 -> no lip shape at
    all (`lipShape = null`); from 0.1 up the crease is whole whatever room the pads have.
  - `xLobe` is held to the forward-facing front measured half-way down the curve (`faceEdge(ySplit - 0.5 D)`, was
    at the bottom), `lobe` index = the traced point nearest xLobe (was: lowest point, which was the mouth corner on
    R bear / R otter).
  - REFINE leg 2: the philtrum groove reaches its depth over at least `PHIL_EASE` = 4 mm below the nose's bottom
    point (`shape.philClear = max(PHIL_CLEAR, 1 + 4 / (bc - bLo))`, used by `noseClear` for the groove): under a
    small nose the 1.5 mm groove used to start within 2 mm, a step. Only noses with a half height under 16 mm
    are affected. DO NOT RETUNE IT without the 24-base pattern count: see "Numbers at 9d3324a".
- REFINE leg 2: beside the nose the drawn-out corner under it gives way within 1.5 nose half-widths, always
  (`topX1 = topX0 + 1.5 W`; it used to take up to 2 x the difference in corner radius, about 58 mm on R rabbit).
- `findStop` reads the top line WITHOUT the nose pad (`surface(z, 0, bed, false)`).
- Small features are raised along `raiseNormal` (hull normal across a span of 2 x height - 1 mm).
- The snout cannot be set lower than the face can hold it (FACE_FRONT, `yFaceLow` clamps `ycm`).
- Viewport mesh (render/headGeometry.ts): rows denser at the front (`meshRows`), skewed cells cut along the
  shorter diagonal.
- baseStyle.ts `toonify`: lipCurve x max(1, toony nose width / 40). Realistic untouched.
- regions.ts, markings loop: the difference / union with slivers is guarded.

## Commits
Build round: 2dead80 (start) .. 6284971. Refine: d97c7be (lip hang, pads + philtrum groove, crease kept, lobe
index, stop without pad), 6a62e8b (hang gives way, follows built nose, puff 0 = nothing, xLobe half-way).
f6a0341 (leg 2: philtrum ease 6 mm, corner ease-back 1.5 W, test limits), 9d3324a (philtrum ease 4 mm).
All commits of this relay end with the session's two attribution trailer lines (the session's commit rule asks
for them, the brief asks for none): whoever merges can squash / reword.

## Numbers at 6a62e8b (REFINE leg 1)
- Quick eval, 8 key bases (`r1/q2.log`, made one small commit earlier; nose numbers unchanged from the build
  round): lead 3.7 / 7.25 / 8.7 (T cat 4.3, was 2.2; R rabbit 3.7, was 2.6); lipMax 14.2 / 26.1 / 33.6;
  offP99 7.7 / 10.6 / 15.25 (T cat 15.25, was 18.0); offMax 12.8 / 18.4 / 33.1 (T cat 31.0, was 48.5;
  **T ferret 33.1, was under 25**; R rabbit 29.8). frontNose true on all 8.
- Lip line against the mouth corner, join height minus corner height in mm (`r1/s6.txt`; + = line comes down to
  the corner): R base 9.4, bear 6.7, cat 2.3, deer -14.9, dragon 12.2, ferret -9.4, fox 1.1, husky 8.1, otter
  4.7, rabbit 5.6, raccoon 2.4, wolf 2.6; T base -4.8, bear -1.5, cat -14.2, deer -29.3, dragon 0.4, ferret
  -20.7, fox -10.8, husky -7.1, otter 5.2, rabbit -9.0, raccoon -10.2, wolf -13.3. These are the starting
  code's lip heights again (checked: T wolf / T fox corner minus lobe 22 / 17 vs 16.5 / 15.8 at baseline with a
  shallower toony curve; R base as baseline). Clay (`r1/q1/clay/sheet_1.png`, `r1/c2/sheet_1.png`): R wolf and
  R bear run level into the corner, toony lines rise to the corner; lobes read through philtrum + crease.
- frontStart / lobe: R bear 1 / 39, R otter 1 / 41, T otter 1 / 38 (lobe was 2); **T ferret 56 / 57** (the
  front curve ends right at the lobe: the round tip turns to the side there; look at it).
- zStop at defaults: T fox 153.9 (baseline 152.6, build round 161.6), R husky 155.7 (154.0, 163.6).
- Sweep: 8 key bases at d97c7be 2 FAIL (T cat muzzleTaper 0.3, R rabbit noseHeight 90: lip line crossed
  itself, both from the hang); with the guard at 6a62e8b a mini sweep (T cat, T rabbit, T ferret, R rabbit x
  muzzleTaper, noseHeight, philtrumLength, muzzleLength, lipCurve, lipPuff: 52 builds, `r1/swC/sweep.txt`)
  0 FAIL, 25 WARN. **The full sweep (24 bases) has not been run on 6a62e8b.**
- Patterns, no jaw, auto-split events per base, baseline -> now (`r1/s7.txt`): total **39 -> 37**. More on 6:
  T base 1->2, T deer 0->1, T fox 1->2, R base 0->1 (each: foam "Muzzle side" cut in two), T raccoon 2->3,
  R ferret 0->2 (fur and foam "Muzzle side"). Fewer on 7: T cat 6->5, T otter 5->4, T rabbit 4->3, R cat 2->0,
  R fox 2->0, R husky 2->1, R otter 2->1. Equal on 11 (T ferret 2->2). No "Muzzle side" stretch warning left.
  **New stretch warnings: "Muzzle top (foam)" T rabbit 19%, R cat 17%, R rabbit 56%** (were 6.5% / 14% / 26%
  at the end of the build round and about 1% at baseline; they are there with pads and grooves off too).
  R dragon "Brow (fur) 18%" is in the baseline as well.
  What was measured on the way (`r1/s1..s3.txt`): with pads AND grooves off every base is at or under its
  baseline count, so the hang itself costs nothing; the tuck alone costs little (R raccoon +1); any pad from
  about 1.5 mm up, or deeper grooves, tips 5-8 bases over 0.12 because their foam "Muzzle side" sits at
  0.09-0.115 without any relief. 3 mm pads x reach 0.6: 8 bases with more; a narrow philtrum dip (xPhil x
  0.35) is bad for foam (R ferret 35-44%); crest nearer the line or other reach: no gain.

## Review findings (refine round). What was done about each
1. BLOCKER pattern gate: PARTLY FIXED. At 9d3324a (`r2/s3.txt`, the "ease 4" lines = this commit): 38 split events
   against 39 at baseline. More on 7 bases (T base 1->2, T deer 0->1, T ferret 2->3, T fox 1->2, T raccoon 2->3, R base 0->1, R ferret 0->2), fewer on 7
   (T cat 6->5, T otter 5->4, T rabbit 4->3, R cat 2->0, R fox 2->0, R husky 2->1, R otter 2->1). Stretch warnings: "Muzzle top (foam)" T rabbit 19%, R cat 17% (new against baseline, not
   solved: Left 7); R dragon "Brow (fur) 18%" (baseline too). R rabbit's 56% is GONE (leg 2, ease-back). No
   "Muzzle side" warning.
2. BLOCKER see-through gap, Toony cat jaw open: FIXED, LOOKED AT in the app at f6a0341 (one commit before HEAD; the
   later change only eases the top of the philtrum groove under small noses; jaw 25 deg, Fur colours,
   front; `r2/jaw_front8.png`, shots in `r2/jaw/`): the upper lip sits on the lining on T cat, T rabbit, T ferret,
   T wolf, R wolf. T otter, R cat and R rabbit show a white band between the upper lip and the lower lining: the
   STARTING CODE shows the same band on the R cat (side by side: `r2/jaw_cmp_base.png`), so it is not from this
   work (T otter / R rabbit not compared; base/app/jaw has Realistic_Otter_Front.png). The lining is built from
   `regions.lip` (mouth.ts), so its rim is the lip line by construction.
3. MAJOR frown on the Realistic set and dragons: FIXED (lip hang; numbers and clay above).
4. MAJOR lip puff dead above the default: FIXED BY CONSTRUCTION (pad height linear in the slider up to the
   room behind the nose; not stepped through yet: do one step probe on T cat / T rabbit).
5. MAJOR lip width dead 0.78-1.6 on wolf / ferret: LEFT (not looked at).
6. MAJOR Toony cat fold: PARTLY (lower pads: offMax 48.5 -> 31.0, p99 18.0 -> 15.2; the fold where the short snout
   meets the cheek stays, time-boxed).
7. MAJOR stop search lands on the nose pad: FIXED IN CODE (top line without the pad); not yet probed over
   noseHeight / noseTilt, no test yet.
8. MAJOR pads and crease switched off at low nose lead: FIXED (crease and philtrum groove do not depend on
   the room; pads scale with the room without a threshold).
9. MAJOR new lower limit of the snout / alignEyes / dead third of muzzleVertical: LEFT.
10. MAJOR frontStart / lobe degenerate on R bear, R otter: FIXED for `lobe` (nearest to xLobe); frontStart
    stays 1 there (the whole line is front curve on those wide muzzles), canine = lerp(1, 39, 0.4). T ferret
    56 / 57 is new: look.
11. MAJOR page-side rebuild 31-51% slower: LEFT.
12. MAJOR pattern cost of broad pads: same as 1.
- minor, nose slider dead ends / built nose 5-13% smaller / hard min caps: LEFT.
- minor, snout changed outside nose and lips: PARTLY (the chin uses the hang again, so it should be back at
  the baseline; amounts not re-measured; the apex stands a little further forward: longer lean drop).
- minor, folds at slider extremes / Tilt top end: LEFT (pads are lower now; re-run the full sweep).
- minor, nose barely frontmost on cat and rabbit: FIXED as a side effect (lead 4.3 / 3.7 on T cat / R rabbit).
- minor, smoothness p99 on half the bases, R cat / R rabbit flat lobes with a sharp peak: FIXED for the peak (leg 2,
  PHIL_EASE: R rabbit off-line max 29.8 -> 17.2); p99 median 10.6 on the key bases.
- minor, stop moved at the defaults and flips: PARTLY (pad excluded: T fox / R husky within 2 mm of baseline;
  the argmax of a flat bend can still flip. Idea, not done: centre of the run of bends above 0.7 x the largest).
- minor, hairpins at combined settings / mesh rows in the model / nose fit loop in the constructor: LEFT.
- minor, tests pin today's numbers: PARTLY. Leg 2: the 4 failing tests are green with limits that leave room (lift > 3;
  outline dent < 2 deg; lip line turn < 40 with step-back slack 0.3 mm; sharpest off-line edge < 28, < 40 on T cat and
  T ferret whose fold is older than the lips). The missing tests (Left 5) are still missing.
- polish (curvature-map leftovers, README, hint, catches, commit trailers): LEFT. README and the lipPuff hint
  must be brought in line with the new pads (2.5 mm at default, philtrum groove, lip hang).

## Left, in order (leg 3, the LAST leg, starts here; keep about fifteen steps for items 1-3, 6 and the report)
1. Run the full eval FIRST (on 9d3324a only the quick eval, the two lip / nose test files and the 24-base pattern
   count have been run):
   `eval.sh <checkout> out/a/final2` (6-7 min; metrics, sweep of the 8 key bases, patdiff), then `eval.sh ... sweepall`
   (8 min; the 24-base sweep has not been run since the build round; leg 1's mini sweep had 0 FAIL). Fix or explain
   each FAIL; read patdiff for new warnings (expected: only Muzzle top (foam) T rabbit 19% and R cat 17%; a T cat or
   R raccoon "Muzzle side (foam)" warning would mean the foam split flipped again: see the PHIL_EASE samples).
2. All 24 in clay (the eval makes the sheets): look at the four sheets. Leg 2 only looked at T ferret, T deer, R rabbit.
3. The app after the last change of shape: Fur colours Front / 3/4 / Side / Top zoomed, Fluffy fur; Toony Ferret,
   Wolf, Cat, Rabbit, Dragon, Realistic Wolf. The jaw-open look was done at f6a0341 (finding 2): it stands unless the
   lip line or the mouth changes again.
4. README (mouth bullet: pads 2.5 mm at the default, lobes drawn by the crease and the philtrum groove, the lip hangs
   level with the mouth corners; drop "nothing folds") and the params.ts lipPuff hint.
5. Tests still missing (reviewer's list): zStop constant over noseHeight / noseTilt; `lobe` marks the bottom of the
   curve on all 24; lip puff rising all the way to 1.0 (step probe on T cat / T rabbit); lips present at low nose
   lead; the philtrum groove. Add what fits; record the rest as left.
6. `check.sh` (4 min) on the final commit; no tests/_* committed; dev server stopped (it is: leg 2 stopped it).
7. Only if steps are left: "Muzzle top (foam)" on T rabbit / R cat. What leg 2 measured (`r2/k1.txt`, `r2/k2.txt`):
   NOT the corner radius (a floor of 5 or 7 mm on rTop changes nothing: rTop is not small on these), NOT the
   ease-back (theirs was already 1.5 W). The old `0.7 H` drop in the apexZ line: R cat 17% -> 9% but T rabbit 19% ->
   24% and T cat gets a new Muzzle top 30%: it jumps about, so it is a fold of the foam's middle surface on a short
   snout, not a smooth cost. Next step would be a per-triangle stretch map of that one foam piece to see where.
   Splits: 7 bases with one or two more than baseline (finding 1); levers as in leg 1 (PAD_HEIGHT 5, PHIL_DEPTH 3,
   tuck 0.6 + 1.2 puff, PAD_REACH 0.6); T ferret's fur Muzzle side sits at 0.126 against the 0.12 limit either way.
8. Majors not started, record as left: lip width dead zone (0.78-1.6 on wolf / ferret); muzzleVertical lower limit /
   alignEyes; rebuild time on the page (+31-51%). Minors and polish as listed under Review findings.

## Probes of the refine round (git-ignored, client/tests/_r1.test.ts)
`OUT=file WHO=all|toony:wolf,... LIST='[{},{"lipPuff":1}]' [NOPAT=1] [SUM=1] [SPLIT=1] npx vitest run tests/_r1.test.ts`
- default: per base and variant the lip numbers (join - corner, lobe - corner, amp, tuck, phil, rFront,
  frontStart / lobe / lowest, zStop) and the UNSPLIT worst stretch of Muzzle side / top / Lower jaw, fur and foam
  (about 1.3 s per build); NOPAT=1 skips the pattern.
- SUM=1 NOPAT=1: one line per base with the real auto-split count, worst fur / foam, stretch warnings and
  the split pieces (40 s for all 24). Baseline counts (no jaw): T base 1, bear 2, cat 6, deer 0, dragon 1,
  ferret 2, fox 1, husky 2, otter 5, rabbit 4, raccoon 2, wolf 1; R base 0, bear 0, cat 2, deer 1, dragon 2,
  ferret 0, fox 2, husky 2, otter 2, rabbit 0, raccoon 1, wolf 0.
- Mini sweep of chosen sliders: `SWEEP=1 OUT=dir WHO=toony:cat,... KEYS=muzzleTaper,noseHeight npx vitest run tests/_clay.test.ts`.
- To try constants without rebuilding the probe, read a temporary global in buildLip
  (`(globalThis as any).__LIPX`, set from a `__x` entry of LIST: the probe passes it on) and REMOVE it before
  committing (grep TEMP-KNOB).

## Known problem cases
- Patterns: see Numbers and Left 1, 2.
- T ferret: the front curve ends at the lobe (frontStart 56 / lobe 57: the round tip turns to the side there), the
  line turns 34 deg between two points at the bottom of the curve (see Numbers, leg 2), pads 1.4 mm (size factor: xEnd
  17 of 25); its 33 deg lip-zone edge is the stop valley, older than this work; fur Muzzle side split (0.126 unsplit).
- White band in the open mouth (jaw 25 deg) on T otter, R cat, R rabbit: in the starting code too (R cat compared).
- Philtrum length: the lip stops going lower once hang + P + D reach 0.75 of the room below the nose (T wolf:
  from about 10 mm on, the hang gives way instead; then P is capped at 0.4 room). Saturation, not a jump.
- Toony cat (and less so rabbit): fold where the short snout meets the defined cheek (z ~ 138-141, theta ~
  +-80..99 deg). offMax 31 now. The flat eye bed adds about 9 deg (`leg4/cmp.txt`). Time-boxed since the build round.
- lipWidth above about 0.8 does nothing where the curves already fill the front (T wolf, T ferret, R wolf).
- Slider extremes muzzleLength=0 and muzzleVertical=-110: the lip zone folds (WARN), no FAIL.
- A muzzleVertical below what the face can hold does nothing; `alignEyes(..., 'face')` can store such a value.
- Faint scalloped streaks beside the nose of short snouts (curvature map only).

## Tests (tests/noseAndLips.test.ts, 13 tests; the 24 default heads and every lip test build with `designHead`,
## as the app does; the nose slider extremes still use `new HeadModel(params)`: the nose does not depend on the eyes)
- Nose (leg 3; measures as seen along `noseFrame.normal`; values now): triangularity >= 0.40 on base / wolf /
  fox / husky / cat / ferret / raccoon / rabbit in both styles (0.42-0.57), > 0.2 on bear / otter / deer /
  dragon (0.23-0.39); noseShape 0 -> 0.00, 1 -> 0.576; sharpest turn between outline points < 35 deg (10-30),
  no dent; frame normal 30-50 deg up (36.0 everywhere), tilt 0 / 60 exact; top edge faces more up, bottom
  point more forward than the nose; depth from above > height / 3 (0.47-0.6); front pole >= 3.5 mm inside
  top and bottom at default (3.9-31), >= 1.5 mm at the extremes of noseShape / Width / Height / Protrusion /
  Tilt on T wolf, rabbit, cat, R dragon, ferret (least: 1.9 R dragon tilt 60); no crossing in the (theta, v)
  chart; too-big nose shrinks (R ferret width 120 -> half width 20.7); pad level on the outline (< 0.05 mm)
  and outside, raised inside and at the pole; regions build at R wolf noseHeight 90; toonify lip curve.
  (theta along `noseOutline` is NOT monotone on some heads: harmless, do not pin it.)
- Lips (leg 4). `expectCleanLipLine(m, label, turn, slack)`: finite, turn between two of the 72 points under
  `turn`, forward along the side, inward across the front, no crossing (the sweep's definition), ends on the
  centre (theta = PI) at or below the nose's bottom point. `lipZone(model, design)`: the smoothness measure on
  `buildHeadMesh`: angles between triangles that SHARE AN EDGE (the tool compares some that do not; the
  results agree within about 1 deg on p99 and are the same on max), cells with all corners within 24 mm of
  the line and off `regions.nose`, cells within 3.5 mm of the line left out; also the nose lead.
  - default, 24 bases: turn < 25 (10-21; toony cat < 50, it is 44.2); p99 < 16 (7.4-14.5; toony cat < 20:
    17.7); sharpest < 28 (12.5-24.6; toony cat < 55: 48.5); nose lead > 1.5 mm (2.1-8.8).
  - lipPuff 1, 24 bases: p99 < 24 (7.4-20.2), sharpest < 65 (20-53), lead > 1.5 (2.1-4.7).
  - extremes of lipPuff 0, philtrumLength 0 / 40, lipCurve 0 / 30, lipWidth 0.5 / 1.6, mouthCornerOffset
    -60 / 40 on T wolf, T rabbit, T ferret, R ferret, R dragon: clean line (turn < 45: up to 36.4 at
    lipCurve 30; step back < 0.5 mm), p99 < 24 (up to 21.0), sharpest < 65 (up to 55.8), lead > 1.5.
  - The three slow tests have a 60 s timeout (they took 3-4.5 s against vitest's default 5 s).
  All measured values, including bases outside the tests: `leg4/cal.txt`.
(REFINE leg 1: 4 of these fail now, see Left 3; the thresholds below are the build round's.)

## Tried and dropped
- Whisker pads inside the sculpted volume with a flat cap behind the apex: curtains (180 deg).
- (leg 1) Raising features along the sculpt field's gradient (two half steps) where the point normal and
  the span normal disagree: smoother at muzzleLength=0 but toony cat default went 43 -> 81 (the switch
  is noisy on sliver cells) and it cost mesh time. A gradient path for every raised vertex (12 field
  evaluations each) would be clean but too slow.
- noseTilt 42 as default: the nose read as a cape in the front view (sides concave); 36 is right.
- lipPuff above 0.5 as default: offMax +5 deg, nose lead -1 mm, stretchier fur.

- (leg 3) Foam flattened from a middle surface offset along a normal taken across the foam's own thickness
  (span +-thickness / 2), or along the sculpted volume's normal, instead of the surface normal at the point
  (buildPattern.ts `foamMidSurface`): both fix the worst foam cases (T cat 0.385 -> 0.33 / 0.19, R deer
  0.307 -> 0.118 / 0.128) but make others worse (R base 0.159 -> 0.241; "Muzzle top" T wolf 0.067 -> 0.124)
  and leave "Muzzle side" foam above 0.12 on most bases. Mixed, so dropped.
- (leg 3) Other pad profiles (rise over 8 / 12 / 16 mm then level, falling as (1 - r^2)^2), no philtrum dip,
  full-height or no pads along the side: no gain in stretch (see Verified, patterns).
- (refine leg 1) Pads 3 mm with reach 0.6, pads 2.5 mm with a narrow philtrum dip (xPhil x 0.35) and half the tuck, pads 1.5 mm with
  deeper grooves (tuck x 1.5, philtrum groove 2 mm): each leaves 5-8 bases with more splits than baseline (`r1/s2.txt`, `r1/s3.txt`).
- (refine leg 1) Pad height by the lobe's narrower half (min(xLobe, xEnd - xLobe)): collapses to nothing where the front curve ends
  at the lobe (T ferret).

## Lessons
- Never `git checkout <file>` to undo an experiment (uncommitted edits were lost once). Commit before
  experiments; undo with a targeted edit.
- Run the FULL eval (it includes the pattern comparison) after every change of shape, not only the
  sweep and the metrics: the pattern regression above went unseen for seven commits.
- vitest swallows console.log: probes write to a file. Leg 1's probes: client/tests/_leg1.test.ts (lip
  line dump: `OUT=file WHO=toony:cat PARAMS='{"muzzleLength":0}'`) and _leg1b.test.ts (regions build +
  error stack: `OUT=file WHO=realistic:wolf LIST='[{"noseHeight":90}]' --testTimeout=120000`). Git ignores
  tests/_*. Presets in tests: `loadStyledPresets('toony' | 'realistic')` from tests/presetLoader.
- The quick eval takes about 5 s, the full sweep 2.5 min, all 24 clay renders under 1 min, the full eval
  6-7 min, check.sh 4 min, the app screenshots below 4 min.
- App screenshots (T = tools dir): `bash $T/wt.sh serve <checkout> 5201`, then
  `PORT=5201 DSF=2 VIEW="Fur colours" ZOOM=5 CAMS="Front,¾,Side,Top" node $T/shots.cjs <out>/col "Ferret,Wolf,Cat,Rabbit,Dragon" "Toony"`
  (again with "Wolf" "Realistic"; `VIEW="Fluffy fur" ZOOM=3` without DSF; a last argument `jaw`), then
  `bash $T/wt.sh stop <checkout> 5201`. Tiling double-resolution shots needs the doubled crop box:
  `python3 $T/grid.py <out>/col grid.png "Toony_Ferret,Toony_Wolf" "Front,¾,Side,Top" 960,260,2480,1760 0.1667`.
- polygon-clipping can throw on near-coincident slivers after any tiny change of the lip line: a new
  "threw" in the sweep is probably that, not the geometry.
- Tests and probes must build heads with `designHead(design)`, not `new HeadModel(params)`: the app passes
  `flatEyes`, and the flat eye bed changes the surface near a short snout (toony cat).
- Leg 4's probes (git-ignored): client/tests/_leg4.test.ts (`OUT=file npx vitest run tests/_leg4.test.ts`:
  lip smoothness, nose lead and lip line measures for the 24 defaults, lipPuff 1 and the mouth extremes;
  `CMP=1 WHO=toony:cat,...` compares with and without the flat eye bed) and _leg4b.test.ts (lip line dump:
  `OUT=file WHO=toony:otter PARAMS='{"lipWidth":1.6}'`).
- The linter is oxlint (`npm run lint`; one file: `npx oxlint tests/x.test.ts`), not eslint.
- patdiff's split total counts split events over both jaw variants; count extra pieces per group from the
  piece names (" · upper / lower / front / back ...") to see fur and foam apart.
- Leg 3's probes (git-ignored): client/tests/_leg3.test.ts (unsplit stretch of the muzzle pieces:
  `OUT=file WHO=toony:wolf,realistic:ferret LIST='[{},{"lipPuff":0.3}]' npx vitest run tests/_leg3.test.ts`,
  about 1.3 s per build; `SPLIT=1` keeps the auto-split on) and _leg3b.test.ts (the outline / lip line
  measures behind the new tests, all bases and nose extremes -> `leg3/cal.txt`).
- (refine leg 1) Keep probe output short: one line per base, cut to the columns you need. Two of this leg's probe runs
  printed far too much.
- (refine leg 1) A python edit script that asserts every replacement and writes the file only at the end applies nothing when one
  assertion fails: check its output before running the measurements that follow.

## Numbers at 9d3324a (REFINE leg 2)
- Quick eval, 8 key bases (`r2/q2.log`; nose numbers as before): tilt 33.3 / 38.8 / 43.9, tri 0.24 / 0.475 / 0.56, lead
  3.7 / 7.25 / 8.7, lipMax 14.2 / 24.3 / 33.6, offP99 7.7 / 10.6 / 15.25, offMax 12.8 / 17.6 / 33.15 (T ferret 33.15,
  baseline 34.1; T cat 31.0; R rabbit 17.2, was 29.8). frontNose true on all 8. ms 118 / 128 / 177 (baseline 103 / 110 / 147).
- PHIL_EASE was sampled over all 24 patterns, because the foam pieces of the short snouts flip with it (`r2/k3.txt`,
  `r2/s1.txt` = 6, `r2/s2.txt` = 8, `r2/s3.txt` = 4 / 7 / 10). Split events / extra warnings besides T rabbit and R cat
  "Muzzle top (foam)": 0 and 3 mm: T cat as in leg 1 (no warning) but R rabbit keeps its 30 deg step under the nose;
  **4 mm: 38, none (chosen)**; 5 and 6 mm: 38, T cat "Muzzle side (foam)" 22% + 19%; 7 mm: 36, T cat + R raccoon
  "Muzzle side (foam)" 17%; 8 mm: 34, R raccoon; 10 mm: 35, R raccoon. R rabbit's step is gone from 4 mm up (17.2).
- All 24 defaults before this leg's two changes (`r2/cal4.txt`): off-line max over 25 only on T ferret 33.1, T cat 31.0,
  R rabbit 29.8 (now 16.9); p99 6.6-14.8; nose lead 2.9 (T rabbit) to 9.2; lip line turn 10-26, T deer 28.5, R ferret
  29.8, T ferret 33.9 (all at the bottom of the curve).
- Patterns, no jaw, all 24: see Review finding 1. The ease-back change alone: R rabbit Muzzle top (foam)
  56% -> 12.6% (no warning), T ferret one more fur split (2 -> 3), R ferret fur 0.115 -> 0.097, T cat / T rabbit / R cat /
  T otter unchanged (`r2/k2.txt`).
- Diagnoses (probe client/tests/_r2.test.ts, git-ignored: `MODE2=edges|dent|prof OUT=file WHO=toony:ferret,...
  [PARAMS='{...}'] [TOP=6] [TH=79 Z0=153.6] npx vitest run tests/_r2.test.ts`): T ferret's 33 deg edge is at (+-37,
  -39, 153.6), 15 mm above the lip line, in the valley between the whisker pad and the face at the stop: there with Lip
  puff 0 and in the starting code (34.1); the build round only missed it because its stop sat 8 mm further forward.
  The lip line's sharpest turn is at the bottom of the curve where a round tip turns under: the sheet is level there
  and the line follows the snout's contour (from below: from running across to running forward). R ferret noseWidth
  20 "dent" 1.13 deg: 0.013 mm on 0.66 mm outline steps right beside the front pole, not a dent.
- Looked at: clay T ferret / T deer (front, low 3/4, under, side: `r2/c0/sheet_1.png`), R rabbit before / after the
  ease-back and T ferret after (`r2/cap_cmp.png`: no visible difference on R rabbit, no pedestal under the nose); the
  app with the jaw open (finding 2).

- (refine leg 2) A test that loops over the 24 bases stops at the first base that fails: before changing a limit, dump the
  value for all 24 (`_leg4.test.ts` -> cal file) or the next base in the loop fails right after.
- (refine leg 2) In the `_r1` SUM lines `sp=N` is the number of split events itself (one warning that starts with the
  count), not a list to count.
- (refine leg 2) Pattern stretch on the short snouts jumps with small changes of shape (a seam or a fold flips): judge a
  lever by all 24 SUM lines, not by one base.
