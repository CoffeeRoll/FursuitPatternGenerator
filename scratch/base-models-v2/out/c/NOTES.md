# Attempt C (character first): relay notes

Checkout `/tmp/claude-0/s/720324897355/scratchpad/v2/wt/c` (branch wip/v2-c, started at 2dead80). All code in `client/`.
Almost everything is in `src/model/headModel.ts` (+ the `noseTilt` slider in params.ts, baseStyle.ts, `buildNose` in
regions.ts, the mesh rows in `src/render/headGeometry.ts`).

## Design (as built)

### Nose = a tilted dome that caps the top-front corner ("chord dome"), `placeNose` / `noseField`
- **Frame.** `n = (0, sin t, cos t)` is the way the nose faces, `t = (0, cos t, -sin t)` runs up its face toward the
  bridge; tilt = `noseTilt` (new slider, degrees, 0..60, default 32, group nose), limited to `tiltMax` (see the snout
  front). Local coords of a point: `a = |x|`, `b = (q-E).t`, `c = (q-E).n + q a^2`.
- **Placement** (constructor, pure function of the params, marching the muzzle-only field `muz`): `surf(b, a)` =
  height of the bare snout seen along `-n`. Corner `bA = argmax surf`; chord centre `b0` by bisection on
  `surf(b0+H) = surf(b0-H)`: the nose's top end lies on the bridge and its bottom end on the front, both flush.
- **Dome height** `D = sagitta + lift`, `lift = 2 + 0.55 noseProtrusion` (was 0.9: the noses stood too proud). Below
  the chord plane the solid goes on as a plug of depth `Din`. Tilt is reduced / `D` raised until the nose's own
  frontmost point is inside its outline (gauge radius <= 0.72) and the nose leads the bare snout (`zTip0`) by >= 2 mm.
- **Planform = gauge** `noseGauge2(ea, eb, w, g, kb)` (ellipse blended with a rounded shield: flat top, two sides,
  rounded apex), `noseOutlineShape(noseShape)` gives the weights; the outline stays `noseWidth` wide.
- **Size.** The solid is smaller than the sliders by the fillet (`NOSE_FILLET = 0.14` of the smaller half-size, also
  the smooth-union radius `k`): the painted outline takes the fillet in, so outline = about the slider size.
- **Outline** (`regions.buildNose` -> `model.noseEdgeZ(theta)`): per meridian from the front pole outward, the first
  hull point where `noseField - bare >= 0.9 k`, i.e. where the nose stops influencing the surface. Star-shaped
  around the pole by construction, matches the bulge, and the fur around it lies on plain smooth snout.
- `zTip0` still uses the old nose height (`yNoseRef`) so no base changes its snout length.

### Snout front = a cone under the nose (`muz`, fields `rake`, `yRake`, `rakeSoft`, `tiltMax`)
`dF = z - zTip0 + rk (sqrt(x^2 + (y - yRake)^2 + rakeSoft^2) - rakeSoft) + (rc - rk) softplus(yRecede - y, 8)`,
`rc = max(recede, rk)`, `yRake` = estimated height of the nose's middle, `rakeSoft = 0.15 noseHeight`.
- **Rule 1 (leg 2a): nothing exposed may face straight along +z except at the pole.** The surface tables are slices
  of constant z; a face square to z is degenerate (r jumps 10-20 mm between slices, the normals in `featured` flip:
  "scratches" / 180 degree folds). Hence the cone instead of the old flat front.
