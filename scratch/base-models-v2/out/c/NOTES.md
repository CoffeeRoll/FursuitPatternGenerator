# Attempt C (character first): relay notes

Checkout `/tmp/claude-0/s/720324897355/scratchpad/v2/wt/c` (branch wip/v2-c, started at 2dead80). All code in `client/`.
Almost everything is in `src/model/headModel.ts` (+ the `noseTilt` slider in params.ts, baseStyle.ts, `buildNose` in
regions.ts, the mesh rows in `src/render/headGeometry.ts`).

## Design (as built)

### Nose = a pad that caps the top-front corner (`placeNose` / `noseField`)
- **Frame.** `n = (0, sin t, cos t)` is the way the nose faces, `t = (0, cos t, -sin t)` runs up its face toward the
  bridge; tilt = `noseTilt` (new slider, degrees, 0..60, default 32, group nose), limited to `tiltMax` (see the snout
  front). Local coords of a point: `a = |x|`, `b = (q-E).t`, `c = (q-E).n + q a^2`.
- **Placement** (constructor, pure function of the params, marching the muzzle-only field `muz`): `surf(b, a)` =
  height of the bare snout seen along `-n`. Corner `bA = argmax surf`; chord centre `b0` by bisection on
  `surf(b0+H) = surf(b0-H)`: the nose's top end lies on the bridge and its bottom end on the front, both flush.
- **Width fits the tip (leg 3).** `wraps(a) = c0 - surf(b0 + 0.35 w H, a) > NOSE_WRAP * a` (NOSE_WRAP 0.4): where the
  snout has fallen away by more than 0.4 of the half width at the nose's widest, W is cut (bisection) to the largest
  that fits (floor: 0.2 of the asked, 2 mm). At the defaults the fall is <= 0.24 W on all 24 (`work/dbg6_a.txt`), so
  no base changes; it acts at noseWidth=120, muzzleWidth=60, muzzleTaper=0.3, muzzleHeight=180.
- **Solid = the dome over the chord, kept to a pad (leg 3).** Dome as before: `rho2 + (c/D)^2 = 1` above the base,
  `D = sagitta + lift`; below the base a plug of depth `Din = max(0.6 min(W,H), 0.4 max(W,H))` (was `max(D, ..)`: a
  deep plug made the nose trail down the flanks of a narrow or upturned tip in two horns). New:
  `noseField(x,y,z,bare) = smax(dome, bare - cap (1 - NOSE_CROWN min(1, rho2)), kc)`, `cap = 1.1 lift + 0.5`,
  `kc = 0.5 cap`, NOSE_CROWN 0.6: the nose is nowhere further off the snout under it than a crowned pad (full
  thickness in the middle, 0.4 of it at the rim). On a round tip the dome is under that limit everywhere and nothing
  changes; on a sharp corner (wolf, fox, husky, raccoon, base, deer, dragon), where the dome over the chord was a bulb
  standing 13 mm ahead of the snout, the nose now follows the corner under it. `bare` (the head without its nose) is
  handed in from `volume()`, which has it already: no extra cost.
- **Lift** `= 2 + 0.55 noseProtrusion`, levelling off toward `NOSE_LIFT_MAX (0.65) * min(W, H)`: exact up to 0.6 of
  that, then `max - (max - knee) exp(-(asked - knee) / (max - knee))`. Defaults: wolf 8.6 -> 8.3, cat 5.3 -> 5.2,
  rabbit 4.75 -> 4.4..4.6; noseProtrusion=35 no longer makes a ball on a small nose.
