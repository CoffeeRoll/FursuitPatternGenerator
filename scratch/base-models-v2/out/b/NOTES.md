# Attempt B notes (second engineer, continuing from HANDOVER.md)

## Design (as inherited)
- Nose = pad seated on the snout's top-front corner (`noseShape.ts`: `nosePlan` = outline gauge in the
  plane square to the nose's axis; `seatNose` = where it sits on the corner). In `headModel.ts`:
  `placeNose`/`seatNosePad` (parameters only), `noseGaugeAt` (1 on the edge), `noseLift` (core dome
  in the field via `muz`, rest laid over in `featured`), `traceNoseRim` -> `noseRim` -> `regions.nose`.
- Lips: `lipFrontY` (smooth omega height), `lipDisp` = function of height above the line (no
  closest-point distance). `steadyLip` drops back-stepping samples.
- Mesh: `headMeshRows` (rows twice as dense at the front).
- New slider `nosePosition` (0 front .. 0.5 edge .. 1 top). `toonify` keeps `noseShape`.

## Log
- 19:58 quick eval of inherited tree: out/b/q (tilt 35-38, tri 0.29-0.66, offP99 med 13.5, offMax 14-50, build +20%).
- Committed WIP as 6406199.

## Weak points seen (worst first)
1. Nose reads as a concave-sided "bat"/"thorn" in front and 3/4 views (app too), not a soft rounded
   triangle like the reference. Top corners sharp and drooping (NOSE_WRAP), sides concave.
2. toony cat lips offMax 50; ferret 36.
3. build time +20%.
4. sweep: 1 FAIL (toony ferret muzzleVertical=-110) at last full run; needs re-run.
5. No tests, README not updated.

## Second engineer: log (continued after the context break)

Commits on wip/v2-b so far: 6406199 (inherited WIP), 28ca5af (shield plan, seat, softer toony
noses), 17f027c (shelf under a wide nose, corner radius corrected for slope, eye bed clear of nose).

What 17f027c contains and why:
- NOSE_DROOP shelf: `shelf`, `shelfZ0/Z1` in placeNose, used in muz(): the top of the snout is
  boxier under a nose nearly as wide as the snout (narrow snouts: deer, fox, ferret, raccoon, wolf).
  Allowed droop is 0.45 x min(H, 0.75 W).
- `tight` in placeNose: roundMax's fillet on a corner that turns through phi has real radius
  r * sqrt(1+cos phi)/(1-cos phi); the seat radius and the idealised corner handed to seatNose
  now use the real radius. Tilt = NOSE_TILT_MAX * nosePosition * turn/90deg.
- Nose width cap 0.92 -> 0.8 of the tip's half-width.
- makeEyeBed: the bed's blend (`fall` table) is capped so it ends 4 mm short of the nose's rim.
  THIS was the cause of the last sweep FAILs (muzzleSlope=25, also muzzleVertical=30 and
  muzzleHeight=180 ratios): with flat eyes the bed reached the nose's top corners and pulled them
  in by up to 14 mm. Found with tests/_p6 (prints what moves the rim off the hull).

Sweep after 17f027c (out/b/x/sw5): 440 builds, 0 FAIL, 117 WARN (116 x lip off-line dihedral
max > 35 deg, almost all toony cat (50 rows) and toony ferret (40 rows) whose unchanged value is
already 54 / 36; 2 x nose lead < 0.5 mm at nosePosition=1 on rabbit and cat).
Highest nose area ratios: realistic bear muzzleWidth=60 1.39, muzzleTaper=0.3 1.38 (limit 1.4).

Still to do, in order: cat/ferret junction crease (lip-zone dihedral max), lead at nosePosition=1,
build time (+20% vs baseline), all-24 review, app screenshots (port 5202), tests, README, final
eval + check.

## Third engineer (from 21:05)
- 21:06 quick eval of 17f027c: out/b/q3 (tilt 34-37, tri 0.24-0.62, offP99 med 13.3, offMax 14-54, lead 2.4-7.3).
- Working through HANDOVER.md's list: 1 patterns (e2/patdiff.txt), 2 lead at nosePosition=1 / cat+ferret crease (time-boxed), 3 all 24 in clay, 4 app, 5 tests + README, 6 final eval/check/commit.
- 21:5x Patterns (e2/patdiff.txt) diagnosed with tests/_q1 (stretch hot spots per piece; `out/b/t3/ps.sh <tag>` prints p97 of muzzle pieces):
  * fox/husky "(1)" marking pieces + raccoon/base/ferret foam: hot row is the lip roll at the lobe bottom. Cause: roll's extra path over a tightly curved line (smoothstep rise: R 7 mm on narrow snouts) + pad ridge wrapping the snout's shoulder. Fix: outer rise = half cosine, xLobe <= 0.45 xJoin, roll angle 60 -> 50 deg (LIP_ROLL_ANGLE), pad height * min(1, xEnd/40) (LIP_FULL_WIDTH).
  * foam: `foamPoint` is now the carved snout (featured(z, th, true): no nose, no lip pads); foam muzzle sides 0.075-0.10 (were 0.11-0.18). TODO guide sentence + README + test.
  * toony cat foam 0.178 and lip-zone crease 54 deg: whisker pad bump (12 mm, rz 34) ran over the snout/face inside corner; pads now end at the face (`rzBack`). cat offMax 53 -> 35, offP99 22 -> 14.
  * realistic dragon Brow 16% -> 19%: eye socket, 220 mm from the nose; varies 0.169-0.185 with any re-mesh (tried noseProtrusion/nosePosition/noseHeight changes). Not caused by nose/lip; same warning as baseline.
  * mesh: dense rows to 85 mm (easing to 110) instead of 60/85: ferret offMax 36 -> 28.
- Committed as "Lips and patterns: ..." (after 17f027c).
- NEXT: nose front view reads as a concave-sided "bat" (widest part is on top of the snout, foreshortened): try a more arched top edge so the widest point sits at the fold.
