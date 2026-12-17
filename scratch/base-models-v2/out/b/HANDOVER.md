# Handover: attempt B (maker-built nose piece)

An engineer worked on this attempt for about 2 h 50 min and was cut off near the end when the
usage allowance ran out. Their uncommitted work is in the checkout. You are continuing it, not
restarting it.

## State when they were cut off (checked afterwards)

- Type check: clean.
- Quick evaluation of the current tree (`out/b/resume_q/metrics.txt`, sheet in
  `out/b/resume_q/clay/sheet_1.png`): nose tilt 35-38 deg (baseline about 4), triangularity
  0.29-0.66 with a median of 0.61 (baseline 0.19), off-line lip dihedral p99 median 13.5 deg
  (baseline 24) and max 14-50 deg, the frontmost point is on the nose on all 8 key bases, the
  nose leads by 1.9-7.1 mm. Head build time is about 20% over the baseline (median 132 ms
  against 110): above the +15% target.
- Files changed: `client/src/model/headModel.ts`, a new `src/model/noseShape.ts`, `params.ts`
  (new slider `nosePosition`, "Front <-> top", 0-1, default 0.5), `baseStyle.ts` (`toonify` no
  longer scales `noseShape` by 0.8), `regions.ts`, `pattern/buildPattern.ts`,
  `render/headGeometry.ts` (denser mesh rows at the front).
- Full evaluation at 16:28 (`out/b/impl/`, log `out/b/impl_eval.log`): slider sweep 440 builds,
  1 FAIL (toony ferret at `muzzleVertical = -110`: the nose area does not fit its outline),
  110 WARN (baseline 13 FAIL / 292 WARN). Patterns: auto-split fur pieces over all bases
  78 -> 40. (`patdiff.py` has since been improved to compare the split counts as numbers; with
  it that run shows 2 new warnings, not 20. Re-run it.)
- After that evaluation they made one more fix (16:34, "keep the nose's edge clear of a tear in
  the surface") and re-ran only part of the sweep (`out/b/scratch/sw3`).
- They then took app screenshots: `out/b/app/` (`colours/`, `fluffy/`, `jaw/`; grids
  `colours_grid_1.png`, `colours_grid_2.png`, `fluffy_grid.png`).
- They had just started on the tests (reading `tests/mouthLip.test.ts` and the model's public
  nose members).

## Not done yet

- Tests for the new behaviour; README.
- The full `eval.sh` and `check.sh` after the last fix; commit; report.
- Worth a look while you are there: the build time (+20%); the toony cat's lips (off-line max
  50 deg); whether the nose's concave sides read as a rounded triangle or as a "T" in the app's
  front and three-quarter views (compare with the fursuit reference); the remaining sweep FAIL.

## Where things are

- `out/b/previous_engineer_log.txt`: every command they ran, in order, with timestamps.
- `out/b/scratch/`: their probes, experiment logs and the patches they applied (`patch1.py` ...
  `patch12.py`, in order). `out/b/impl/`: the full evaluation described above.