- Tilt is reduced / `D` raised until the dome's own frontmost point is inside its outline (gauge radius <= 0.72) and
  the dome leads the bare snout (`zTip0`) by >= 2 mm (unchanged; with the pad the real frontmost point is the pad's).
- **Planform = gauge** `noseGauge2(ea, eb, w, g, kb)` (ellipse blended with a rounded shield: flat top, two sides,
  rounded apex), `noseOutlineShape(noseShape)` gives the weights; the outline stays `noseWidth` wide.
- **Size.** The solid is smaller than the sliders by the fillet (`NOSE_FILLET = 0.14` of the smaller half-size, also
  the smooth-union radius `k`): the painted outline takes the fillet in, so outline = about the slider size.
- **Outline** (`regions.buildNose` -> `model.noseEdgeZ(theta)`): per meridian from the front pole outward, the first
  hull point where `noseField - bare >= 0.9 k`, i.e. where the nose stops influencing the surface. Star-shaped
  around the pole by construction, matches the bulge, and the fur around it lies on plain smooth snout. It is the
  dome's footprint plus the fillet: the pad limit does not move it.
- `zTip0` still uses the old nose height (`yNoseRef`) so no base changes its snout length.

### Snout front = a cone under the nose (`muz`, fields `rake`, `yRake`, `rakeSoft`, `tiltMax`)
`dF = z - zTip0 + rk (sqrt(x^2 + (y - yRake)^2 + rakeSoft^2) - rakeSoft) + (rc - rk) softplus(yRecede - y, 8)`,
`rc = max(recede, rk)`, `yRake` = estimated height of the nose's middle, `rakeSoft = 0.15 noseHeight`.
- **Rule 1: nothing exposed may face straight along +z except at the pole.** The surface tables are slices of
  constant z; a face square to z is degenerate (r jumps 10-20 mm between slices, the normals in `featured` flip:
  "scratches" / 180 degree folds). Hence the cone instead of the old flat front.
- **Rule 2: the bare snout's own frontmost point must lie under the nose.** On a big round tip (rTip large against
  the nose) the rounding `roundMax(d, dF, rTip)` puts that point at "latitude" atan(rk) on the dome, while the nose
  sits at latitude = tilt: with a small nose it was left bare below the nose (realistic rabbit: a z-slice shaped like
  a keyhole, 171 degree fold). So: `noseHalf = noseHeight/2 - fillet`, `cover = asin(min(1, 0.55 noseHalf / rTip))`,
  `tiltMax = atan(RAKE_GRIP * RAKE_MAX) + cover` (RAKE_MAX 0.5, RAKE_GRIP 0.85), `tau = min(noseTilt, tiltMax)`,
  `rake = max(clamp(0.4 recede, 0.14, 0.22), tan(tau - cover) / RAKE_GRIP)`. `placeNose` starts from the same `tau`.
  Effect: tight corners (wolf, fox, husky, raccoon, base, deer) 0.22; round tips with small noses lean back more
  under the nose: rabbit 0.46 / 0.42 (realistic / toony), otter 0.39 / 0.34, cat 0.36 / 0.31, toony dragon 0.38,
  realistic bear 0.26, realistic ferret 0.24. A small nose on a big dome cannot tilt past `tiltMax` (rabbit about 34).
  Measured on all 24 in leg 2 (`work/dbg4_c.txt`): the bare peak lies at b/H = -0.60 .. -0.72 in the nose's frame.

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
    (LIP_SOFT 2.5), dip `-c (1 - rise/LIP_CREASE)^3` (LIP_CREASE 8), pad
    `amp * lerp(0.45, 1, toFront) * (1 - exp(-rise/LIP_RISE)) * (1 - (s/reach)^2)^2 * philtrum(x)` (LIP_RISE 6),
    `reach = lerp(rSide, rFront, toFront)`, philtrum `= 1 - 0.75 (1 - (x/wPhil)^2)^3`, `wPhil = clamp(0.45 xLobe, 3, 9)`;
  - `c = 0.7 + 0.07 amp`; `amp = lipPuff * 12 * min(1, xEnd/25)`, capped so the pads stay 2.5 mm behind the nose's
    front; noseMask = 0 inside gauge `1 + k/min(W,H)` (the outline), full `LIP_NOSE_CLEAR = 0.9` further out.
- Cost: no loop over segments (was 71 per point).

### Viewport mesh rows (`headRowV(j, nv)` in headGeometry.ts, used by `buildHeadMesh`)
Same 200 x 170 grid, but the rows are not evenly spaced in v: 0.42 x the even spacing for the first 30% of the rows
(nose, lips, muzzle: 1.1-2 mm instead of 2.6-4.5), a smoothstep ramp, 1.475 x from 60% of the rows on (plain back of
the head). The uv attribute is the true (u, v); every consumer only reads that attribute.

## State (end of leg 3)
Commits on wip/v2-c: f410d1a, 41db428, dacf0ff, 824e4f9, 12823ec, 14e7337 (legs 1-2), then this leg: 8613904 (pad
nose + lift levelling off), 5006de6 (width fits the tip, shallow plug), **ae7ddb9** (crown 0.6) = the last commit.
Tree clean, no debug files in the checkout, dev server never started.

