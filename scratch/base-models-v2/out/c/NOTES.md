# Attempt C (character first): relay notes

Checkout `/tmp/claude-0/s/720324897355/scratchpad/v2/wt/c` (branch wip/v2-c, started at 2dead80). All code in `client/`.
Almost everything so far is in `src/model/headModel.ts` (+ the `noseTilt` slider in params.ts, baseStyle.ts, `buildNose` in regions.ts).

## Design (as built)

### Nose = a tilted dome that caps the top-front corner ("chord dome"), `placeNose` / `noseField`
- **Frame.** `n = (0, sin t, cos t)` is the way the nose faces, `t = (0, cos t, -sin t)` runs up its face toward the
  bridge; tilt = `noseTilt` (new slider, degrees, 0..60, default 32, group nose). Local coords of a point:
  `a = |x|`, `b = (q-E).t`, `c = (q-E).n + q a^2`.
- **Placement** (constructor, pure function of the params, marching the muzzle-only field `muz`): `surf(b, a)` =
  height of the bare snout seen along `-n`. Corner `bA = argmax surf`; chord centre `b0` by bisection on
  `surf(b0+H) = surf(b0-H)`: the nose's top end lies on the bridge and its bottom end on the front, both flush.
- **Dome height** `D = sagitta + lift`, `lift = 2 + 0.9 noseProtrusion`. Below the chord plane the solid goes on as
  a plug of depth `Din`. Tilt is reduced / `D` raised until the nose's own frontmost point is inside its outline
  (gauge radius <= 0.72) and the nose leads the bare snout (`zTip0`) by >= 2 mm.
- **Planform = gauge** `noseGauge2(ea, eb, w, g, kb)` (ellipse blended with a rounded shield: flat top, two sides,
  rounded apex), `noseOutlineShape(noseShape)` gives the weights; the outline stays `noseWidth` wide.
- **Size.** The solid is smaller than the sliders by the fillet (`NOSE_FILLET = 0.14` of the smaller half-size, also
  the smooth-union radius `k`): the painted outline takes the fillet in (next point), so outline = about the slider size.
- **Outline** (`regions.buildNose` -> `model.noseEdgeZ(theta)`): per meridian from the front pole outward, the first
  hull point where `noseField - bare >= 0.9 k`, i.e. where the nose stops influencing the surface. Star-shaped
  around the pole by construction, matches the bulge, and the fur around it lies on plain smooth snout.
- `zTip0` still uses the old nose height (`yNoseRef`) so no base changes its snout length.

### Snout front = a shallow cone under the nose (`muz`, fields `rake`, `yRake`, `rakeSoft`)
`dF = z - zTip0 + rk (sqrt(x^2 + (y - yRake)^2 + rakeSoft^2) - rakeSoft) + (rc - rk) softplus(yRecede - y, 8)`,
`rk = clamp(0.4 recede, 0.14, 0.22)`, `rc = max(recede, rk)`, `yRake` = estimated height of the nose's middle,
`rakeSoft = 0.15 noseHeight`. Every exposed part of the front leans back from the nose by >= 8 degrees.
**Why (the main finding of leg 2):** the front used to be a plane square to z wherever the tip is more than `rTip`
from the tube wall. The surface tables are slices of constant z, so a face square to z is degenerate: r jumps
10-20 mm from one slice to the next and the finite-difference normals in `featured` flip, which gave the
"scratches" / 180 degree folds beside the nose (in leg 1's renders and, weaker, in the baseline: cat 85, rabbit
177). Not the lips. Rule for anything added later: nothing exposed may face straight along +z except at the pole.

### Lips = smooth functions of the height above one analytic lip line (`lipLineAt`, `buildLip`, `lipDisp`)
- `lipLineAt(L, |x|, z, out)` -> `[Y, dY/dx, dY/dz]`, `Y = Yfront(|x|) + (yCorner - yJoin)(1 - smoothstep(zCorner, zJoin, z))`.
  Front curve: `x < xLobe: ySplit - D (1 - (1 - t^2)^4)`, `t = x/xLobe` (a narrow rounded peak on the centre line,
  the bottom of each lobe at xLobe); `xLobe..xJoin: ySplit - D + 0.35 D (1 - cos(pi u))`; beyond: `yJoin = ySplit - 0.3 D`.
  `zJoin` = the smallest z of the front curve (at least 4 mm and 0.75 |yCorner - yJoin| ahead of the corner).
- `buildLip` traces `model.lip` on the hull as the zero set of `y - Y`: front by x (`frontLocate`, then a Newton
  polish on the hull), side by z (bisection on theta, denser toward the front), resampled to 72 points as before.
  No smoothing passes. `P`, `D`, `xJoin`, `xLobe` are chosen as before (room below the nose, `faceEdge`).
- `lipDisp(q)` (per hull point) `= fade(z) * noseMask * [pad - crease]`, with `s = (y - Y)/sqrt(1 + Yx^2 + Yz^2)`:
  pad `= amp * lerp(0.45, 1, toFront) * (1 - exp(-sp(s)/LIP_RISE)) * (1 - (s/reach)^2)^2 * philtrum(x)`,
  `sp` = s with a quadratic start over +-`LIP_SOFT` (1.5 mm), `LIP_RISE = 6`, `reach = lerp(rSide, rFront, toFront)`,
  `rFront = clamp(P + D + 0.5 H, 8, 0.8 (yBridge - yJoin))`, philtrum `= 1 - 0.75 (1 - (x/wPhil)^2)^3`,
  `wPhil = clamp(0.45 xLobe, 3, 9)`; crease `= c (1 - (s/3.5)^2)^3` above the line, `c (1 - (s/10)^2)^3` below (the
  lower lip's tuck), `c = 0.5 + 0.125 amp`; `amp = lipPuff * 12 * min(1, xEnd/25)` (pads reach about half of amp:
  3 mm at 0.5), capped so the pads stay 2.5 mm behind the nose's front (10 samples with `frontLocate`);
  noseMask = 0 inside gauge `1 + k/min(W,H)` (the outline), full `LIP_NOSE_CLEAR = 0.9` further out (a steeper
  ramp put a 35-40 degree step right under the nose).