- **Rule 2 (this leg): the bare snout's own frontmost point must lie under the nose.** On a big round tip (rTip
  large against the nose) the rounding `roundMax(d, dF, rTip)` puts that point at "latitude" atan(rk) on the dome,
  while the nose sits at latitude = tilt: with a small nose it was left bare below the nose (realistic rabbit: lean
  2.5 degrees right under the nose, a z-slice shaped like a keyhole, 171 degree fold). So:
  `noseHalf = noseHeight/2 - fillet`, `cover = asin(min(1, 0.55 noseHalf / rTip))`,
  `tiltMax = atan(RAKE_GRIP * RAKE_MAX) + cover` (RAKE_MAX 0.5, RAKE_GRIP 0.85 = share of the cone's lean that is
  there just below its rounded point), `tau = min(noseTilt, tiltMax)`,
  `rake = max(clamp(0.4 recede, 0.14, 0.22), tan(tau - cover) / RAKE_GRIP)`. `placeNose` starts from the same `tau`.
  Effect: tight corners (wolf, fox, husky, raccoon, base, deer) unchanged (0.22); round tips with small noses lean
  back more under the nose: rabbit 0.46 / 0.42 (realistic / toony), otter 0.39 / 0.34, cat 0.36 / 0.31, toony dragon
  0.38, realistic bear 0.26, realistic ferret 0.24. A small nose on a big dome cannot tilt past `tiltMax` (rabbit
  about 34 degrees): beyond that the nose could not cover the tip (the front pole must be inside the nose outline).
  Measured on all 24 (`out/c/work/dbg4_c.txt`): the bare peak lies at b/H = -0.60 .. -0.72 in the nose's frame (-1 is
  the solid's lower end), smallest lean of the exposed tip >= 9.8 degrees (realistic dragon 8.2: its rake is 0.15).

### Lips = smooth functions of the height above one analytic lip line (`lipLineAt`, `buildLip`, `lipDisp`)
- `lipLineAt(L, |x|, z, out)` -> `[Y, dY/dx, dY/dz]`, `Y = Yfront(|x|) + (yCorner - yJoin)(1 - smoothstep(zCorner, zJoin, z))`.
  Front curve: `x < xLobe: ySplit - D (1 - (1 - t^2)^4)`, `t = x/xLobe` (a narrow rounded peak on the centre line,
  the bottom of each lobe at xLobe); `xLobe..xJoin: ySplit - D + 0.35 D (1 - cos(pi u))`; beyond: `yJoin = ySplit - 0.3 D`.
  `zJoin` = the smallest z of the front curve (at least 4 mm and 0.75 |yCorner - yJoin| ahead of the corner).
- `buildLip` traces `model.lip` on the hull as the zero set of `y - Y`: front by x (`frontLocate`, then a Newton
  polish on the hull), side by z (bisection on theta, denser toward the front), resampled to 72 points (spacing
  1.1-2.6 mm). No smoothing passes. `P`, `D`, `xJoin`, `xLobe` are chosen as before (room below the nose, `faceEdge`).
- `lipDisp(q)` (per hull point) `= fade(z) * noseMask * profile(s)`, `s = (y - Y)/sqrt(1 + Yx^2 + Yz^2)`:
  - below the line (`s <= 0`): the lower lip's tuck `-c (1 - (s/10)^2)^3`, deepest on the line;
  - above it one steady climb, like a stuffed cushion running into a seam: `rise = s^2 / (s + 2 LIP_SOFT)`
    (LIP_SOFT 2.5: rounded start, then about s - 5), dip `-c (1 - rise/LIP_CREASE)^3` (LIP_CREASE 8), pad
    `amp * lerp(0.45, 1, toFront) * (1 - exp(-rise/LIP_RISE)) * (1 - (s/reach)^2)^2 * philtrum(x)` (LIP_RISE 6),
    `reach = lerp(rSide, rFront, toFront)`, philtrum `= 1 - 0.75 (1 - (x/wPhil)^2)^3`, `wPhil = clamp(0.45 xLobe, 3, 9)`;
  - `c = 0.7 + 0.07 amp`; `amp = lipPuff * 12 * min(1, xEnd/25)`, capped so the pads stay 2.5 mm behind the nose's
    front; noseMask = 0 inside gauge `1 + k/min(W,H)` (the outline), full `LIP_NOSE_CLEAR = 0.9` further out.
  The crease is a soft valley exactly on `model.lip` (curvature about 0.4 / mm at the bottom, slope at most about
  35 degrees 3-4 mm above the line, then falling slowly): no ledge, no rolled edge.
- Cost: no loop over segments (was 71 per point): `buildMs` 97-135 vs 103-147 baseline.

### Viewport mesh rows (`headRowV(j, nv)` in headGeometry.ts, used by `buildHeadMesh`)
Same 200 x 170 grid, but the rows are not evenly spaced in v: 0.42 x the even spacing for the first 30% of the rows
(nose, lips, muzzle: 1.1-2 mm instead of 2.6-4.5), a smoothstep ramp, 1.475 x from 60% of the rows on (plain back of
the head). The uv attribute is the true (u, v); every consumer (Viewport, RealisticFur, splitHead, furFlow,
renderSteps, head.worker) only reads that attribute, none assumes v = j / nv. `meshMs` 23-38 (baseline 23-37).

