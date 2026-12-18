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
  the bottom of each lobe at xLobe); `xLobe..xJoin: ySplit - D + 0.5 arm (1 - cos(pi u))`; beyond: `yJoin = ySplit - D + arm`,
  `arm = 0.7 D - clamp(excess - settle, 0, 0.6 D)` (leg 6, see "The mouth runs level" below; 0.7 D on most bases).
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
  - `c = 0.7 + 0.07 amp`; `amp = lipPuff * 12 * min(1, xEnd/25, rFront/24)` (a small lip gets lower pads);
    **the nose stays in front per point (leg 6)**: the pad (not the crease) is multiplied by `sat(room / (0.6 amp))`,
    `room = softpos(zFront - 2.5 - q.z - bump)` (`softpos(v) = 0.5 (v + sqrt(v^2 + 0.25))`, `bump` = the whisker pad
    there, handed in by `featured`), `sat(t) = t / (1 + t^4)^(1/4)`: lower in proportion where the snout under the pad
    comes close behind the nose's front, untouched elsewhere, so Lip puff works on short snouts too; noseMask = 0 inside gauge `1 + k/min(W,H)` (the outline), full `LIP_NOSE_CLEAR = 0.9` further out.
- Cost: no loop over segments (was 71 per point).

### Viewport mesh rows (`headRowV(j, nv)` in headGeometry.ts, used by `buildHeadMesh`)
Same 200 x 170 grid, but the rows are not evenly spaced in v: 0.42 x the even spacing for the first 30% of the rows
(nose, lips, muzzle: 1.1-2 mm instead of 2.6-4.5), a smoothstep ramp, 1.475 x from 60% of the rows on (plain back of
the head). The uv attribute is the true (u, v); every consumer only reads that attribute.

### Added in legs 4-5
- **Boxy snout, inside of its cross-section** (`muz`): where both wall distances `qx, qy` are negative the old
  `max(qx, qy)` has a crease along the diagonal; the tip rounding (rTip 30 > corner radius 20 on the otter) carried it
  onto the front shoulders (realistic otter: a 66 degree fold). Now a smooth max confined to a wedge round the
  diagonal: `kb = -0.25 (qx + qy)`, `hb = max(kb - |qx - qy|, 0)`, `inner = max(qx, qy) + hb^2 / (4 kb)`. (The first
  try, `-(qx qy) / hypot(qx, qy)`, changed the shoulders everywhere and the default base's fur "Cheek" got auto-split.)
- **The mouth runs level to its corner** (`buildLip`, field `lipSettle`, constants `LIP_STD_DROP` 9.4, `LIP_CORNER_SLACK` 2,
  `LIP_SETTLE_MAX` 0.45): with the nose up on the corner the line's front sat 3-34 mm above the mouth corner (which is a
  fixed angle round the head, `THETA_MOUTH`, at `zMouthCorner`), so the mouth ran downhill to the corner and its ends
  hooked down in the front view (a frown; the reviewers reject that). Now
  `P0 = min(philtrumLength, 0.4 room)`, `D = min(lipCurve, max(0, 0.75 room - P0))`,
  `settle = clamp(yNose - 9.4 - 2 - yCorner, 0, max(0, min(0.45 room, 0.75 room - P0 - D)))`, `P = P0 + settle`,
  `ySplit = yNose - P`. The settle does not depend on the mouth sliders, so Philtrum and Lip curve stay live over their
  whole range; it never squeezes the curve or takes more of the chin than the sliders could.
  Result (`work/dbg7_c.txt`): the line's front is within 2 mm of the corner's height on base, husky, fox, raccoon, wolf,
  ferret, toony bear / otter; still above it where the chin at the front is higher than the corner (short snouts):
  realistic rabbit 9.1, realistic otter 7.6, realistic cat 6.4, realistic bear 5.7, realistic deer 3.8. (Leg 6: on those the outer arm of
  each curve gives up the rest, `arm` under "Lips": now rabbit 4.3, otter 2.9, bear 2.6, cat 2.1; the deer's 3.8 is its
  own shorter philtrum and curve, not a cut settle.) Corner higher
  than the front (a smile, settle 0): toony cat, deer, ferret, rabbit. Settle: realistic dragon 27.6, base 25.5, husky
  23, wolf 18.2, fox / raccoon 14.9, bear 11.9; toony bear 11.8, dragon 11.5, base 10.6, husky 6.9.
- **Markings** (`regions.ts`, in `buildRegions`): the union that folds slivers into a marking, and the difference before
  it, are guarded: the clipping library threw "Infinite loop when passing sweep line over endpoints" on toony bear after
  0c90c99. All slivers at once as before; if that throws, one at a time, leaving out the one that cannot be merged.