- Cost: no loop over segments any more (was 71 per point): `buildMs` 99-144 vs 103-147 baseline.

## State (end of leg 2)
Commits: f410d1a (leg 1's nose), 41db428 (lips + cone front), then "Nose outline takes in the fillet ...". Tree
clean, type-checks. Not run yet: lint, build, sweep, full evaluation, the app.
Full test suite on the last commit (log `out/c/work/tests_leg2.log`): **426 of 428 pass**. The two failures:
- `tests/pattern.test.ts` > pattern for bear > "flattens every piece with low average distortion": foam piece
  "Head top strip" has average distortion 0.207 (limit 0.12). A foam panel on the bear, most likely where the top
  strip now runs over the nose on the bridge or the cone-shaped front: look at the bear's foam panels near the nose
  (`regions.ts`, panels and seams around the muzzle) before touching the test.
- `tests/vision.test.ts` > "gives every preset a clear view with more head room ...": toony otter 52 (limit 50) at
  tests/vision.test.ts:118. Read what the number is first; probably the nose now sitting higher on the snout
  (or the cone front) in the wearer's view, to settle with the otter's preset rather than the test.

Quick evaluation of the last commit: `out/c/q6` (sheet `out/c/q6/clay/sheet_1.png`, looked at: rounded-triangle
noses on the corner on all 8, smooth lobes over a clean :3 line, no scratches). Numbers (8 key bases, baseline in brackets):
- tilt 32-46 (-4..6); share of the nose facing up 0.41-0.47 (0.08-0.26); triangularity 0.27 dragon, 0.33 bear,
  0.42 ferret, 0.44 base, 0.50 wolves, 0.54 cat, 0.56 rabbit (0.04-0.29); nose height within 1.5 mm of before,
  width 0.4-3.6 mm smaller (realistic wolf 58.4 vs 62: raise the solid's width a little if that matters).
- nose lead 2.9 rabbit, 3.2 cat, 4.2 dragon, 9.5 ferret, 10.9 bear, 12.6 base, 16-17 wolves (4.5-11.7).
- lip zone dihedral, off the line p99 11.9-28.6, median 21.5 (10.5-39.8, median 24.2); max 20.6-66 plus rabbit 171
  (17-177). Targets are 12 / 25: not there yet, see below.

## Left to do, in order
1. **Realistic rabbit: a fold (171 degrees) right under / beside the nose** (off-line p99 is fine: 19.9). Find it with
   the lister below. Likely the tiny nose (26 x 20) with 2.9 mm lead: check `noseEdgeZ` / the cone's `rakeSoft`
   there, or the lip line starting inside the nose's fillet.
2. **Viewport mesh rows** (`buildHeadMesh`, rows uniform in v): under the nose the rows are 2.6-4.5 mm apart along
   the meridians while the columns are 0.3-0.6 mm apart; all remaining big dihedrals are across rows. Plan: keep
   nu x nv, warp the rows `v_j = W(j/nv)` with `W' = 0.5` for the first 20% of the rows (about v < 0.1, 60 mm
   of arc: nose and lips at 1.75 mm), rising smoothly to 1.21 from 40% on (uv attribute stays the true u, v).
   First check every consumer for a "v = j/nv" assumption (useHeadScene, head.worker, renderSteps, fur shells).
   This should also calm the saw-tooth where the nose's top edge crosses the rows on the bridge (seen in top views).
3. Wolf noses stick out far (lead 16-17 mm, baseline 11; side views in q6): lower `lift` (0.9 -> about 0.6 x
   noseProtrusion) or the wolf / fox presets' noseProtrusion. Dragon and bear triangularity are low on purpose
   (species), but check the ferret / base at 0.42-0.44 against the 0.40 target after any outline change.
4. Toony cat: 66 degrees at x = 50, z = 143 (where the muzzle meets the face, not the lips; baseline 85). Leave
   unless cheap.
5. Slider sweep to 0 FAIL (`SWEEP=1`, section 7 of the brief), then lip puff 1 and the mouth sliders' extremes.
6. All 24 bases: presets + `toonify` (nose shape / tilt / size per species; cat and rabbit pads are capped by the
   small nose lead, consider more `noseProtrusion` or `chinRecede` there), look at every base in clay.
7. The app (screenshots, port 5203), tests for the new behaviour, the two failing tests above, README (it must
   describe the Tilt slider and the nose on the top-front edge), full eval, check.sh (lint has not been run yet).

## Lessons
- `tsc`: use `npx tsc -p tsconfig.app.json --noEmit` (plain `tsc -p .` checks nothing).
- The clay tool's metrics are always measured on the app mesh (MESH=fine only changes the picture).
- Two debug listers are kept in `out/c/work/` (`_dbg.test.ts`: folded quads + a meridian profile; `_dbg2.test.ts`:
  the worst lip-zone dihedrals with position, row / column step, near-nose flag). Copy into `client/tests/`, run
  `OUT=/abs/file.txt WHO=toony:cat npx vitest run tests/_dbg2.test.ts`, and remove them again (never commit).
- `frontLocate` gives hull parameters (it marches the field); `sideLocate` uses the displaced surface.
- `lipPuff = 0` switches the whole lip displacement off (`lipShape = null`): handy to tell lip problems from snout ones.
