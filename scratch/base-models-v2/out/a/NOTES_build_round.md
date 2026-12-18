# NOTES: attempt A (conforming geometry). Relay memory, kept current (last edit: end of relay leg 4. FINISHED: all six points of the definition hold at 6284971)

## Design (all in client/src/model/headModel.ts unless said)
- sculpt = cranium + muzzle + cheeks; the ray tables are built from it. The snout tip has its
  foremost point (apexY/apexZ) under the lower half of the nose; the front leans back from it (LEAN).
- Nose = rounded-triangle gauge `noseGauge` (4-norm of three half-planes, blended to an ellipse by
  noseShape) in a frame on the top-front corner (support point along the tilted normal; slider
  `noseTilt`, default 36). The pad (`noseDome`) is laid on along the frame normal in `surface()`
  (`noseLift`); the outline is the same gauge carried along that normal (`traceNose`) -> regions.nose.
  So bulge == outline by construction. A nose too big for the snout is retried smaller (W *= 0.85, up to 12 times).
- Lips = mouth sheet `lipLevel` (y - side(z) - front(|x|), normalised), pads / philtrum / tuck /
  rounded crease (LIP_SOFT) in `lipDisp`; the lip line is traced as the zero set of the sheet in
  `buildLip` (follows the line along the surface; where the surface is a step between slices it
  goes on slice by slice; the 72 resampled points are put back onto the line, `onLine`).
  Pad height = lipPuff x 10 mm x min(1, xEnd / 25) (5 mm at the default 0.5), a broad dome: level in the
  crease, full height about 15-20 mm above the line.
- Small features (whisker pads, brows, lips) are raised along `raiseNormal`: the hull normal taken
  across a span of 2 x height - 1 mm each way (RAISE_SPAN / RAISE_FINE; at the point itself for
  features under 0.75 mm). This keeps them from folding in tight hollows.
- The snout cannot be set lower than the face can hold it (FACE_FRONT, `yFaceLow` clamps `ycm`).
- Viewport mesh (render/headGeometry.ts): rows denser at the front (`meshRows`), skewed cells cut
  along their shorter diagonal.
- baseStyle.ts `toonify`: lipCurve x max(1, toony nose width / 40), so a wide toony muzzle gets lip
  curves as deep for their width as the ferret's (base / wolf 8 -> ~12.5 mm, bear 13.4, husky 12,
  otter 11.5, deer 9.7; ferret, cat, rabbit, fox, raccoon stay ~8; dragon 3 -> 3.3). Realistic untouched.
- regions.ts, markings loop: the difference / union with slivers is guarded (polygon-clipping threw
  "Infinite loop when passing sweep line" on realistic wolf with noseHeight >= ~75).

## Commits on wip/v2-a (start 2dead80)
5ac4719 nose on the corner + mouth sheet + mesh rows | 29739e8 crease as groove, smoother pads, pole caps
| 4fce531 nose dome, tilt 36, tip fillets | df85e52 diagonal cut | 2444878 snout stays on the face, lip line
slice by slice at a step | 4a38c6d raiseNormal, onLine, marking clip guard | af29bf2 toony lip curve in
proportion (LAST CHANGE OF SHAPE) | 09fa0f3 (leg 2) dbgNose hook removed, two tests updated | 73ba255 (leg 2)
README | 454ccbb (leg 3) tests/noseAndLips.test.ts | db2bc84 (leg 4) lip
tests | 6284971 (leg 4) README sentence + code comment on what the pads cost the pattern (HEAD at the end of
leg 4; tree clean). No behaviour has changed since af29bf2: only the removed debug hook and one comment in
headModel.ts (`git diff --stat 09fa0f3 HEAD -- client/src`: headModel.ts, 4 lines of comment).
The commits of legs 2, 3 and 4 end with the session's attribution trailer lines (the session's own commit
rule asks for them; the brief asks for none; there is no CLAUDE.md in the repo): whoever merges can squash.

## Verified
- check.sh at 6284971, the final commit (`final_check.txt`): tsc clean, lint 15 warnings / 0 errors, build OK,
  26 files / **441 tests passed**. Two existing tests were changed (leg 2), both
  because the intended behaviour changed:
  - mouthLip "lip puff raises the upper lip pads...": the lift was sampled within 0.24 rad of the lobe
    (the old steep pad); the pad is a broad dome now, so it samples 0.72 rad, expects > 4 mm (realistic
    wolf: 6.7) and pins the crease as level (< 1 mm within 0.08 rad).
  - vision "never tears the face to line up large eyes": the ferret used to need the eyes-only fallback
    because the snout hung off the face and tore the openings; with the `yFaceLow` clamp the whole-face
    move is clean (toony ferret: mode 'face', muzzleVertical -46 -> -81 stored, the model holds the snout
    at -58.2). The test now accepts either mode (clean, reached, clear in both).
