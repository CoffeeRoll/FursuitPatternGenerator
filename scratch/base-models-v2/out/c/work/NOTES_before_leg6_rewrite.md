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
  realistic rabbit 9.1, realistic otter 7.6, realistic cat 6.4, realistic bear 5.7, realistic deer 3.8. Corner higher
  than the front (a smile, settle 0): toony cat, deer, ferret, rabbit. Settle: realistic dragon 27.6, base 25.5, husky
  23, wolf 18.2, fox / raccoon 14.9, bear 11.9; toony bear 11.8, dragon 11.5, base 10.6, husky 6.9.
- **Markings** (`regions.ts`, in `buildRegions`): the union that folds slivers into a marking, and the difference before
  it, are guarded: the clipping library threw "Infinite loop when passing sweep line over endpoints" on toony bear after
  0c90c99. All slivers at once as before; if that throws, one at a time, leaving out the one that cannot be merged.

## State (end of leg 5; the coordinator calls it leg 4 again, the first leg 4 was cut off)
Commits on wip/v2-c: legs 1-3 up to ae7ddb9; leg 4: 9e11843, d43c5ca (presets), 0c90c99 (wedge blend); leg 5: 5c72237
(markings guard), fcffc11 (mouth level to its corner; dragon philtrum 4 -> 8.5), 6451671 (dragon lipPuff 0.15 -> 0.1),
then the last one: the lip puff test looks further round the lobe. Tree clean, dev server never started, no debug
files in the checkout.

**Presets as they are** (realistic values; toony = toonify): bear 64x40 shape 0.42 lipCurve 6 lipPuff 0.42; cat
protrusion 9 shape 0.92 lipWidth 1.15; deer 52x28 shape 0.32 philtrum 6 lipCurve 5.5 lipPuff 0.38; dragon 34x17
protrusion 3 shape 0.3 philtrum 8.5 lipCurve 3 lipPuff 0.1; ferret shape 0.62; fox 0.75; otter 0.48 lipWidth 1.15;
rabbit protrusion 10 shape 1 philtrum 6 lipWidth 1.15. Keep lipWidth <= 1.15 on short muzzles (1.45 on the rabbit / 1.3
on the toony cat made the line zigzag at its ends).

**Full evaluation `out/c/full8` on fcffc11** (the only later change of shape is the dragon's lipPuff 0.15 -> 0.1):
- all 24 build; tilt 32.7-46 (median 40); triangularity 0.33-0.56 (deer 0.35, dragon 0.33 / 0.34, bear 0.35 / 0.39,
  otter 0.41, others 0.42-0.56); the nose is the frontmost thing on all 24, lead 2.8-9.7 (realistic dragon 2.8, toony
  rabbit 3.2, realistic rabbit 3.3).
- lips off the line: p99 7.0-14.4, median 9.5 (over 12: toony cat 14.4, deer 12.4 / 12.3); max 11.2-36.6, median 18.2
  (over 25: toony cat 36.6, the old crease where the muzzle meets the face; toony ferret 25.3). Baseline p99
  10.5-39.8, max 17.4-177. The realistic otter's fold is gone (66.3 -> 23.4).
- build 89-152 ms (baseline 99-147), mesh 20-40 ms (23-37): medians 96.5 / 22 against 107 / 26.5.
- sweep, 8 key bases: 439 builds: 27 FAIL, 63 WARN (baseline 13 FAIL, 292 WARN of 424): nose area ratio 16; lip line crosses itself 10; frontmost not nose 1.
  By slider: frontmost not nose / muzzleLength x1; lip line crosses itself / muzzleHeight x1; lip line crosses itself / muzzleLength x2; lip line crosses itself / muzzleVertical x4; lip line crosses itself / noseWidth x3; nose area ratio / muzzleHeight x2; nose area ratio / muzzleSlope x6; nose area ratio / muzzleTaper x2; nose area ratio / muzzleVertical x2; nose area ratio / muzzleWidth x4. Same three kinds as in leg 3 (see "Sweep" below); not worked on in legs 4-5.
- patterns (`full8/patdiff.txt`): auto-split pieces 78 -> 60 over all bases (52 before the mouth was levelled), but
  **more than the baseline on six**: toony base 1->2, toony bear 2->4, toony ferret 2->3, toony fox 1->2, realistic
  base 0->1, realistic ferret 0->2. It is nearly always the fur "Muzzle side" piece (the lobe): it needs 12-13% of
  stretch and is split into upper / lower (after the split 0.06-0.11); on realistic ferret also "Back of head" (0.3 mm of
  settle flipped it: these counts sit on the 12% threshold and flip on tiny changes). New warnings: realistic cat /
  rabbit "Muzzle top (foam)" 41% / 36%, realistic dragon "Brow (fur)" 17% (was 16%). "Lower jaw: max stretch" is up on
  12 bases (the tuck under the line).

**check.sh on 6451671** (`work/check_leg5.log`): tsc clean, lint 15 warnings 0 errors, build OK, tests 426 of 428:
(1) mouthLip "lip puff raises the upper lip pads": it looked for the pad within 0.24 rad of the lobe's bottom at the
lobe's z; the lobes hang lower now and the crest is further round: the test scans 0.6 rad now (the only existing test
changed so far); (2) baseStyle "fits the wearer and flattens cleanly": a timeout while the machine was busy; both
files pass alone (57 of 57, `work/l5_tests.log`). The full suite has not been rerun after the test change.