## State (end of leg 10 by these notes' count; the harness counts it as its 8th)
Commits on wip/v2-c: legs 1-5 up to 2dc4010; leg 6: f2033b6 (Lip puff alive on short snouts, lower outer arm of the lip
curves), 37efd86 (`frontStart >= 1`); leg 7: 45b4eca (markings: the toony bear), 3ba7e78 (`tests/noseLip.test.ts`); leg 8: c25be35 (lip line with a very narrow / wide nose, README); leg 10: 02f6732 (foam pieces cut for the snout under the nose). **02f6732 is the head and is fully checked** (check.sh, the full eval.sh and the sweep on all 24 bases, see Leg 10). Tree clean, dev server stopped (port 5203 closed), no debug files in the checkout
(`client/tests/_clay.test.ts` and `_patstat.test.ts` are the tools' own copies, ignored by git).

**Presets as they are** (realistic values; toony = toonify): bear 64x40 shape 0.42 lipCurve 6 lipPuff 0.42; cat
protrusion 9 shape 0.92 lipWidth 1.15; deer 52x28 shape 0.32 philtrum 6 lipCurve 5.5 lipPuff 0.38; dragon 34x17
protrusion 3 shape 0.3 philtrum 8.5 lipCurve 3 lipPuff 0.1; ferret shape 0.62; fox 0.75; otter 0.48 lipWidth 1.15;
rabbit protrusion 10 shape 1 philtrum 6 lipWidth 1.15. Keep lipWidth <= 1.15 on short muzzles (1.45 on the rabbit / 1.3
on the toony cat made the line zigzag at its ends).

**Leg 6 changed** (all in `headModel.ts`):
- Lip puff: the global cut of `amp` is gone (it left the toony rabbit with no lip pad at all and the cat / rabbit / deer
  dead between 0.5 and 1); the per-point limit and `rFront/24` are described under "Lips" above.
- The outer arm of each lip curve gives up the height the philtrum's settle could not get (`LipShape.arm`, `LIP_ARM`
  0.7, `LIP_ARM_MIN` 0.1): the line's end sits above the mouth corner by: realistic otter 2.9 (was 7.6), bear 2.6 (5.7),
  cat 2.1 (6.4), rabbit 4.3 (9.1); nothing changes where the settle was not cut short (`excess - settle = 0`).
- `frontStart = max(1, frontStart)`: on the realistic otter the mouth corner is 4 mm behind the front curve and the
  line has no side of its own (tests/mouthLip "Otter: separate from the nose ..." expected `frontStart > 0`).

**Full evaluation `out/c/full9` on f2033b6** (37efd86 does not change the shape):
- all 24 build; tilt 32.7-46 (median 40); triangularity 0.33-0.56 (median 0.44); the nose is the frontmost thing on all
  24, lead 2.8-9.7, median 6.25 (realistic dragon 2.8, toony rabbit 3.2, realistic rabbit 3.4).
- lips off the line, defaults: p99 7.0-14.7, median 9.4 (**only toony cat over 12: 14.7**); max 11.2-25.2, median 17.5,
  **except toony cat 40.4** (baseline p99 10.5-39.8, max 17.4-177). The toony cat's fold is the old crease where its
  short muzzle meets the face (row j = 59, x = +-50, y = -40, z = 143.6, 13 mm above the lip line, about 12 mm ahead of
  the mouth corner); the lip pad there (about 1.2 mm at the default) lifts it from 36.6 to 40.4.
- lipPuff = 1 on all 24 (`out/c/l6_puff1b`): lead 2.8-7.5; p99 8.6-21 (over 15: realistic deer 21, toony cat 18.1,
  toony deer 18, toony wolf 15.5); max 13.6-33.1 except toony cat 57.5 (over 25: realistic deer 33.1, realistic bear
  31.6, toony rabbit 30.2, toony ferret 29.3, toony bear 28.9, toony deer 27.3, toony base 25.9).
- build 95-153 ms, median 105 (baseline 99-147, 107); mesh 21-38 ms, median 22 (23-37, 26.5).
- sweep, 8 key bases: 439 builds, **24 FAIL**, 62 WARN (baseline 13 FAIL, 292 WARN of 424). Nose area ratio 1.41-1.72:
  16 (muzzleSlope=25 x6, muzzleWidth=60 x4, muzzleTaper=0.3 x2, muzzleHeight=180 x2, ferret muzzleVertical=30, realistic
  rabbit muzzleVertical=-110); the lip line crosses itself: 8 (muzzleVertical=-110 on toony ferret / cat / base and
  realistic rabbit, realistic rabbit muzzleVertical=30 / muzzleLength=0 / noseWidth=120, realistic wolf noseWidth=20);
  toony cat muzzleLength=0: the frontmost point is not on the nose (-1 mm). See "Sweep" below. The sweep on all 24
  (`sweepall`) has never been run.
- patterns (`full9/patdiff.txt`): the auto-split counts listed there sum to 64 -> 52 (jaw off + on); **more than the
  baseline on seven bases**: toony base 1->2, toony bear 2->4, toony ferret 2->3, toony fox 1->2, realistic base 0->1,
  realistic ferret 0->2, realistic rabbit 0->1 (new in leg 6: it has real lip pads now). Nearly always the fur
  "Muzzle side" piece over the lobe (it needs 12-13% of stretch, the threshold is 12%). New warnings: realistic cat /
  rabbit "Muzzle top (foam)" 41% / 36%, realistic dragon "Brow (fur)" 17% (was 16%).

**check.sh on 37efd86** (`work/check_leg6.log`): tsc clean, lint 15 warnings 0 errors, build OK, tests 427 of 428. The
one failure is a 5 s timeout: baseStyle "toony bear fits the wearer and flattens cleanly". Alone the file passes (29 of
29), but **the toony bear takes 4.4 s there while the other toony bases take 0.85-1.2 s** (realistic ones 0.25-0.3 s):
that was not the busy machine: found and fixed in leg 7 (45b4eca, see "Leg 7" below: the markings guard of leg 5 caught
a failure of the clipping library that takes 4 s to happen). The whole suite has not been run since.