## State (end of leg 2b = the relay's second leg)
Commits on wip/v2-c: f410d1a, 41db428, dacf0ff (legs before), then 824e4f9 (rake rule), 12823ec (mesh rows + lip
profile), 14e7337 (lift 0.55). Tree clean, type-checks (`npx tsc -p tsconfig.app.json --noEmit`). No debug files in
the checkout. Not run this leg: lint, build, the test suite, the full evaluation, the app.

Quick evaluation of the last commit: `out/c/q12` (log `out/c/q12.log`; baseline in brackets). The sheet looked at
this leg is `out/c/q11/clay/sheet_1.png` (same code but lift 0.9): rounded-triangle noses on the corner on all 8,
smooth lobes over a soft clean line, the nose's top edge no longer saw-toothed in the top views.
- tilt 32.1-45.9 (-3.6..6.4); share of the nose facing up 0.41-0.48 (0.08-0.26); triangularity 0.27 dragon, 0.33
  bear, 0.41 ferret, 0.44 base, 0.49-0.50 wolves, 0.54 cat, 0.56 rabbit (0.04-0.29).
- nose lead 3.4 cat, 3.7 rabbit, 4.9 dragon, 6.7 ferret, 8.0 bear, 9.2 base, 13.2-13.7 wolves (4.5-11.7).
- lip zone: max 20-37, median 26.5 (20.9-177, 47.6); off the line p99 7.8-15.0, median 12.3 (10.5-39.8, 24.2);
  off the line max 17.2-37.2, median 24.7 (17.4-177, 36.5). Targets 12 / 25. Still over: toony cat p99 15.0, max
  37.2 (the old crease where the muzzle meets the face, z about 143, x about +-50; baseline 85.8, not the lips);
  toony ferret max about 27 (same kind, z about 153); realistic bear 26.6 (a crease along one row at z about 191 on
  the upper side of the muzzle, 20 mm above the line: `reach` / `toFront` change fast along z on a short mouth);
  realistic rabbit 26.5 (beside the philtrum, right under the nose).
- Realistic rabbit's 171 degree fold is gone (rake rule).

Slider sweep, 8 key bases, run on 12823ec (before the lift change): `out/c/sweep1/sweep.txt`: **230 FAIL, 59 WARN
of 440** (baseline 13 FAIL, 292 WARN of 424).
- 220 of them are one rule: nose area / (seen width x seen height) must be in 0.35..1.4 (meant to catch an outline
  that no longer goes round the pole; a tall dome trips it too). At the defaults with lift 0.9: ferret 1.45, base
  1.43, toony wolf 1.58, realistic wolf 1.67. With lift 0.55 (q12): ferret 1.26, base 1.26, bear 1.18, dragon 1.23,
  cat 1.09, rabbit 1.11, but **toony wolf 1.42, realistic wolf 1.50: still over** (their sharp corner gives a big
  sagitta, so the dome is tall whatever the lift). The sweep has not been rerun after the lift change.
- 14 "the lip line crosses itself": muzzleVertical=-110 (ferret, cat, base, rabbit), muzzleVertical=30 (ferret, cat,
  rabbit), muzzleLength=0 (dragon, realistic wolf, rabbit, bear), rabbit muzzleHeight=180, noseWidth=120 (dragon,
  rabbit). The baseline had 9 of this kind.
- toony cat muzzleLength=0: the frontmost point is not on the nose (lead -0.9; the baseline failed this too).
- For reference the baseline's 13: muzzleVertical=-110 on 5 bases, cat muzzleLength=0, cat muzzleVertical=30,
  noseProtrusion=35 on cat and dragon (area 1.47 / 1.52), ferret noseWidth=120 (area), rabbit muzzleHeight=50,
  philtrumLength=40, lipCurve=30.

Test suite: last run on dacf0ff (log `out/c/work/tests_leg2.log`): 426 of 428. The two failures, still open:
- `tests/pattern.test.ts` > pattern for bear > "flattens every piece with low average distortion": foam piece
  "Head top strip" 0.207 (limit 0.12): look at the bear's foam panels near the nose (`regions.ts`) before the test.