**Looked at after the mouth was levelled** (clay, app mesh): `out/c/q16/clay/sheet_1.png` (the 8 key bases),
`out/c/full8/clay/sheet_3.png` (realistic base, bear, cat, deer, dragon, ferret), `out/c/l5b/sheet_1.png` (both
dragons at lipPuff 0.25, toony bear, toony husky). What they show:
- toony base, bear, husky, wolf, ferret: a shield on the corner over two tall smooth lobes, the line level out to its
  ends, no hooks: close to the fursuit reference. Toony cat: a small sharp triangle over two big lobes, the line rises
  to the corners. Toony dragon: a small tip, a clean level line.
- realistic wolf, base, ferret: nose on the corner, a long philtrum groove between two pads, the line low and level:
  reads like the ferret photo. On the realistic base the two pads under the nose are quite marked (a Y of shading under
  the nose); fine, but lipPuff 0.4 on the realistic set would be calmer.
- realistic bear: small down-hooks left at the ends of its short mouth (5.7 mm in 4 mm of length); realistic cat: the
  line droops to the corners at the far ends (6.4), reads as a cat. Realistic deer: wide low nose, level line.
- realistic dragon: the boxy front shows two square pads with a groove between them (it did at lipPuff 0.15 and 0.25):
  set to 0.1 afterwards, **not looked at since**.
- `out/c/full8/clay/sheet_4.png` (looked at last): realistic fox, husky, raccoon, wolf good: shield on the corner, a
  philtrum groove between two pads, the line low and level out to its ends. **Realistic otter: down-hooks at both ends
  of the mouth** (the line drops 7.6 mm to the corner within 6 mm of length; shows in front, three-quarter and side
  view), the same thing as the realistic bear's, only clearer. Realistic rabbit: a busy wavy line (narrow pinched peak
  under the tiny nose, deep lobes, a crest at x about 45, then down to the corners by 9 mm).
**Not looked at after the mouth was levelled**: `full8/clay/sheet_2.png` (toony fox, otter, rabbit, raccoon; settle
0-3.4; toony husky and wolf were seen elsewhere), toony deer (settle 0), `full8/curv`, `full8/puff1`. The app has
never been started.

**Found at the very end of leg 5, not fixed: Lip puff is dead on short snouts.** The pad's height `amp` is cut as a
whole so the pads keep 2.5 mm behind the nose's front (`amp = min(amp, (zFront - 2.5 - zPad) / 0.6)` near the end of
`buildLip`; leg 4 added the whisker pad bump to `zPad`). `work/dbg7_puff0.5.txt` / `dbg7_puff1.txt` (amp at lipPuff 0.5
-> 1): **toony rabbit 0 -> 0** (no lip pad at all: its lobes are the whisker pads only), toony cat 4.0 -> 4.0,
realistic rabbit 3.3 -> 3.3, deer 6.0 -> 6.0 / 6.1, realistic cat 6.0 -> 6.3, ferret 6.0 -> 7.0 / 6.8, otter -> 7.2 /
8.5, toony raccoon -> 8.6, dragon -> 9.8 / 8.1; full (12) only on base, bear, husky, wolf, realistic fox. The reviewers
step Lip puff 0 -> 1 and expect the lobes to get plumper all the way.