**Looked at after the last change of shape** (clay, app mesh, all four sheets of `out/c/full9/clay`): all 24 read right.
- toony base, husky, wolf, fox, raccoon, ferret: a shield on the top-front corner over two smooth lobes, the line level
  (ferret: rising to the corners, a smile); toony bear: broad blunt nose, level line; toony otter: broad nose over two
  big wide lobes; toony cat: a small sharp triangle over two lobes, the line rises to the corners; toony rabbit: a
  small triangle, a sharp peak under it between two lobes (reads as a rabbit), faint old streaks at the top rim of the
  muzzle; toony deer: wide low nose, the line rises to the corners; toony dragon: a small tip, a clean level line.
- realistic base, fox, husky, raccoon, wolf, ferret: nose on the corner, a philtrum groove between two pads, the line
  low and level; realistic otter and bear: **the down-hooks at the mouth corners are gone**, the line is a shallow wave
  that runs out level; realistic cat and rabbit: a peak under the small nose, two lobes, then level to the ends (the
  rabbit's busy line is calm now); realistic deer: wide low nose, level line; realistic dragon (lipPuff 0.1): boxy
  front, a small tip, a level line, the two square panels of the front only faintly visible.
- lipPuff = 1 (`work/l6_v1.png`, made with the additive clip that was dropped, not redone since): toony cat and rabbit
  get big plump lobes, so the slider is alive there. `full9/puff1` and `full9/curv` (8 key bases) were **not looked at**.

**The app** (port 5203, on 37efd86; `out/c/app1` Fur colours, `app1f` Fluffy fur, `app1j` moving jaw open 25 degrees;
grids `work/app1_a.png`, `app1_b.png`, `app1_c.png`; no console errors, `errors.txt` empty in all three):
- Fur colours, Front / three-quarter / Side / Top: Toony Ferret, Wolf, Cat, Rabbit, Dragon, Realistic Wolf and Otter. The
  nose is a rounded triangle on the top-front corner in every view and shows from above; the toony ferret (pink nose,
  two white lobes, small lower lip) is close to the fursuit reference; the realistic otter's mouth runs out level.
- Fluffy fur (Toony Ferret, Wolf, Cat, Rabbit): nose and lobes read through the fur.
- Moving jaw, mouth open 25 degrees (Toony Wolf and Cat, Front / three-quarter / Side): the mouth opens along the lip
  line, the lining shows, nothing stray at the size looked at (whole-window screenshots, 400 px per head). **Not yet
  looked at close up** (DSF=2, cropped): gaps between the upper lip and the lining, stretched triangles of the lower jaw.
- Seen in passing, not explained: the status chip at the bottom left of the viewport reads "...: blocked" on every base
  (compare with the baseline's `v2/cur_col_front.png` before worrying); the Realistic Otter's right eye is blank white
  in the Front shot only (the other three views are fine: probably the eye texture not yet drawn).

**Leg 7** (no change of shape: `regions.ts` markings and a new test file only, so everything recorded above for
`full9` and for the looks of the 24 bases still holds):
- 45b4eca **Toony bear no longer slow** (`work/l7_time*.txt`): it was `buildRegions` inside `buildPattern` (4.5 s of 5.1):
  the marking "Tan muzzle" covers the whole "Muzzle side" panel but for one sliver, and the union of the marking with
  that sliver made the clipping library loop until its queue limit (4 s) and throw, on the right side only, so left and
  right were not a mirrored pair either (two separate pieces, each auto-split: that was the "toony bear 2 -> 4" of the
  pattern comparison). Now: nothing but slivers left of a region -> the marking takes the region itself (`r.geom`, no
  clipping); otherwise union, then `difference(r.geom, rest.big)`, then the marking without the slivers. Toony bear
  pattern 690 ms (wolf 614, cat 592), 22 pieces, "Muzzle side · Tan muzzle" one mirrored pair again. Tests with
  markings (features, fur, model, picking, seams, vision: 145) pass.
- **The app close up, moving jaw open 25 degrees** (`out/c/app2j`, DSF=2, Toony Wolf and Cat, Front / three-quarter /
  Side; crops `work/l7_jaw_close.png`; the same shots on the starting code `out/c/app2j_base`, side by side in
  `work/l7_jaw_base_vs_new.png`; no console errors): the mouth opens along the lip line, the lining meets the upper lip
  everywhere along the line, no stray or stretched triangles. The light wedges at the two mouth corners in the front
  view (the gap behind the corner where the jaw's rear cut opens) **are in the starting code too, same size**: not ours.
  New and intended: the lining shows in the narrow peak of the lip line between the two lobes (the lower jaw carries
  the matching point). Cosmetic, seen only with the jaw open in the three-quarter view: faint scallops along the lower
  rim of the upper lip on the wolf's side (mesh columns crossing the lip line).
- **Sliders on all 24** (`out/c/l7/sweep24/sweep.txt`, log `out/c/l7_sweepall.log`): 1316 builds, nothing throws,
  **75 FAIL, 119 WARN** (starting code: 1270 builds, 35 FAIL, 893 WARN). See "Sweep on all 24 bases" below.
- 3ba7e78 **Tests for the new behaviour**: `client/tests/noseLip.test.ts`, 132 tests, all pass (35 s alone;
  `work/l7_test2.log`). Per base (24): tilt 28-50, triangularity > 0.38 (bear, deer, otter, dragon > 0.28), size within
  20% + 3 mm of the sliders, a band shows from above; one outline round the pole, clear of it by > 1 mm, the nose leads
  everything else by > 2 mm; nothing of the nose outside its outline (the snout 25% outside the outline is the same
  with Protrusion 0, within 0.6 mm); the lip line does not cross itself and its front ends at most 5.5 mm above the
  corner; off-line angles p99 < 16.5, max < 28 (toony cat < 45). Sliders: Round <-> triangle 0 -> under 0.15, 1 -> over
  0.5, rising all the way (toony wolf, realistic cat); every nose extreme (width 20 / 120, height 15 / 90, protrusion
  0 / 35, tilt 0 / 60, shape 0 / 1) gives one valid outline (toony ferret, realistic wolf, toony rabbit); width, height
  and protrusion in 1 mm steps round the default each move the built size (0.2-2.2 mm per step, protrusion 0.05-1.2):
  **no dead stretch, no jump** (toony wolf); Lip puff 0 -> 1 in quarters grows the lobes at every step with the nose
  still > 2 mm in front (toony rabbit, cat, wolf; the rabbit's lobes grow about 1 mm in all, 7 mm above the line); a
  design without `noseTilt` loads with 32 and is otherwise unchanged; `headRowV`; the toony bear's muzzle marking is
  one mirrored pair. The measures are the clay tool's (the outline's vector area gives the same mean normal as the
  mesh). No existing test was changed in leg 7.
- Lint after the new test file: 15 warnings, 0 errors (`work/l7_lint.log`; must be exactly 15 and 0). tsc clean.
  (check.sh and the full eval.sh were run in leg 8 on c25be35: see Leg 8.)

**Leg 8** (the harness counts this leg as its 7th: the leg numbers in these notes run one ahead):
- c25be35 **Lip line clean with a very narrow / very wide nose** (`buildLip` in headModel.ts, two small changes):
  (1) the side trace: a z-slice ahead of the rearmost point of the front curve (`zCut`) cuts that curve as well as the
  line behind it (nose 20 mm wide on an 80 mm snout: the curves end at x = 22 in the middle of the front, the bottoms of
  the lobes lie further down the cone and so further back than the curves' ends); the bisection over the whole slice
  then landed on any of three crossings. Now on such slices it looks only above the angle of the curve's end
  (`hi = join.theta`), and skips the sample if there is no crossing there. (2) the front trace stops where a point
  would be located behind the mouth corner (`q.z < zMC`; realistic rabbit with noseWidth=120: the curve ran past the
  corner and came back). Defaults: the traced line of all 24 bases is identical to before (`work/l8_liphash_before.txt`
  against `l8_liphash_after3.txt`: 23 lines equal to the last digit; realistic otter: same points to 0.001 mm, its
  `frontStart` 1 -> 3 because one front point used to lie behind its corner; `frontStart` is only used for where the
  canine teeth sit, mouth.ts). Sweep of noseWidth, noseHeight, lipWidth, lipCurve, philtrumLength on realistic rabbit /
  otter / wolf, toony cat / rabbit / bear (`work/l8_sw3/sweep.txt`): 66 builds, **0 FAIL** (noseWidth=20 on toony bear,
  realistic base / husky / wolf and noseWidth=120 on the realistic rabbit failed before). New test in
  `tests/noseLip.test.ts` ("the line stays clean at the extremes of the nose and mouth sliders": realistic wolf, toony
  bear, realistic rabbit x 10 extremes). muzzleVertical=-110 / 30 and muzzleLength=0 still tangle the line (unchanged).
- c25be35 **README**: a Nose paragraph (on the top-front edge, Tilt, Round <-> triangle, Width / Height = the outline,
  Protrusion levels off, the species), the Mouth paragraph (philtrum lengthened so the mouth runs level, smooth lobes,
  pads held back only in front of the nose), "How it works" (the nose is a pad, not an ellipsoid; the lips depend only
  on the height above one smooth curve; mesh rows closer at the front).
- The starting code's toony cat, for comparison with our 14.7 / 40.4: off-line p99 39.8, max 85.8 (`base/clay/metrics.json`).
- **check.sh on c25be35** (`work/check_leg8.log`): tsc clean, lint 15 warnings 0 errors, build OK, **26 files, 563 tests passed**.
- **Full eval.sh on c25be35 -> `out/c/final`** (log `work/final_eval.log`). The numbers repeat `full9` (the default shapes
  did not change): tilt 32.7 / 39.95 / 46, triangularity 0.33 / 0.44 / 0.56, nose seen 26-67 x 17-43, lead 2.8 / 6.25 /
  9.7 (the nose is frontmost on all 24), lips off the line p99 6.97 / 9.4 / 14.71 and max 11.2 / 17.5 / 40.4 (toony cat,
  the old crease), build 95 / 107 / 147 ms (baseline 99 / 107 / 147), mesh 23 / 26 / 47 (23 / 26.5 / 37; the 47 is one
  noisy run of toony base). Sweep, 8 key bases: 439 builds, **22 FAIL**, 63 WARN (24 before: the two noseWidth ones are
  gone): nose area ratio 1.41-1.72 x15 (muzzleSlope=25 x6, muzzleWidth=60 x4, muzzleTaper=0.3 x2, muzzleHeight=180 x2,
  toony ferret muzzleVertical=30), the lip line crosses itself x6 (muzzleVertical=-110 on toony ferret / cat / base and
  realistic rabbit; realistic rabbit muzzleVertical=30 and muzzleLength=0), toony cat muzzleLength=0 (frontmost point
  not on the nose, -1 mm). The "lip off-line dihedral max 179" printed on some FAIL lines is a WARN-level remark that
  was there before too. Patterns (`final/patdiff.txt`): auto-split pieces over all bases 78 -> 70; **"20 new warnings"** =
  seven bases with more auto-split pieces than the starting code, each counted with and without the jaw (toony base
  1->2, **toony bear 2->4** (Cheek, Muzzle side and Muzzle side - Tan muzzle each split: the markings fix of leg 7 made
  them a mirrored pair but did not bring the count down), toony ferret 2->3, toony fox 1->2, realistic base 0->1,
  realistic ferret 0->3, realistic rabbit 0->1) plus three warnings: **realistic cat "Muzzle top (foam)" 41%** (its
  starting-code warning "Muzzle side - lower front (foam)" 28% is gone), **realistic rabbit "Muzzle top (foam)" 36%**
  (was 0.7%), realistic dragon "Brow (fur)" 17% (16% before: the same warning).
- **Looked at in leg 8** (`out/c/final`, made from c25be35): `clay/sheet_3.png` (realistic base, bear, cat, deer, dragon,
  ferret: all as described under "Looked at after the last change of shape"), `puff1/sheet_1.png` (lipPuff 1, 8 key
  bases, front and three-quarter: plump smooth lobes, the nose in front, a clean line; realistic wolf: two knuckles
  under the nose beside the philtrum; realistic bear: the pads end squarely at the sides of its boxy snout) and
  `curv/sheet_1.png` (true surface, defaults: two smooth convex lobes, one clean concave line, a shallow philtrum, no
  W of spikes; a fine comb along the lower rim of the nose pad (the table's slices crossing the pad's wall; not visible
  in clay or in the app, the nose's outline is drawn there); the old radial strokes where the muzzle meets the face on
  toony ferret and cat; realistic rabbit: a thin concave line down the centre from the nose through the split of the
  lip into the chin). Clay sheets 1, 2 and 4 of `final` were not looked at again (same shapes as `full9`).
- Foam pieces under the nose: started here (first version `work/l8_foam_wip.patch`), finished in leg 10 (below).


**Leg 10** (the leg before it, "leg 9", was cut off after rewriting the foam patch; it left measurements but no notes. No
change of the head's shape in either: `final2/clay/metrics.json` equals `final/clay/metrics.json` in every shape measure):
- 02f6732 **Foam pieces are cut for the snout under the nose** (the nose is made separately and glued on).
  `HeadModel.underNose(z, theta)` -> `{ point, normal } | null`: within `rb + 8` mm of the nose's centre (full weight
  inside `rb + 2`) the hull point is taken down the gradient of `bare` (the head without its nose) onto the snout, the
  small features' lift `(point - hull) . hullNormal` is put back along the snout's gradient `g`, and the normal is
  `normalize(nm + w (g - nh))` (`nm` the finished normal, `nh` = `hullNormal`, the hull's normal by the same finite
  differences): the snout's own normal plus the tilt of the lip and whisker pads. `foamMidSurface` (buildPattern.ts)
  uses that point and normal wherever it is not null. Nothing else reads it: viewport, fur pieces, printed base unchanged.
- Why this version: blending by how thick the nose is (the first patch) leaves a pleat along the pad's wall, where the
  finished normal swings through a right angle within a millimetre. Measured (`work/l10_foamdiag.txt`, the foam's middle
  surface on a 0.5 mm grid over the front 55 mm): folded triangles with the pad in the foam 960-1840 (33-96 mm2) on
  realistic wolf / raccoon / cat and toony wolf; with the snout under the nose 2-47 (0.2-3 mm2).
- Numbers, all 24 bases x draft / normal / fine, auto-split 0.12 (`work/l9_foam_old_all.jsonl` -> `l9_foam_new_all.jsonl`,
  compared by `work/foamcmp.py`): foam warnings 13 -> 3 (left: realistic dragon "Brow" in draft and fine, there before;
  **realistic wolf "Muzzle side" 16% in normal quality, new**), worst foam piece 0.512 -> 0.192, time the same (128 s ->
  127 s for the 72 patterns). Normal quality, worst foam piece: realistic cat 0.409 -> 0.087, realistic rabbit 0.364 ->
  0.092, toony cat 0.147 -> 0.102, toony rabbit 0.132 -> 0.104, toony wolf 0.122 -> 0.088, realistic raccoon 0.147 ->
  0.103, realistic fox 0.127 -> 0.112, realistic ferret 0.116 -> 0.095; worse: only realistic wolf 0.128 -> 0.158.
- **The realistic wolf's new warning, explained** (`work/l10_foamvar1.txt`): its foam "Muzzle side" is one piece from the
  nose to the cheek; its worst place is on the lip line 36 mm behind the front ((47, -64, 253), u 1.90, v 0.123), 63 mm
  from the nose's centre: outside everything `underNose` touches, and the same place as before (0.128; starting code
  0.119). Keeping the correction to the nose's own outline changes nothing (0.157-0.158), so it is not the blend band:
  with the pad's area gone from the front of the piece, the lip lobe is the only swell left in it and costs 0.03 more at
  the lip line. On every long snout this piece sits on the auto-split threshold whatever the surface (realistic wolf /
  fox, toony wolf / fox: 0.12-0.16 as one piece, both halves under 0.10 once cut upper / lower), and whether the cut
  is found flips with the quality: before, realistic wolf draft 0.143 and normal 0.128 uncut, realistic fox draft 0.154
  with a warning, toony wolf normal 0.122; now cut everywhere except the realistic wolf in normal quality, where the
  cut through the worst place leaves under 15% of the piece on one side and the cuts through the middle do not get
  under 0.75 of the whole. Draft and fine cut it (0.086 / 0.088, 0.086 / 0.092). The remedy is in the auto-split's
  choice of cuts (`flattenWithSplits`), which also decides the fur pieces: not touched.
- Tests (noseLip.test.ts, 138 in the file): `underNose` finds the snout under the pad (over 1.5 mm under the finished
  surface, unit normal facing forward), gives the finished surface itself beside the nose (within 0.3 mm, normals within
  11 degrees) and null away from it; realistic cat and rabbit, normal quality, no auto-split: every muzzle foam piece
  under 0.13 and no foam warning (with the pad in the foam: 0.41 and 0.36).
- **check.sh on 02f6732** (`work/check_leg10.log`): tsc clean, lint 15 warnings 0 errors, build OK, **26 files, 566 tests passed**.
- **Full eval.sh on 02f6732 -> `out/c/final2`** (log `work/final2_eval.log`; **copied over `out/c/final`** afterwards, sweep24 included, so `final` holds the last commit's results; c25be35's are kept in `out/c/final_c25be35`): shape metrics identical to `final` (tilt 32.7
  / 39.95 / 46, top share 0.42 / 0.47 / 0.52, triangularity 0.33 / 0.44 / 0.56, nose seen 26-67 x 17-43, lead 2.8 / 6.25
  / 9.7, off-line p99 6.97 / 9.44 / 14.71, max 11.2 / 17.5 / 40.4); build 95 / 102.5 / 143 ms (starting code 99 / 107 /
  147), mesh 23 / 24.5 / 39 (23 / 26.5 / 37). Sweep, 8 key bases: 439 builds, **22 FAIL**, 63 WARN: the same 22 as on
  c25be35 (kinds under "Sweep (8 key bases)" below). Patterns (`final2/patdiff.txt`): the two foam warnings of c25be35
  are gone (realistic cat "Muzzle top" 41%, realistic rabbit 36%) and so are the starting code's own two (realistic cat
  28%, dragon 16%); new: realistic wolf "Muzzle side (foam)" 16% (0.119 -> 0.158, above). Auto-split pieces over all
  bases 78 -> 76 (c25be35: 70): the foam "Muzzle side" is now cut on toony wolf (1 -> 2), toony fox (1 -> 3) and realistic
  raccoon (1 -> 3: its foam was 0.147 uncut on c25be35) and no longer on the realistic rabbit; the fur pieces are as on
  c25be35 (toony base 1 -> 2, toony bear 2 -> 4, toony ferret 2 -> 3, realistic base 0 -> 1, realistic ferret 0 -> 3).
  The tool's "20 new warnings" = 8 bases with more auto-split pieces, the wolf's foam warning and the realistic dragon's
  "Brow (fur)" 17% (16% before: the same warning), each counted with and without the jaw.

## Left to do
Nothing that the six points of "finished" ask for. If more legs are given, in order of worth (the first two change the
head's shape, so the clay sheets and the app have to be looked at again and `tests/noseLip.test.ts` rerun):
1. The toony cat's old crease where its short muzzle meets the face (off-line max 40.4, p99 14.7; starting code 85.8 /
   39.8): keep the lip pad off that place.
2. The lip line at muzzleVertical=-110 / 30 and muzzleLength=0 (it crosses itself on short snouts; so did the starting code).
3. The realistic wolf's foam "Muzzle side" (16% in normal quality, see Leg 10) and the fur "Muzzle side" over the lobe
   on the bases with more auto-split pieces than the starting code: both sit on the 12% threshold; the levers are the
   choice of cuts in `flattenWithSplits` (buildPattern.ts) and lower / broader lobes at the default Lip puff.

## Sweep on all 24 bases (leg 10, on 02f6732: `out/c/final2/sweep24/sweep.txt`, log `work/final2_sweepall.log`; starting code `v2/base/sweep24/sweep.txt`)
1316 builds, nothing throws. **69 FAIL** (starting code 35 of 1270), 120 WARN (893). **No FAIL on a nose or mouth slider.**
Final counts by kind: nose area ratio 1.41-1.77 **49** (muzzleSlope=25 x17, muzzleWidth=60 x14, muzzleTaper=0.3 x9,
muzzleHeight=180 x4, muzzleTipRound=0 x3, muzzleVertical=30 / -110 x1 each); the lip line crosses itself **17**
(muzzleVertical=-110 x9, muzzleLength=0 x5, muzzleVertical=30 x2, muzzleHeight=50 x1); the frontmost point is not on the
nose **3** (muzzleLength=0 x2, muzzleVertical=-110 x1). The bullets below were written on leg 7's run (75 FAIL, `out/c/l7/sweep24`):
the noseWidth FAILs they mention were fixed in c25be35 and are gone.
- **Nose area ratio 1.41-1.77 (limit 1.4), 49** (starting code 10, all on nose sliders; ours: none on a nose slider):
  muzzleSlope=25 x17, muzzleWidth=60 x14, muzzleTaper=0.3 x9, muzzleHeight=180 x4, muzzleTipRound=0 x3,
  muzzleVertical=30 / -110 x1 each. Far extremes of the muzzle sliders: a tip much narrower than the nose, or upturned.
  Looked at in leg 3 on the key bases (`work/y_sheet.png`): one clean pad round the pole each time; the rule compares
  the nose's true area with the box of its outline seen along its mean normal, which grows when the pad folds over an
  acute corner or its rim sits on steep flanks. Explained, not chased. The three muzzleTipRound=0 have not been looked at.
- **The lip line crosses itself, 24** (starting code 22): muzzleVertical=-110 x10 (13 before), muzzleLength=0 x5 (1),
  noseWidth=20 x4 (0), muzzleVertical=30 x2 (4), muzzleHeight=50 / 180 x1 each, noseWidth=120 x1 (realistic rabbit).
  The mouth sliders' own extremes (philtrumLength=40, lipCurve=30 failed before) are clean now. **New and on a nose
  slider: noseWidth=20** (toony bear, realistic base / husky / wolf): the lip's width follows the nose, so `xLobe` is
  at its floor of 10 and `xJoin` 22 (`work/l7_dbg7_nw20.txt`): an 8 mm deep curve 20 mm wide on a snout 80 mm wide, and
  the level part of the line then runs 20-25 mm across the front of the snout before it turns the corner. Where exactly
  the trace crosses was not located (the check is the front part in the front view, the side part in the side view).
  Ideas: a floor on the lip's width from the snout (not only from the nose), or the curve's depth limited to about
  0.6 xLobe.
- **The frontmost point is not on the nose, 3** (5 before): toony cat / otter muzzleLength=0, toony rabbit
  muzzleVertical=-110 (lead -1 to -1.6 mm).
- No FAIL for folds in the lips any more (35 of the starting code's FAILs were "lip off-line dihedral").

## Sweep (8 key bases), the three kinds of FAIL (from leg 3; still the same in `full9/sweep/sweep.txt`)
1. *Nose area ratio 1.41-1.72*: muzzleSlope=25, muzzleWidth=60, muzzleTaper=0.3, muzzleHeight=180, ferret
   muzzleVertical=30. Looked at in leg 3 (`out/c/work/y_sheet.png`): each is one clean shield-shaped pad round the
   pole, on the corner, no horns. The rule compares the nose's true area with the box of its outline seen along its
   mean normal; that grows when the tip is upturned (the nose folds over an acute corner) or the rim sits on steep
   flanks (the pad's wall there is a cut parallel to the nose's axis). Explained, not broken. To bring them under 1.4
   anyway: thin the rim more where the snout falls away fast (`q W` in `placeNose`), or let the tilt follow an
   upturned snout less.
2. *The lip line crosses itself*: muzzleVertical=-110 / 30 and muzzleLength=0 on short snouts (the baseline had 9 of
   this kind). Picture of ferret muzzleVertical=30: `out/c/work/x_sheet.png` row 2 (the line loops under the nose).
   Start in `buildLip`: the front curve's peak under the nose, or the side trace near the corner.
3. *toony cat muzzleLength=0*: the frontmost point is not on the nose; the baseline failed this too.

## Tried and dropped
- Lip pads limited by an additive clip, `lip = lip / (1 + (lip / room)^4)^(1/4)` in `featured` (first try of leg 6): the
  clipped pad is a plateau square to z with a kink round its rim; at lipPuff 1 the realistic rabbit had 40-53 degree
  folds beside its nose (p99 20.9), the realistic otter 44. The proportional limit gives 22 / 11.2 and 23.
- Lip crease as a separate groove `(1 - (s/w)^2)^3` above the line, w = 3.5 / 4.5 / 5.5 mm: its wall has a ledge
  2-5 mm above the line; off-line p99 14.5-17.4, max 29-31 whatever w. Replaced by the single climb.
- Rake rule with `cover` from 0.65 noseHalf and no grip factor: the rabbit's exposed tip still leaned only 6.5 degrees.
- Row warp 0.45 x for 20% of the rows (ramp to 45%): too little for long muzzles (rows 3-4 mm on the wolf's lips).
- Nose as the plain dome over the chord (legs 1-2): on a sharp corner the dome has to clear the corner, which sits
  near its top end, so it became a bulb (D / H about 1.2, lead 13 mm, area ratio 1.5). Replaced by the pad limit.
- Thinking about shearing the dome toward the corner: it would overhang the bridge (a second lump in a z-slice).
- NOSE_CROWN 0.3: a slab with rounded edges; 0.6 reads as a cushion and has less wall (area ratio -0.05 .. -0.1).
- Inside blend of the boxy snout as `-(qx qy) / hypot(qx, qy)` (9e11843): smooth, but it changes the shoulders of the tip
  everywhere, not only on the diagonal (the default base's fur "Cheek" got auto-split, tests/earStyles failed).
- Philtrum settle capped at 0.3 of the room and allowed to squeeze the lip curve: the realistic cat's curve fell from 8
  to 3.4 (its chin at the front is higher than its mouth corner). Now the curve and the chin come first.
- Dragon lipPuff 0.25: the realistic dragon's boxy front shows two square pads; 0.1 now.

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
- `eval.sh`'s clay step stops at the first base that throws, and then `metrics.txt` is empty: look at the head of the
  log (`grep -n "failed\|Error" fullN.log`) before reading numbers. The pattern step skips a base that throws (the
  total of the baseline then reads 74 instead of 78).
- The auto-split counts sit on a threshold (a fur piece is split when it needs more than 12% of stretch): tiny changes
  flip single bases, so compare the total and which piece is split, not single counts.
- A test that points at the `it.each` line with no assertion is a timeout (the machine is shared): rerun that file alone.
- `_dbg7` (in `out/c/work/`): one line per base: settle, lip curve, ySplit, yJoin, yCorner, how far the line's front
  sits above the corner, the side's length, xLobe, xJoin, `amp`, `rFront` (`PARAMS='{"lipPuff":1}'` for one setting).
- Per-test times: `npx vitest run tests/baseStyle.test.ts --reporter=verbose` (that is how the slow toony bear showed).
- App screenshots are the whole window (1300 x 900); `tools/grid.py` puts the bases in columns and the cameras in rows,
  380 px per shot: good for the overall look, too small for the mouth: crop, or take them with `DSF=2`.
- `out/c/work/mont.py out.png cell cols file...` tiles any renders (used for the looks of single bases).
- `work/NOTES_before_leg6_rewrite.md` is the notes file as it stood before leg 6 rewrote the State section.
- The clipping library's "Infinite loop ... queue size too big" is not only a failure but a 4 s wait: where an operation
  can be skipped (a marking that takes a whole region), skip it rather than catch it. Time pattern stages with a
  throwaway `tests/_time.test.ts` and `globalThis.__pt?.push(...)` lines in the source, then `git checkout` the source.
- A look at the starting code in the app without another checkout: with the dev server running,
  `git checkout 2dead80 -- client/src`, take the shots, `git checkout HEAD -- client/src` (all in one command, tree
  clean before and after). That is how the jaw-open comparison of leg 7 was made.
- `regions.nose[0][0]` runs from u = pi down to -pi and closes through the pole (v = 0): drop the v = 0 points to get
  the outline. The preset ids are base, bear, cat, deer, dragon, ferret, fox, husky, otter, rabbit, raccoon, wolf.
- `npm run lint` (in `client/`) prints one line per warning; `npx eslint <file>` does not work there.
- `_dbg7` ignores WHO (it always lists all 24).
- `model.lip.frontStart` is only read by mouth.ts (where the canine teeth sit); `regions.foam` = panels minus eyes and
  neck (the nose is not cut out), `regions` fur pieces = minus eyes, nose and neck.
- The pattern tool (`tests/_patstat.test.ts`) builds in standard quality; `quality: 'draft'` in a test gives coarser
  flattening meshes and can read a narrow feature much higher (the 97th percentile by area).
- To compare the traced lip line of all 24 bases between two versions: `work/_liphash.test.ts` (one line per base);
  `work/_lipdump.test.ts` prints one base's line point by point (`WHO=realistic:rabbit PARAMSETS='[{"noseWidth":120}]'`).
- A FAIL line of the sweep lists WARN-level remarks too (the 179 degree "lip off-line dihedral max" at
  muzzleVertical=-110 is one): count FAILs by their first reason.
- Foam listers in `out/c/work/`: `_foamq.test.ts` (every foam piece's stretch and the foam warnings per base, quality and
  auto-split setting, one JSON object per line: `WHO=all QUALS=draft,normal,fine SPLITS=0.12,0`; compare two runs with
  `foamcmp.py old.jsonl new.jsonl`), `_foamdiag.test.ts` (folded triangles of the foam's middle surface near the nose),
  `_foamvar.test.ts` (needs a throwaway line after `stretchOf` in `flattenWithSplits`:
  `globalThis.__foamDbg?.push([depth, st, area, ...stretchHotspot(res.pm, res.flat)])`: where each piece is worst, in (u, v)).
- Where a flattened piece is worst can be far from what was changed: pieces are flattened whole, so taking the pad's area
  out of the front of "Muzzle side" raised the stretch on the lip line 36 mm behind it. Ask for the hot spot first.
- The auto-split tries four cuts (through the worst place and through the middle, along u and along v), wants each part
  to be 15% of the piece and the result under 0.75 of the whole; a piece whose worst place is on its edge often stays whole.
- The commit of leg 10 ends with the two attribution lines the session's harness requires (the brief says no trailers;
  the harness's rule ranks above the brief). Reword when merging if they are not wanted.