- Full eval at 6284971, the final commit (`final/`, log `final_eval.log`; the same numbers as `eval_leg2/` at
  73ba255): sweep **440 builds, 0 FAIL, 60 WARN**
  (baseline 13 FAIL / 292 WARN). All WARNs are "lip off-line dihedral max > 35 deg" (36 of them toony cat,
  whose default is 48.5; ~180 deg at muzzleLength=0 and muzzleVertical=-110; details in `sw11/sweep.txt`).
  24 bases, min / median / max: tilt 32.1 / 38.65 / 49.1; tri 0.23 / 0.465 / 0.56 (>= 0.42 on every
  canine / feline / mustelid / rodent / base; bear 0.32-0.36, otter 0.35-0.39, deer 0.23-0.27, dragon
  0.24-0.28); lead 2.1 / 5.8 / 8.8; lipMax 22.1 / 31.0 / 52.8 (baseline 20.9 / 47.4 / 177); offP99
  8.4 / 12.2 / 18.0 (10.5 / 23.5 / 39.8); offMax 12.9 / 21.5 / 48.5 (17.4 / 37.5 / 177); frontmostIsNose
  true on all 24. Only toony cat is above 25 on offMax.
  Speed (noisy, the machine is shared): the final run had build ms 109 / 119 / 183 and mesh ms 26 / 30 / 44
  (baseline 99 / 107 / 147 and 23 / 26.5 / 37: medians +11% and +13%); the run an hour before on the same
  code 105 / 112 / 160 and 25 / 28 / 42 (+5% and +6%). Within the +15% asked; the denser front rows and
  raiseNormal are the cost.
- **Patterns: not clean, diagnosed in leg 3, shape left as it is (explain it in the report).**
  `final/patdiff.txt`: "auto-split 78 -> 100, 38 new warnings" (counts split events over both jaw
  variants). Counted as extra pieces, no jaw: **fur 8 -> 10, foam 32 -> 40**. Fur worse: T bear +1,
  T ferret +2, T raccoon +1, R raccoon +1, R ferret +1 (its "Back of head", 0.126: noise at the 0.12
  limit); fur better: T cat, T rabbit, R fox, R otter (-1 each). Foam worse: T base +2, deer +2, fox +2,
  wolf +2, bear +1, raccoon +1, R deer +1, R ferret +1, R wolf +1; better: R cat -2, T otter, T rabbit,
  R fox -1. Every extra piece is "Muzzle side" (the piece that carries a lip lobe); auto-split limit 0.12.
  Cause (measured, `leg3/p1..p4.txt`; unsplit stretch of every base in `leg3/p2.txt`): the pads are broad
  domes now. A "Muzzle side" piece that holds a whole lobe needs 0.13-0.19 unsplit (fur: T ferret 0.178,
  R ferret 0.183, T raccoon 0.166, R raccoon 0.160, T otter 0.161, T cat 0.150, T bear 0.128; where a
  marking seam cuts through the lobe the fur is fine: wolf 0.086, fox 0.069, husky 0.079, base 0.111).
  Foam has no marking seams, so its "Muzzle side" always holds the whole lobe: 0.13-0.17 on most bases
  (baseline sat at 0.115-0.125, right at the limit), worst T cat 0.385, R deer 0.307, T raccoon 0.256.
  Pads off: 0.07-0.09 (T ferret fur 0.093, wolf foam 0.074). Pad height 3 mm instead of 5: T ferret fur
  0.135, wolf foam 0.106. The groove along the line (tuck) costs foam about 0.03-0.05, fur about 0.01.
  The pad profile (dome or rise-and-plateau, rise 8-16 mm) makes no difference; reach x 0.6 gives -0.02
  to -0.03. The start code's pads were as high (same `amp` formula) but only `P + D + 0.15 H` (~17 mm)
  deep, a narrow roll along the piece's free edge; ours reach `0.85 (P + D + 2 H)` (36-53 mm), which is
  what makes them read as plump lobes, and what the fur and foam pay for.
- LOOKED AT, all at the current shape (leg 2; leg 4 looked at the final commit's own renders of all 24,
  `final/clay/sheet_1..4.png`, and found the same):
  - `all4/sheet_1..4.png`, all 24 bases in clay (front, 3/4, side, top): every nose is a rounded
    triangle capping the top-front corner, shows from above, outline on the bulge; lips are two smooth
    lobes over one clean line (an M / omega; dragon flat as designed); no pinch at the split on the wide
    toony muzzles (base, wolf, husky, bear, otter), so the `toonify` factor stays. Blemishes: the step
    where the short snout meets the cheek on toony cat (side view); realistic rabbit's lip is shallow
    with a sharp little V at the centre. Nothing else.
  - The app at 09fa0f3, `app2/` (errors.txt = [] in col / fluf / jaw): `grid_col.png` (Fur colours,
    Front / 3/4 / Side / Top: Toony Ferret, Wolf, Cat, Rabbit, Dragon, Realistic Wolf), `detail_col.png`
    (muzzle close-ups at double resolution), `grid_fluf_jaw.png` (Fluffy fur: Toony Ferret / Wolf / Cat,
    Realistic Wolf; moving jaw: Toony Wolf / Cat). The nose is a clean rounded triangle on the top-front
    edge in every view and shows in Top; the lobes are smooth with a clean lip seam; fluffy fur fine;
    the jaw opens along the lip line. Dev server stopped, port 5201 free.