**Leg 6 (interim, commits f2033b6 + the next one; details are being folded into the sections above at the end of the leg):**
- Lip puff is alive on every base: the global cut of `amp` is gone; in `lipDisp(q, bump)` the pad (not the crease) is
  multiplied by `sat(room / (0.6 amp))`, `room = softpos(zFront - 2.5 - q.z - bump)`, `sat(t) = t / (1 + t^4)^(1/4)`;
  `amp = lipPuff * 12 * min(1, xEnd / 25, rFront / 24)`. (An additive clip `min(lip, room)` was tried first: a plateau
  square to z with a kink at its rim: 40-53 degree folds beside the rabbit's nose at lipPuff 1. Dropped.)
- The outer arm of each lip curve climbs `arm = 0.7 D - clamp(excess - settle, 0, 0.6 D)` (field `LipShape.arm`,
  `LIP_ARM` 0.7, `LIP_ARM_MIN` 0.1) instead of always 0.7 D: realistic otter's line ends 2.9 above its corner (was 7.6),
  bear 2.6 (5.7), cat 2.1 (6.4), rabbit 4.3 (9.1); the hooks are gone in the clay sheets.
- `frontStart >= 1` (realistic otter: the corner lies 4 mm behind the front curve, the line has no side of its own).
- Full evaluation `out/c/full9` on f2033b6: lead 2.8-9.7; off-line p99 7.0-14.7 (only toony cat over 12), max 11.2-25.2
  except toony cat 40.4 (the old crease where its muzzle meets the face, at x = 50, 12 mm ahead of the mouth corner; the
  pad lifts it from about 36); sweep 24 FAIL / 62 WARN of 439 (same three kinds); at lipPuff 1 (`out/c/l6_puff1b`, all
  24): lead 2.8-7.5, p99 8.6-21 (deer 18 / 21, toony cat 18.1), max 13.6-33 except toony cat 57.5.
- All four clay sheets of `full9/clay` looked at: all 24 read right (see the list in State).

## Left to do, in order
1. **Lip puff alive everywhere** (design, not started): drop the global cut of `amp` and limit the pad per point
   instead, where the lip and the whisker pad are added (`featured`, which has the hull point `q`, the bump and the lip
   displacement): for `lip > 0`, `b = softpos(zFront - 2.5 - q.z - bump)` (`softpos(v) = 0.5 (v + sqrt(v^2 + 0.25))`),
   `lip = lip / (1 + (lip / b)^4)^(1/4)`: slope 1 at 0, levels off at `b`, smooth in both, so the pad flattens only
   where it would pass the plane 2.5 mm behind the nose's front and keeps growing below and beside the nose. It is on
   the safe side (the displacement runs along the normal, whose z part is <= 1). The crease depth `0.7 + 0.07 amp`
   then follows the uncut amp. Check: lead >= 2 on all 24 at lipPuff 0.5 and 1, toony rabbit / cat visibly plumper
   from 0 to 1, off-line p99 / max at lipPuff 1 (`eval.sh` puff1), `tests/mouthLip.test.ts`. Then a full evaluation.
2. **Look at every sheet after that** (all four of the new `clay`, plus `curv` and `puff1`): the six criteria need
   every base seen after the last change of shape. **Hooks at the mouth corners of the realistic otter (7.6 mm) and
   the realistic bear (5.7 mm)**: their corner is 4-6 mm behind the front curve and lower than the chin lets the line
   settle. Idea: where the settle is cut short by the room, take the rest out of the outer arm of the curve: lower
   `yJoin` from `ySplit - 0.3 D` toward the lobes' bottom `ySplit - D` by the height that is left over (keep at least
   0.1 D of rise so it still reads as a 3), in `buildLip` and wherever 0.3 D / 0.35 D appear in `lipLineAt`. The
   realistic rabbit (9.1) and cat (6.4) have longer sides and read fine. Other wishes: realistic dragon's square pads, realistic set lipPuff 0.4 with toonify scaling it up for Toony
   (`lipPuff: min(1, 1.25 p.lipPuff)`) if the pads look too marked, wolves' faint streaks under the nose's lower side
   edge in the three-quarter view, toony cat's old crease where the muzzle meets the face (36.6).
3. **The app** (port 5203): `tools/wt.sh serve <checkout> 5203`; Fur colours zoomed Front / three-quarter / Side / Top,
   Fluffy fur, Toony Ferret, Wolf, Cat, Rabbit, Dragon and Realistic Wolf; one base with the moving jaw on and the
   mouth open (`OPEN=25`, last argument `jaw`): no stretched triangles across the lip line, no gap between the upper
   lip and the mouth lining (the line is 10-25 mm lower at the front now: the lower jaw is thinner there). Step Lip
   puff, nose width / height / protrusion in the app or by numbers. Stop the server.
4. **Sliders**: `eval.sh <checkout> <out> sweepall` once (8 minutes); fix what throws or breaks near a default, explain
   the far extremes (see "Sweep" below).
5. **Patterns**: the six bases with more auto-split pieces (the "Muzzle side" fur piece over the lobe). Ideas: less pad
   height where the lobe is tall (`amp` scaled by something like `min(1, 30 / rFront)`), or lipPuff 0.4 on the
   realistic set; the tuck under the line shallower ("Lower jaw" stretch); "Muzzle top (foam)" on realistic cat /
   rabbit (the foam panel over the nose corner, `regions.ts`).
6. **Tests for the new behaviour** (none written yet): the nose is a rounded triangle (triangularity by `noseShape`),
   on the top-front edge (tilt, share facing up), outline on the bulge and round the pole, the bare snout's frontmost
   point under the nose on all 24, a pad (area ratio <= 1.35, lead >= 2) no wider than the tip carries, the lips smooth,
   the mouth level to its corner (`lipSettle`; `yJoin - yCorner <= 2.5` where the chin leaves room), Lip puff alive from
   0 to 1, slider extremes valid, `headRowV` monotone from 0 to 1 and finer at the front, a marking whose sliver cannot
   be merged does not throw. **README**: Tilt slider, nose on the top-front edge, Protrusion levels off on a small
   nose, the philtrum lengthens by itself so the mouth runs level to its corner.
7. Final `eval.sh` (full) and `check.sh` on the last commit; dev server stopped; no `tests/_*` committed.

## Sweep (8 key bases), the three kinds of FAIL (from leg 3; still the same in `full8/sweep/sweep.txt`)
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