**Full evaluation on ae7ddb9: `out/c/full3`** (log `out/c/full3.log`; 3.6 minutes). All 24 at the defaults:
- tilt 31.9-45.4 (median 39.5); share facing up 0.42-0.52; the nose is the frontmost thing on all 24.
- triangularity: deer 0.25, dragon 0.26 / 0.27, toony bear 0.29, realistic bear 0.33, otter 0.36, ferret 0.41,
  raccoon 0.42 / 0.44, base 0.44, fox 0.44 / 0.46, husky 0.48, wolf 0.50, cat 0.53 / 0.54, rabbit 0.54 / 0.56.
- nose area / (seen width x seen height): 0.95-1.32 (wolves 1.12 / 1.15, were 1.42 / 1.50; realistic fox 1.32 is
  the highest). Target <= 1.35: met on all 24.
- nose lead: **toony rabbit 1.3 (under 2)**, realistic rabbit 3.0, realistic dragon 3.2, toony cat 3.3, realistic cat
  4.3, dragon / otter 4.7-4.8, others 5.5-9.7 (wolves 9.4 / 9.7, were 13.2 / 13.7).
- lips off the line: p99 7.4-15.3, median 11.4 (target 12; over: toony cat 15.3, deer 13.2 / 13.9, realistic fox
  12.5, toony bear 12.25); max 15.5-66.3, median 19.9 (target 25; over: **realistic otter 66.3**, toony cat 39.5,
  bears 26.8 / 27.0, toony rabbit 26.6). Baseline: p99 10.5-39.8, max 17.4-177.
- lipPuff=1 (`full3/puff1`): p99 10.6-18.3 (median 15.7); max over 25: toony cat 39.2, realistic bear 37.7, toony
  base 26.6, realistic rabbit 25.0; lead >= 2 everywhere.
- build 92-134 ms (baseline 99-147), mesh 21-34 ms (23-37).
- Patterns (`full3/patdiff.txt`): auto-split pieces 78 -> 46 over all bases, but **more on four**: toony base 1 -> 2,
  toony ferret 2 -> 3, realistic dragon 2 -> 3, realistic ferret 0 -> 1. New warnings: realistic cat "Muzzle top
  (foam) 33% stretch", realistic rabbit "Muzzle top (foam) 38%", realistic dragon "Brow (fur) 18%" (was 16%) and
  "Brow - front front (foam) 18%". "Lower jaw: max stretch" is up on 13 bases (e.g. 0.027 -> 0.086: the lower lip's
  tuck): more than the 0.03 the brief allows without a reason. Worst stretch overall is down (e.g. 0.118 -> 0.095).

**check.sh on ae7ddb9: clean** (`out/c/work/check_leg3.log`): tsc clean, lint 15 warnings 0 errors, build OK,
**428 of 428 tests pass** (the two failures of leg 2, bear "Head top strip" and vision toony otter, are gone).

**Looked at this leg** (clay, app mesh, all on ae7ddb9 unless said): realistic wolf side + three-quarter
(`out/c/q13`, `out/c/q15`), and three of the four sheets of `out/c/full3/clay`:
- `sheet_1.png` (toony base, bear, cat, deer, dragon, ferret): base and ferret a shield on the corner over two smooth
  lobes (the ferret is close to the reference); bear broad and blunt; cat a small sharp triangle with a flat top over
  two big lobes; **deer** a wide egg-shaped pad, too tall to read as "wide and low" (lower `noseHeight` / rounder
  shape in the preset); **dragon** a wide low oval at the tip over a straight lip line (acceptable, could be smaller).
- `sheet_2.png` (toony fox, husky, otter, rabbit, raccoon, wolf): shields capping the corner, a clear band from
  above; otter a wide rounded triangle over broad lobes; rabbit a small triangle over two lobes with a deep centre.
- `sheet_4.png` (realistic fox, husky, otter, rabbit, raccoon, wolf): fox, husky, raccoon, wolf good. **Realistic
  otter: the 66 degree fold shows** as a crease on each front-side shoulder of the broad tip (three-quarter view,
  right of the nose; dark streaks in the top view). Realistic rabbit: fine but the lip line has the narrow pinched
  peak under the tiny nose. Realistic raccoon: the old faint radial streaks where the muzzle meets the face.
