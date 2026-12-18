# NOTES: attempt A (conforming geometry). Relay memory, kept current (last edit: relay leg 1)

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
- regions.ts, markings loop: the difference / union with slivers is guarded (polygon-clipping threw
  "Infinite loop when passing sweep line" on realistic wolf with noseHeight >= ~75).

## Commits on wip/v2-a (start 2dead80)
5ac4719 nose on the corner + mouth sheet + mesh rows | 29739e8 crease as groove, smoother pads, pole caps
| 4fce531 nose dome, tilt 36, tip fillets | df85e52 diagonal cut | 2444878 snout stays on the face, lip line
slice by slice at a step | 4a38c6d raiseNormal, onLine, marking clip guard (HEAD when leg 1 wrote this;
`git log` is the truth if there are more).

## Verified at 4a38c6d (tsc clean; the full test suite, lint and build have NOT been run on this branch yet)
- Full slider sweep (`sw10/sweep.txt`): 440 builds, **0 FAIL**, 59 WARN (baseline 13 FAIL / 292 WARN;
  df85e52 had 4 FAIL / 74 WARN). All WARNs are "lip off-line dihedral max > 35 deg": 36 of them toony
  cat (its default is already 48.5, see known cases); ~180 deg at muzzleLength=0 (ferret, wolf, dragon,
  cat; base 126), muzzleVertical=-110 (ferret, base), realistic rabbit muzzleTaper=1.15 / noseWidth=120
  / noseTilt=60 (97); 35..59 at lipPuff=1, philtrumLength=40, lipCurve=30, whiskerPads=1, noseHeight
  15 / 90 on ferret / bear / rabbit. The baseline code folds at the same extremes.
- All 24 bases at default (`all3/metrics.txt`, sheets `all3/sheet_1..4.png`), min / median / max:
  tilt 32.2 / 38.6 / 49.1; tri 0.23 / 0.465 / 0.56 (>= 0.43 on every canine / feline / mustelid /
  rodent / base; bear 0.32-0.36, otter 0.35-0.39, deer 0.23-0.27, dragon 0.24-0.28); lead 2.1 / 5.8 / 9;
  lipMax 22.8 / 32.4 / 52.8 (baseline 20.9 / 47.4 / 177); offP99 8.4 / 12.2 / 18.0 (10.5 / 23.5 / 39.8);
  offMax 13.0 / 20.6 / 48.5 (17.4 / 37.5 / 177); frontmostIsNose true on all 24.
  Only toony cat is above 25 on offMax (48.5; it was 71.6 before raiseNormal, baseline 86).
  mesh ms 24 / 26 / 43 (baseline 23 / 26.5 / 37); build ms 106 / 117 / 164 (99 / 107 / 147) on a shared
  machine: check the speed again in the final eval (raiseNormal costs 4 more hull look-ups per raised vertex).
- Looked at `all3/sheet_1.png` only (toony base, bear, cat, deer, dragon, ferret): noses are rounded
  triangles capping the top-front corner, visible from above; surfaces smooth at that size; lips are
  two low lobes over a shallow M (see "left" 1); toony cat side view shows the step where the short
  snout meets the cheek.

## Left, in order
1. Look at `all3/sheet_2..4.png` (sheet_1 is described above). Open look question: the toony lips read
   as a shallow M rather than an omega with two plump lobes (reference: v2/ref/ref_23878_5.png). Decide by
   trying a deeper `lipCurve` (and/or more lipPuff) in `toonify` (baseStyle.ts) or per preset; the third
   engineer tried it on four toony bases (`d7/`, `lipy.txt`) without recording the outcome. After any
   change of shape: re-render all 24 (`OUT=.../allN WHO=all VIEWS=front,q34,side,top`), re-run the sweep.
2. The real app: no screenshots exist for this attempt yet (serve on port 5201, tools/shots.cjs; Fur
   colours zoomed Front / 3/4 / Side / Top, Fluffy fur, Toony Ferret / Wolf / Cat / Rabbit / Dragon and
   Realistic Wolf, one base with a moving jaw). Stop the server afterwards.
3. Remove the `dbgNose` debug hook in the HeadModel constructor (grep dbgNose).
4. Tests for the new behaviour (nose is a rounded triangle, on the top-front edge, outline == bulge,
   encloses the front pole; lips smooth; slider extremes valid; the marking clip guard) and fix existing
   tests that the new shape legitimately changes (the suite has not been run yet: expect work in
   mouthLip / features / seams / fur / picking tests). README (nose tilt slider, lips).
5. `eval.sh <checkout> out/a/final` (full) and `check.sh <checkout>` on the final commit; then the report.

## Known problem cases (document, do not sink time)
- Toony cat (and less so rabbit): fold where the short snout meets the defined cheek (z ~ 138-141,
  theta ~ +-80..99 deg): near-singular parametrisation there (sliver cells), whisker pad + lip pad raised
  in a tight hollow. offMax 48.5 now. Three engineers and this leg worked on it; time-boxed.
- Slider extremes muzzleLength=0 and muzzleVertical=-110: the lip zone folds (~180 deg WARN), no FAIL.
  The lip line itself is clean on the hull there; the raised points still jitter by about a mm.
- Faint scalloped streaks beside the nose of short snouts (curvature map only): hull table ringing at
  the tight top-front corner fillet. Known, minor.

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
