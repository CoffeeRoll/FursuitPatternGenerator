# NOTES: attempt A (conforming geometry). Relay memory, kept current (last edit: end of relay leg 1)

## Design (all in client/src/model/headModel.ts unless said)
- sculpt = cranium + muzzle + cheeks; the ray tables are built from it. The snout tip has its
  foremost point (apexY/apexZ) under the lower half of the nose; the front leans back from it (LEAN).
- Nose = rounded-triangle gauge `noseGauge` (4-norm of three half-planes, blended to an ellipse by
  noseShape) in a frame on the top-front corner (support point along the tilted normal; slider
  `noseTilt`, default 36). The pad (`noseDome`) is laid on along the frame normal in `surface()`
  (`noseLift`); the outline is the same gauge carried along that normal (`traceNose`) -> regions.nose.
  So bulge == outline by construction.
- Lips = mouth sheet `lipLevel` (y - side(z) - front(|x|), normalised), pads / philtrum / tuck /
  rounded crease (LIP_SOFT) in `lipDisp`; the lip line is traced as the zero set of the sheet in
  `buildLip` (follows the line along the surface; where the surface is a step between slices it
  goes on slice by slice; the 72 resampled points are put back onto the line, `onLine`).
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
proportion (HEAD at the end of leg 1; tree clean; `git log` is the truth if there are more).

## Verified at af29bf2 (tsc clean; the full test suite, lint and build have NOT been run on this branch yet)
- Full slider sweep (`sw11/sweep.txt`): 440 builds, **0 FAIL**, 60 WARN (baseline 13 FAIL / 292 WARN;
  df85e52 had 4 FAIL / 74 WARN). All WARNs are "lip off-line dihedral max > 35 deg": 36 of them toony
  cat (its default is already 48.5, see known cases); ~180 deg at muzzleLength=0 (ferret, wolf, dragon,
  cat; base 126), muzzleVertical=-110 (ferret, base), realistic rabbit muzzleTaper=1.15 / noseWidth=120
  / noseTilt=60 (97); 35..59 at lipPuff=1, philtrumLength=40, lipCurve=30, whiskerPads=1, muzzleTaper=0.3,
  noseHeight 15 / 90 on ferret / wolf / bear / rabbit. The baseline code folds at the same extremes.
- All 24 bases at default (`all4/metrics.txt`, sheets `all4/sheet_1..4.png`), min / median / max:
  tilt 32.2 / 38.6 / 49.1; tri 0.23 / 0.465 / 0.56 (>= 0.43 on every canine / feline / mustelid /
  rodent / base; bear 0.32-0.36, otter 0.35-0.39, deer 0.23-0.27, dragon 0.24-0.28); lead 2.1 / 5.8 / 8.8;
  lipMax 22.1 / 31.0 / 52.8 (baseline 20.9 / 47.4 / 177); offP99 8.4 / 12.2 / 18.0 (10.5 / 23.5 / 39.8);
  offMax 12.9 / 21.5 / 48.5 (17.4 / 37.5 / 177); frontmostIsNose true on all 24.
  Only toony cat is above 25 on offMax (48.5; it was 71.6 before raiseNormal, baseline 86).
  Speed, measured before the toonify change on a shared machine (`all3/metrics.txt`): mesh ms 24 / 26 / 43
  (baseline 23 / 26.5 / 37), build ms 106 / 117 / 164 (99 / 107 / 147). Check again in the final eval
  (raiseNormal costs 4 more hull look-ups per raised vertex).
- LOOKED AT: `all3/sheet_1.png` (toony base, bear, cat, deer, dragon, ferret, before the toonify change):
  noses are rounded triangles capping the top-front corner, visible from above; surfaces smooth at that
  size; lips were two low lobes over a shallow M; toony cat side view shows the step where the short
  snout meets the cheek. And `lipx/cmp.png` (toony base / wolf / ferret, front + 3/4, default vs
  lipCurve 13 + lipPuff 0.65): at 13 mm base and wolf show a clear omega; the ferret (40 mm nose) gets a
  pinched spike at the split at 13 mm, which is why the toony curve is tied to the nose width and the
  ferret stays at 8. lipPuff was left at 0.5 (more puff: offMax +5 deg, nose lead -1 mm, stretchier fur).