**Not looked at yet: `full3/clay/sheet_3.png`** (realistic base, bear, cat, deer, dragon, ferret; nothing has changed
shape since it was rendered) and `full3/curv`.

**Slider sweep (8 key bases, in `full3/sweep/sweep.txt`): 25 FAIL, 62 WARN of 440** (leg 2: 230 FAIL; baseline 13
FAIL, 292 WARN of 424). Three kinds:
1. *Nose area ratio 1.41-1.72* (13 lines): muzzleSlope=25 (ferret 1.65, wolf 1.63, base 1.72, realistic wolf 1.67,
   bear 1.59), muzzleWidth=60 (wolf 1.61, base 1.61, realistic wolf 1.62, bear 1.50), muzzleTaper=0.3 (wolf 1.41,
   realistic wolf 1.48), muzzleHeight=180 (ferret 1.51, base 1.45), and ferret muzzleVertical=30 (1.47). Looked at
   (`out/c/work/y_sheet.png`: wolf muzzleSlope=25, wolf muzzleWidth=60, ferret muzzleHeight=180; front, 3/4, side,
   top): each is one clean shield-shaped pad round the pole, on the corner, no horns. The rule compares the nose's
   true area with the box of its outline seen along its mean normal, and that grows when (a) the tip is upturned
   (muzzleSlope=25 raises the tip: the corner between bridge and front is acute, about 77 degrees, and the nose folds
   over it: it shows nearly full size from the front and from above), (b) the rim sits on steep flanks (narrow tip):
   the pad's wall there is a cut parallel to the nose's axis, as long as thickness / cos(angle between flank and
   axis). So these are explained, not broken; to bring them under 1.4 anyway see "Left to do" 4.
2. *The lip line crosses itself* (11 lines; the baseline had 9 of this kind): muzzleVertical=-110 (ferret, cat, base,
   rabbit: off-line max 179-180), muzzleVertical=30 (ferret, cat, rabbit, bear), muzzleLength=0 (cat, dragon, rabbit,
   bear). Picture of ferret muzzleVertical=30: `out/c/work/x_sheet.png` row 2 (the line loops under the nose).
3. *toony cat muzzleLength=0*: the frontmost point is not on the nose (lead -2.2); the baseline failed this too.
Fixed this leg: all of noseProtrusion=35, noseWidth=20 / 120, noseHeight=90, muzzleTipRound=0, toony base
muzzleLength=0.

## Left to do, in order
1. **Look at the last six bases** (`full3/clay/sheet_3.png`; then `full3/curv`) and fix what shows at the defaults.
   Known:
   - realistic otter: a 66 degree fold between column neighbours at row j=39, i=141 / 57, pos (+-42.6, -38.1, 174.7),
     23.6 mm above the lip line, lip displacement only 0.57 there (`work/dbg5_otter.txt`): not the lips. It is on the
     front-side shoulders of the broad tip (muzzle 150 wide, rake 0.39): suspect the cone of the snout front meeting
     the tip's rounding, or the whisker pad. Render `WHO=realistic:otter SHADE=curv MESH=fine`, try `lipPuff 0`.
   - toony rabbit: nose lead 1.3 mm (find what comes that close: `_dbg5` shows its worst pairs at x = +-25, 18 mm
     above the line, in the whisker pads). More `noseProtrusion` for rabbit and cat is the likely answer (their pads
     are also capped by the small lead).
   - wolves, three-quarter view: faint short streaks on the snout front just under the nose's lower side edge
     (`out/c/q15/clay/realistic_wolf_q34.png` around x 250-270, y 262); they were there before the pad too.
   - old: toony cat 39.5 (crease where the muzzle meets the face, z about 143, x about +-50), bears 27 (a row crease
     at the end of the short mouth), toony ferret 24.5.
2. **Presets + `toonify`** per species (the heart of this attempt): nose shape / tilt / size / protrusion and mouth
   values so each base looks right as it loads. Known wishes: bear and deer wider at the top than now reads (0.25-
   0.33), dragon a small snout tip only, realistic rabbit a clearer "Y", wolves' upper lip a little flat, cat and
   rabbit more protrusion. `toonify` still multiplies noseWidth / noseHeight by 1.12 and leaves noseShape alone.
