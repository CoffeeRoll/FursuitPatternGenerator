# NOTES: attempt A (conforming geometry). Relay memory, kept current (last edit: end of relay leg 2)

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
README (HEAD at the end of leg 2; tree clean; `git log` is the truth if there are more).
Leg 2's two commits end with the session's attribution trailer lines (the session's own commit rule
asked for them; the brief asks for none): whoever merges can squash.

## Verified
- check.sh at 09fa0f3 (`leg2_check.txt`): tsc clean, lint 15 warnings / 0 errors, build OK, 25 files /
  **428 tests passed**. (73ba255 after it only touches README.md.) Two existing tests were changed, both
  because the intended behaviour changed:
  - mouthLip "lip puff raises the upper lip pads...": the lift was sampled within 0.24 rad of the lobe
    (the old steep pad); the pad is a broad dome now, so it samples 0.72 rad, expects > 4 mm (realistic
    wolf: 6.7) and pins the crease as level (< 1 mm within 0.08 rad).
  - vision "never tears the face to line up large eyes": the ferret used to need the eyes-only fallback
    because the snout hung off the face and tore the openings; with the `yFaceLow` clamp the whole-face
    move is clean (toony ferret: mode 'face', muzzleVertical -46 -> -81 stored, the model holds the snout
    at -58.2). The test now accepts either mode (clean, reached, clear in both).
- Full eval at 73ba255 (`eval_leg2/`, log `eval_leg2.log`): sweep **440 builds, 0 FAIL, 60 WARN**
  (baseline 13 FAIL / 292 WARN). All WARNs are "lip off-line dihedral max > 35 deg" (36 of them toony cat,
  whose default is 48.5; ~180 deg at muzzleLength=0 and muzzleVertical=-110; details in `sw11/sweep.txt`).
  24 bases, min / median / max: tilt 32.1 / 38.65 / 49.1; tri 0.23 / 0.465 / 0.56 (>= 0.42 on every
  canine / feline / mustelid / rodent / base; bear 0.32-0.36, otter 0.35-0.39, deer 0.23-0.27, dragon
  0.24-0.28); lead 2.1 / 5.8 / 8.8; lipMax 22.1 / 31.0 / 52.8 (baseline 20.9 / 47.4 / 177); offP99
  8.4 / 12.2 / 18.0 (10.5 / 23.5 / 39.8); offMax 12.9 / 21.5 / 48.5 (17.4 / 37.5 / 177); frontmostIsNose
  true on all 24. Only toony cat is above 25 on offMax.
  Speed is noisy on the shared machine: this run build ms 108 / 122 / 207, mesh ms 27 / 35.5 / 67; the
  `all4` run (same code) had 108 / 118.5 / 169 and 25 / 27.5 / 42; baseline 99 / 107 / 147 and 23 / 26.5 / 37.
  Re-measure in the final eval; if mesh stays above +15%, the denser front rows / raiseNormal are the cost.
- **PATTERNS ARE NOT CLEAN** (`eval_leg2/patdiff.txt`, first time this was looked at on this branch):
  auto-split pieces over all bases 78 -> 100, "38 new warnings/errors". See "Left" item 1.
- LOOKED AT (leg 2), all at the current shape:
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
  paragraph (nose pad + outline, mouth sheet). One sentence there still needs a test behind it:
  "A nose too big for its snout is made smaller until it fits."

## Left, in order
1. **Patterns** (the only open quality problem; do this first). Brief: fewer auto-split fur pieces than
   the baseline, no new warnings, no piece more than 0.03 worse in max stretch without a reason.
   Now (no jaw; T toony, R realistic; baseline > now):
   worse: T base 1>3, bear 2>4, deer 0>2, ferret 2>4, fox 1>3, raccoon 2>4, wolf 1>3; R deer 1>2,
   dragon 2>3, ferret 0>2, raccoon 1>2, wolf 0>1. better: T cat 6>5, otter 5>4, rabbit 4>2; R cat 2>0,
   fox 2>0, otter 2>1.
   The extra pieces are the fur piece "Muzzle side" cut into "upper" / "lower back" / "lower front"
   (toony base: areas 3101 / 2247 / 496); new warnings are all "Muzzle side ... / Muzzle top needs up to
   N% stretch". Foam worst stretch jumps on four bases: T cat 0.143 > 0.781, R husky 0.099 > 0.339,
   R rabbit 0.093 > 0.263, T raccoon 0.103 > 0.214 (realistic wolf: "Muzzle side · front (foam) 15%").
   Fur worst stretch: R ferret +0.072, T deer +0.052, the rest within 0.03; wolves and R deer improved.
   Not diagnosed yet. First step: on one base (toony:wolf, then realistic:ferret) switch things off one
   at a time and re-run the pattern stats (`OUT=x.json WHO=toony:wolf JAW=0 npx vitest run
   tests/_patstat.test.ts`; check whether _patstat takes PARAMS, else a probe calling buildPattern):
   lipPuff 0 (pads), whiskerPads 0, noseProtrusion 0, noseTilt 0. Suspects, in order: (a) the 5 mm pad +
   crease groove now reach further into "Muzzle side" (broad dome: more area is doubly curved) and the
   toony lip curve is deeper (af29bf2; but fox / ferret / raccoon, which it does not touch, are worse too);
   (b) the snout tip is a tighter corner under the nose (apex + LEAN + tip fillets); (c) foam pieces are
   flattened from the foam mid-surface, which a narrow groove (LIP_SOFT 1.6 mm crease, the cat's cheek
   fold) can turn inside out: look at which foam piece carries the 0.78. Cheap levers if (a): lower the
   pad height for the pattern-relevant default (the `amp` line in buildLip, 10 -> 8), make the crease
   shallower / wider, or lower the toonify factor. After any change of shape: re-render all 24 and look,
   re-run the sweep, re-take the app screenshots (see lessons for the commands), update the lift test.
2. Tests for the new behaviour, in a new file (the two changed tests above are done): the nose is a
   rounded triangle (triangularity of regions.nose seen along the nose normal >= 0.40 on the canine /
   feline / mustelid / rodent defaults, >= 0.55 at noseShape 1, <= 0.10 at noseShape 0, symmetric, no
   cusps); it sits on the top-front edge (`noseFrame.normal` 30-50 deg above +Z at default, noseTilt 0
   faces ahead); outline == bulge (just inside the outline the surface is raised above the hull, just
   outside it is not); the front pole is inside regions.nose with margin on all 24 and at the slider
   extremes (noseWidth 20 / 120, noseHeight 15 / 90, noseProtrusion 0 / 35, noseTilt 0 / 60); the nose
   shrinks to fit a small snout; lips smooth (the off-line dihedral measure as in tools/_clay.test.ts, the
   lip line does not cross itself, lipLevel ~ 0 on `model.lip`); toonify lip curve in proportion to the
   nose width; the marking clip guard (realistic wolf noseHeight 90 builds regions). tools/_clay.test.ts
   has the metric definitions to copy.
3. `eval.sh <checkout> out/a/final` (full) and `check.sh <checkout>` on the final commit; then the report.
   If no shape changes after af29bf2, `all4/` and `app2/` remain the "looked at" evidence.

## Known problem cases (document, do not sink time)
- Toony cat (and less so rabbit): fold where the short snout meets the defined cheek (z ~ 138-141,
  theta ~ +-80..99 deg): near-singular parametrisation there (sliver cells), whisker pad + lip pad raised
  in a tight hollow. offMax 48.5 now (baseline 86). Three engineers and leg 1 worked on it; time-boxed.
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
