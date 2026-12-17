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