3. **Patterns**: the four bases with one more auto-split piece than the baseline (toony base, toony ferret, realistic
   dragon, realistic ferret), the new foam warnings ("Muzzle top" on realistic cat / rabbit: the foam panel over
   the nose corner, see `regions.ts`), and "Lower jaw" stretch up by 0.04-0.06 (the tuck under the lip line: make it
   shallower or say why).
4. **Sweep to 0 FAIL or explained** (rerun: `SWEEP=1 OUT=... npx vitest run tests/_clay.test.ts`, 2.3 minutes):
   - area ratio: ideas, cheapest first: thin the rim more where the snout falls away fast at the rim (raise the
     crown with `q W`, which `placeNose` already has: `q W` is 0 .. 0.24 at the defaults, 0.4 on narrow tips); let the
     tilt follow an upturned snout less (for muzzleSlope > 0 the measured tilt reaches 55); otherwise keep the
     explanation above.
   - the crossing lip line at muzzleVertical=-110 / 30 and muzzleLength=0 (`buildLip`: the front curve's peak under
     the nose, or the side trace near the corner; start from the ferret muzzleVertical=30 picture);
   - toony cat muzzleLength=0 (pole off the nose).
   - Then the mouth sliders' extremes and lip puff 1 (bear 37.7, toony cat 39.2 at lipPuff=1).
5. **The app** (port 5203; never started so far): Fur colours zoomed Front / three-quarter / Side / Top, Fluffy fur,
   at least Toony Ferret, Wolf, Cat, Rabbit, Dragon and Realistic Wolf, one base with a moving jaw.
6. **Tests for the new behaviour** (none written yet): nose is a rounded triangle (triangularity by `noseShape`), on
   the top-front edge (tilt, share facing up), outline matches the bulge and encloses the pole, the bare snout's
   frontmost point under the nose on all 24, the nose is a pad (area ratio <= 1.35, lead) and no wider than the tip
   carries, lips smooth, slider extremes valid, `headRowV` monotone from 0 to 1 and finer at the front. **README**
   (Tilt slider, nose on the top-front edge, Protrusion levels off on a small nose).
7. Final `eval.sh` (full) and `check.sh` on the last commit; stop the dev server; no `tests/_*` committed.

## Tried and dropped
- Lip crease as a separate groove `(1 - (s/w)^2)^3` above the line, w = 3.5 / 4.5 / 5.5 mm: its wall has a ledge
  2-5 mm above the line; off-line p99 14.5-17.4, max 29-31 whatever w. Replaced by the single climb.