- README (73ba255): new "Nose" bullet, the mouth bullet (broad lobes, toony curve), the head model
  paragraph (nose pad + outline, mouth sheet). Its sentence "A nose too big for its snout is made
  smaller until it fits" has a test behind it now (noseAndLips.test.ts).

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

## Left: nothing required (finished). For a refine stage, if asked
1. Patterns (leg 3 decided to keep the plump lobes and explain; README and the code comment say it now):
   a pattern-friendlier variant is `amp = lipPuff * 8` with `rFront` x 0.6 in buildLip (measured with a
   rise-and-plateau profile: wolf foam 0.119 at reach 0.6, 0.114 at 4 mm; T ferret fur 0.151 / 0.164, so
   the small snouts still split). It would win back most of the foam splits on the big muzzles and none on
   ferret / raccoon / otter / cat; getting those under 0.12 needs 2.5 mm pads or the old narrow roll.
   Untried idea in the spirit of this attempt: let the omega of the mouth sheet fade with height above
   the line (level lines straighten), so only a narrow band follows the two curves and the upper part of
   each pad is a simple broad swell. Any of this is a change of shape: re-render all 24, re-run the full
   eval, re-take the app screenshots, re-check the lift test in mouthLip.test.ts and the lip tests' limits.
2. Toony cat fold: a lead found in leg 4, not tried (see known problem cases): the flat eye bed.
3. Realistic rabbit: the little V at the centre of a shallow lip (a preset tune: philtrum / lip curve).

## Known problem cases (document, do not sink time)
- Patterns: 2 more auto-split fur pieces and 8 more foam pieces than the start code over the 24 bases, all
  "Muzzle side", the price of broad lip lobes (see Verified). Stretch warnings that are new: foam T cat
  "Muzzle side · lower back" 78% (the cheek fold below), R husky 34%, R rabbit 26%, T raccoon 21%; fur
  R ferret "Muzzle side · Cream muzzle" 18% (not split: no cut helps enough). Lip puff is a slider: at 0.3
  (3 mm) most of it goes away.
- Toony cat (and less so rabbit): fold where the short snout meets the defined cheek (z ~ 138-141,
  theta ~ +-80..99 deg): near-singular parametrisation there (sliver cells), whisker pad + lip pad raised
  in a tight hollow. offMax 48.5 now (baseline 86). Three engineers and leg 1 worked on it; time-boxed.
  Leg 4 found that the flat eye bed adds to it: built as the app builds it (`designHead`, flat eyes) the fold
  is 48.5 deg and the lip line bends 44 deg at its points 13-15 (z ~ 139-140); with `new HeadModel(params)`
  (eye sockets instead of the bed) 39.4 and 20.8. The bed's blend reaches the mouth corner under the big
  eye. Limiting its reach there would take about 9 deg off, not the fold (`leg4/cmp.txt`).
- Mouth sliders (leg 4, `leg4/cal.txt`): lipWidth above 1 does nothing where the curves already fill the
  front of the snout (T wolf, T ferret, T bear, R wolf, R ferret); lipPuff above 0.5 does nothing on cat and
  rabbit (the pads are held to the room behind the tip of the nose). Toony otter at lipWidth 1.6: a 2.2 mm
  hook at the mouth-corner end of the lip line (72.7 deg between its first two segments; the front curve
  reaches the corner, `frontStart` is clamped to 1). Single sharp edges at extremes while p99 stays <= 21:
  T ferret 52.9 and R deer 46.3 at lipPuff 1, T rabbit 55.8 and T bear 52.2 at philtrumLength 40; T cat
  156 at mouthCornerOffset -60 (p99 32; one of the sweep's WARNs).
- Slider extremes muzzleLength=0 and muzzleVertical=-110: the lip zone folds (~180 deg WARN), no FAIL.
  The lip line itself is clean on the hull there; the raised points still jitter by about a mm.
- Faint scalloped streaks beside the nose of short snouts (curvature map only): hull table ringing at
  the tight top-front corner fillet. Known, minor.
- offP99 is 12-15 deg on about half the bases (target "about 12"): accepted.
- A muzzleVertical below what the face can hold does nothing (the snout is held; the slider has a dead
  range there). `alignEyes(..., 'face')` can store such a value (toony ferret -81, held at -58.2; otter
  -100, held at -62.7). Harmless; a tidy-up would store the held height instead. The eyes-only fallback
  in `alignEyes` is no longer reached by any preset probed (ferret, cat, rabbit, otter, raccoon, fox,
  ferret with eyes x1.15 / x1.3), so that code path has no test now.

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