- NOT LOOKED AT: any `all4` sheet (the state after the toonify change), sheets 2-4 of either set, the app.

## Left, in order
1. Look at `all4/sheet_1..4.png` (all 24 bases at HEAD). Check the toony lips now read as an omega with
   two lobes on the wide muzzles (base, wolf, husky, bear, otter) without a pinch at the split; if a base
   looks pinched or too deep, lower the factor in `toonify` (the 40) or cap it. Tune presets where a base
   needs it. After any change of shape: re-render all 24 (`OUT=.../allN WHO=all VIEWS=front,q34,side,top`
   + tools/claysheet.py), re-run the sweep (2.5 min).
2. The real app: no screenshots exist for this attempt yet (tools/wt.sh serve <checkout> 5201,
   tools/shots.cjs; Fur colours zoomed Front / 3/4 / Side / Top, Fluffy fur, Toony Ferret / Wolf / Cat /
   Rabbit / Dragon and Realistic Wolf, one base with a moving jaw). Stop the server afterwards.
3. Remove the `dbgNose` debug hook in the HeadModel constructor (headModel.ts line ~871, grep dbgNose).
4. Tests for the new behaviour (nose is a rounded triangle, on the top-front edge, outline == bulge,
   encloses the front pole; lips smooth; slider extremes valid; toonify lip curve; the marking clip guard)
   and fix existing tests that the new shape legitimately changes (the suite has not been run yet: expect
   work in mouthLip / features / seams / fur / picking tests). README (nose tilt slider, lips, toony lips).
5. `eval.sh <checkout> out/a/final` (full) and `check.sh <checkout>` on the final commit; then the report.

## Known problem cases (document, do not sink time)
- Toony cat (and less so rabbit): fold where the short snout meets the defined cheek (z ~ 138-141,
  theta ~ +-80..99 deg): near-singular parametrisation there (sliver cells), whisker pad + lip pad raised
  in a tight hollow. offMax 48.5 now. Three engineers and leg 1 worked on it; time-boxed.
- Slider extremes muzzleLength=0 and muzzleVertical=-110: the lip zone folds (~180 deg WARN), no FAIL.
  The lip line itself is clean on the hull there; the raised points still jitter by about a mm.
- Faint scalloped streaks beside the nose of short snouts (curvature map only): hull table ringing at
  the tight top-front corner fillet. Known, minor.
- offP99 is 12-15 deg on about half the bases (target "about 12"): accepted.

## Tried and dropped
- Whisker pads inside the sculpted volume with a flat cap behind the apex: curtains (180 deg).
- (leg 1) Raising features along the sculpt field's gradient (two half steps) where the point normal and
  the span normal disagree: smoother at muzzleLength=0 but toony cat default went 43 -> 81 (the switch
  is noisy on sliver cells) and it cost mesh time. A gradient path for every raised vertex (12 field
  evaluations each) would be clean but too slow.
- noseTilt 42 as default: the nose read as a cape in the front view (sides concave); 36 is right.

## Lessons
- Never `git checkout <file>` to undo an experiment (uncommitted edits were lost once). Commit before
  experiments; undo with a targeted edit.
- vitest swallows console.log: probes write to a file. Leg 1's probes: client/tests/_leg1.test.ts (lip
  line dump: `OUT=file WHO=toony:cat PARAMS='{"muzzleLength":0}'`) and _leg1b.test.ts (regions build +
  error stack: `OUT=file WHO=realistic:wolf LIST='[{"noseHeight":90}]' --testTimeout=120000`). Git ignores tests/_*.
- The quick eval takes about 5 s, the full sweep 2.5 min, all 24 clay renders under 1 min.
- polygon-clipping can throw on near-coincident slivers after any tiny change of the lip line: a new
  "threw" in the sweep is probably that, not the geometry.