- Rake rule with `cover` from 0.65 noseHalf and no grip factor: the rabbit's exposed tip still leaned only 6.5 degrees.
- Row warp 0.45 x for 20% of the rows (ramp to 45%): too little for long muzzles (rows 3-4 mm on the wolf's lips).
- Nose as the plain dome over the chord (legs 1-2): on a sharp corner the dome has to clear the corner, which sits
  near its top end, so it became a bulb (D / H about 1.2, lead 13 mm, area ratio 1.5). Replaced by the pad limit.
- Thinking about shearing the dome toward the corner: it would overhang the bridge (a second lump in a z-slice).
- NOSE_CROWN 0.3: a slab with rounded edges; 0.6 reads as a cushion and has less wall (area ratio -0.05 .. -0.1).

## Lessons
- `tsc`: use `npx tsc -p tsconfig.app.json --noEmit` (plain `tsc -p .` checks nothing).
- The clay tool's metrics are always measured on the app mesh (MESH=fine only changes the picture). The lip
  dihedral metric is per triangle pair (including each quad's own diagonal), so quads that are long along z and
  sheared against the lip line show 30+ degrees where the profile itself turns 16 per column.
- The sweep's nose-area rule (area / (seen w x seen h) in 0.35..1.4): the mean normal of the nose region depends
  only on its outline, so the ratio measures how far the nose's surface turns away from that one direction: walls
  and folds over a corner count in full. Keep an eye on it whenever the nose changes; `metrics.json` has
  `noseAreaMm2`, `noseWidthSeen`, `noseHeightSeen`.
- `muzzleSlope` > 0 raises the tip (`ycTip = ycm + tan(slope) muzLen`); it is a shear, the front stays as it is.
- The full `eval.sh` takes 3.6 minutes, `check.sh` 2.7, the sweep alone 2.3; the sweep in `eval.sh` covers the 8 key
  bases (440 builds), not all 24.
- Shell: a removal with a variable in its path (`rm -rf $O/$1`) is refused by the harness and the whole command
  with it: write to fresh directory names instead, or remove by a literal path.
- Debug listers are kept in `out/c/work/` (copy into `client/tests/`, run with
  `OUT=/abs/file.txt WHO=toony:cat npx vitest run tests/_dbgN.test.ts`, remove again, never commit):
  `_dbg2` worst lip-zone quads; `_dbg3` hull / point / lip / bump along rows (`JS=45,45 IS=150,168`); `_dbg4` one
  line per base: rTip, rake, where the bare snout's frontmost point lies in the nose's frame (b/H), smallest lean
  of the exposed tip; `_dbg5` the official triangle-level metric with the worst pairs located (`TOP=8`); `_dbg6` one
  line per base: the nose solid (W, H, D, cap, tilt, tiltMax, rTip) and how far the snout has fallen away at the
  nose's rim (`PARAMSETS='[{"muzzleWidth":60},{"muzzleSlope":25}]'` runs several settings).
- `frontLocate` gives hull parameters (it marches the field); `sideLocate` uses the displaced surface.
- `lipPuff = 0` switches the whole lip displacement off (`lipShape = null`): handy to tell lip problems from snout ones.

## Leg 4, interim (to be folded into State at the end of the leg)
- 9e11843: boxy snout cross-section, inside blend `-(qx qy)/hypot(qx, qy)` instead of `min(max(qx, qy), 0)`: the realistic
  otter's 66 degree fold is gone (off-line max 66.3 -> 20.9). Cause: the diagonal crease of the rounded-box distance
  inside the corner, carried onto the front shoulders by the tip rounding (rTip 30 > corner radius 20), then opened
  up by the 4-5 mm of whisker pad + lip displacement along normals that jump across it.
- d43c5ca: presets (bear 64x40 shape 0.42 lipCurve 6 lipPuff 0.42; cat protrusion 9 shape 0.92 lipWidth 1.15; deer
  52x28 shape 0.32 philtrum 6 lipCurve 5.5 lipPuff 0.38; dragon 34x17 protrusion 3 shape 0.3; ferret shape 0.62; fox
  0.75; otter 0.48 lipWidth 1.15; rabbit protrusion 10 shape 1 philtrum 6 lipWidth 1.15) and the lip pad cap now
  counts the whisker pad bump (toony rabbit lead 1.3 -> 3.2). lipWidth 1.45 on the rabbit / 1.3 on the toony cat
  made the lip line zigzag at its ends (out/c/full4/clay/sheet_2.png): keep lipWidth <= 1.15 on short muzzles.
- Evidence: out/c/full4 (before the lipWidth / cap fix), out/c/l4r1/sheet_1.png (rabbits, cats, toony otter after).
- 0c90c99 (after the notes above were written, before the cut-off): the inside blend of the boxy snout is now a smooth
  max confined to a wedge round the diagonal (`kb = 0.25 (|qx| + |qy|)`), because the blend of 9e11843 changed the
  shoulders everywhere and the default base's fur "Cheek" piece got auto-split (tests/earStyles "puts the ear pile on
  the ear pieces" looks the piece up by that name and failed on d43c5ca; it passes on 0c90c99).
  But 0c90c99 made **toony bear throw** in `buildRegions` ("Infinite loop when passing sweep line over endpoints",
  the clipping library, in the union that folds slivers into a marking): `full6` has no clay metrics because of it.
- Leg 5 (this one), commit after 0c90c99: `regions.ts` guards that union and the difference before it (try all the
  slivers at once as before; if that throws, one at a time, leaving out the one that cannot be merged). All 24 build.
  **Full evaluation `out/c/full7`**: tilt 32.7-46 (median 40), tri 0.33-0.56, lead 2.8-9.7, off-line p99 7.8-14.4
  (median 11.2), off-line max 15.7-36.6 (median 18.3), sweep 27 FAIL / 61 WARN of 439, auto-split 78 -> 52 with more
  on toony base 1->2, toony ferret 2->3, realistic ferret 0->1, realistic rabbit 0->2; new warnings realistic cat /
  rabbit "Muzzle top (foam)" 41% / 36%, realistic dragon "Brow (fur)" 17% (was 16%).
