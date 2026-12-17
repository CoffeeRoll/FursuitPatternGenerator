# Handover: attempt A (conforming geometry)

An engineer worked on this attempt for about 2 h 50 min and was cut off mid-task when the usage
allowance ran out. Their uncommitted work is in the checkout. You are continuing it, not
restarting it.

## State when they were cut off (checked afterwards)

- Type check: clean.
- Quick evaluation of the current tree (`out/a/resume_q/metrics.txt`, sheet in
  `out/a/resume_q/clay/sheet_1.png`): nose tilt 38-47 deg (baseline about 4), triangularity
  0.24-0.56 with a median of 0.48 (baseline 0.19), off-line lip dihedral p99 median 13 deg
  (baseline 24), the frontmost point is on the nose on all 8 key bases, the nose leads by
  2.3-6.7 mm. Head build time about the same as the baseline.
- Files changed: `client/src/model/headModel.ts` (about +1000 lines), `params.ts` (new slider
  `noseTilt`, 0-60 deg, default 42), `regions.ts` (`buildNose`), `render/headGeometry.ts` (denser
  mesh rows at the front, from `model.meshRows`).
- Last full slider sweep (`out/a/sweep3`, taken *before* their final two edits): 440 builds,
  4 FAIL, 115 WARN (baseline 13 FAIL / 292 WARN). All 4 FAILs were "the lip line crosses itself"
  at `muzzleVertical = -110` or `muzzleLength = 0`.
- Their final edits (16:38-16:40, never swept in full): "lay the nose pad on after the flat eye
  bed and trace its outline on the bedded surface", then "make eye beds give way to the nose;
  simplify the outline trace". They were dealing with the nose colliding with the flat eye beds
  when the muzzle is very short or set very high. Re-run the sweep before trusting this state.
- Weak spots they were looking at, or that show in the quick sheet: the toony cat's lips
  (off-line max 94 deg, lip max 149 deg); the realistic rabbit is lumpy around its tiny nose;
  the nose outline at `muzzleLength = 0` and at the `muzzleVertical` extremes; on several bases
  the lip reads as a shallow M rather than a clear omega with two plump lobes.
- A temporary debug hook is still in the code (search `headModel.ts` for `dbgNose`): remove it
  before committing. Their scratch tests (`client/tests/_dbg*.test.ts`, `_time.test.ts`,
  `_base/`) are ignored by git.

## Not done yet

- A pass over all 24 bases after the last edits; per-base tuning (no preset or `toonify`
  change has been made so far).
- Looking at it in the real app: no screenshots were taken.
- Tests for the new behaviour; README.
- The full `eval.sh` and `check.sh`; commit; report.

## Where things are

- `out/a/previous_engineer_log.txt`: every command they ran, in order, with timestamps.
- `out/a/proto/`: their prototypes of the nose outline function and the omega curve.
  `out/a/dbg*.txt`: debug dumps. `out/a/all1/`: all 24 bases rendered mid-way (15:42).