- `tests/vision.test.ts` > "gives every preset a clear view ...": toony otter 52 (limit 50) at vision.test.ts:118.
The mesh row change touches what `tests/workers.test.ts` and `tests/fur.test.ts` build: expected fine, not verified.

## Left to do, in order
1. **Wolves' nose dome** (area ratio 1.42 / 1.50, lead 13+ mm; also check fox, husky, raccoon, deer, which are not
   in the quick set). Ideas: less lift where the sagitta is already large (`lift * H / (H + 0.5 sag)`), or a dome
   profile less bulbous than `sqrt(1 - rho^2)` (slanted walls), keeping it clear of the snout under it. Aim at a
   ratio <= 1.35 at the defaults on all 24 (from `metrics.json`: noseAreaMm2 / (noseWidthSeen * noseHeightSeen)).
2. **Sweep to 0 FAIL**: rerun it (`SWEEP=1 OUT=... npx vitest run tests/_clay.test.ts`, about 4 minutes), then: the
   area rule at noseProtrusion=35, noseWidth=20 / 120, noseHeight=90, muzzleTaper=0.3, muzzleSlope=25 (limit the
   dome's height against the nose's size, or explain); the crossing lip line at the extremes listed above; toony cat
   muzzleLength=0. Then lip puff 1 and the mouth sliders' extremes (bear lipPuff=1 warns at 53.7).
3. **All 24 bases**: full evaluation, look at every base in clay, set presets + `toonify` (nose shape / tilt / size
   per species). Known: realistic rabbit's lip line has a narrow pinched peak under the tiny nose (front view) and
   wants a clearer "Y" (longer philtrum, wider xLobe or less drop); wolves' upper lip reads a little flat; cat and
   rabbit pads are capped by the small nose lead (3.4-3.7): consider more `noseProtrusion` there.
4. The two failing tests; the app (screenshots, port 5203); tests for the new behaviour (nose: rounded triangle, on
   the top-front edge, outline matches the bulge and encloses the pole; the bare snout's frontmost point under the
   nose on all 24; lips smooth; slider extremes valid; `headRowV` monotone from 0 to 1 and finer at the front);
   README (Tilt slider, nose on the top-front edge); full eval; check.sh (lint has not been run yet).
5. If cheap: the crease where the muzzle meets the face on cat / ferret (old, see the brief), and the bear's row
   crease at the end of its short mouth.

## Tried and dropped
- Lip crease as a separate groove `(1 - (s/w)^2)^3` above the line, w = 3.5 / 4.5 / 5.5 mm: its wall has a ledge
  (shoulder) 2-5 mm above the line; off-line p99 14.5-17.4, max 29-31 whatever w. Replaced by the single climb.
- Rake rule with `cover` from 0.65 noseHalf and no grip factor: the rabbit's exposed tip still leaned only 6.5 degrees.
- Row warp 0.45 x for 20% of the rows (ramp to 45%): too little for long muzzles (rows 3-4 mm on the wolf's lips).

## Lessons
- `tsc`: use `npx tsc -p tsconfig.app.json --noEmit` (plain `tsc -p .` checks nothing).
- The clay tool's metrics are always measured on the app mesh (MESH=fine only changes the picture). The lip
  dihedral metric is per triangle pair (including each quad's own diagonal), so quads that are long along z and
  sheared against the lip line show 30+ degrees where the profile itself turns 16 per column: finer rows matter as
  much as the profile.
- The sweep's nose-area rule punishes tall domes: keep an eye on area / (w x h) < 1.4 whenever the dome changes.
- Debug listers are kept in `out/c/work/` (copy into `client/tests/`, run with
  `OUT=/abs/file.txt WHO=toony:cat npx vitest run tests/_dbgN.test.ts`, remove again, never commit):
  `_dbg2` worst lip-zone quads; `_dbg3` hull / point / lip / bump along rows (`JS=45,45 IS=150,168`); `_dbg4` one
  line per base: rTip, rake, where the bare snout's frontmost point lies in the nose's frame (b/H), smallest lean
  of the exposed tip; `_dbg5` the official triangle-level metric with the worst pairs located (`TOP=8`).
- `frontLocate` gives hull parameters (it marches the field); `sideLocate` uses the displaced surface.
- `lipPuff = 0` switches the whole lip displacement off (`lipShape = null`): handy to tell lip problems from snout ones.
