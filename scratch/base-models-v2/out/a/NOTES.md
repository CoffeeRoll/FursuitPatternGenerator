# NOTES: attempt A (conforming geometry), second engineer

Design (inherited, see headModel.ts):
- sculpt = cranium + muzzle + cheeks; ray tables are built from it. Snout tip has its foremost
  point (apexY/apexZ) under the lower half of the nose; the front leans back from it (LEAN).
- Nose = rounded-triangle gauge (4-norm of three half-planes, blended to an ellipse) in a frame
  on the top-front corner (support point along the tilted normal, slider noseTilt, default 42).
  The pad is laid on along the frame normal in `surface()` (noseLift); outline = same gauge
  carried along the normal (`traceNose`) -> regions.nose. So bulge == outline by construction.
- Lips = mouth sheet `lipLevel` (y - side(z) - front(|x|), normalised), pads/tuck in `lipDisp`,
  line traced as the zero set in `buildLip`. Displacement along hull normal.
- Mesh rows denser at the front (`meshRows`).

State at takeover (commit 5ac4719): tsc clean; quick eval ok; sweep 3 FAIL (lip crosses itself at
muzzleVertical=-110 on toony ferret/wolf/base), 116 WARN (mostly lip off-line dihedral: toony cat
94 unchanged, realistic rabbit 56 unchanged, ~180 at muzzleLength=0 / muzzleVertical=-110).

Diagnosis so far:
- cat 94 deg: at the side where the muzzle meets the cheek (z~140, theta~83): whisker bump + pad
  displaced along normals in a concave fillet (sliver triangles) - mostly pre-existing (baseline 86).
- rabbit 56 deg: pads clipped by the "stay behind the nose" room clamp in `featured` (flat cut).
- lips read as a roll over a flat crease rather than two plump lobes over an omega.

TODO (worst first): lips look + robustness; rabbit; sweep; all 24; app shots; tests; README; eval; check.

## Progress (second engineer)
- commit 29739e8: lip crease = rounded groove (LIP_SOFT), pad profile u(1-u)^3 starting level at the
  line, wide philtrum dip (xPhil = max(xLobe, 0.6 xJoin)), lips sized by max(noseWidth, 0.9*tip width),
  rFront = max(12, 0.85 (P + D + 2H)), pads <= PAD_ROOM (0.8) of the room behind the nose tip, room
  limit in `featured` leaves sized pads alone; hull poles are smooth caps (mirror rows, cy -> pole).
  quick eval q3: lipMax ~34 (was ~75, baseline ~48), offP99 ~13.5 (baseline 24), offMax ~27 (36).
- toony cat offMax ~80: sliver triangles where the short snout meets the cheek (theta ~ +-83 deg,
  z ~ 140): parametrisation near-singular, whisker bump + pad flip them. Pre-existing (baseline 86).
- dbgNose debug hook still in the constructor: REMOVE before final commit.

Next: toonify lipCurve, all-24 look, nose polish, sweep (3 FAIL at muzzleVertical=-110), app shots,
tests, README, eval.sh full, check.sh, stop server 5201, final commit, StructuredOutput.
- commit (dome): noseDome (round middle -> outline at rim; no Y ridges), default noseTilt 36 (front view
  reads as a triangle; at 42 it looked like a cape: sides concave because the upper half is
  foreshortened), TIP_FILLET. Measured tilt at 36: 32.2..48.8 over the 24 bases.
- LESSON: never `git checkout <file>` to undo an experiment (lost uncommitted edits once; redone).
  Commit before experiments; undo experiments with a targeted edit.
- Tried: whisker pads inside the sculpted volume with a flat cap behind the apex -> flat cut is a
  face perpendicular to z -> curtains (180 deg). Dropped.
- toony cat/rabbit offMax 100-120: fold where bump+lip (2-6 mm) is pushed along normals in the tight
  hollow between snout side and defined cheek (z~138-141, theta~+-80..99). Plan: whisker pad ends at
  the cheek front for defined cheeks (asymmetric rz) and is fitted to the room at the front.
- Scalloped faint streaks beside the nose of short snouts (curvature map only): hull table ringing at
  the tight top-front corner fillet (topR ~3 mm on small noses) crossing rows obliquely. Known issue.

## Third engineer (21:05-21:26; cut off before writing notes. This section was written by the coordinator from their command log, `third_engineer_log.txt`)
- Committed df85e52: skewed viewport mesh cells are cut along their shorter diagonal. It measurably
  helped the lip-zone folds; they checked that nothing else walks the index buffer in quad order.
- Full sweep at df85e52 (`sw6/`): 440 builds, 4 FAIL, 74 WARN. The FAILs: "the lip line crosses
  itself" at muzzleVertical=-110 (toony ferret, toony base, realistic rabbit) and at muzzleLength=0
  (toony cat). The code this work started from fails at the same extremes.
- All 24 bases rendered at df85e52: `all2/` (sheet_1..4.png); they looked at all four sheets, then
  compared lip heights with the baseline (`lipy.txt`) and tried a deeper lip curve on four toony
  bases (`d7/`). Outcome not recorded: the toony lip curve question is still open.
- UNCOMMITTED in the tree (it type-checks):
  1. headModel.ts, constructor: the snout can no longer be set lower than the face can hold it
     (`FACE_FRONT`, `yFaceLow`; `ycm` is clamped to at least `yFaceLow - hm0`). Meant to cure the
     muzzleVertical=-110 FAILs. NOT yet checked: that it leaves all 24 default bases unchanged
     (it must), and what it does to a saved design with a very low muzzle.
  2. headModel.ts, buildLip: when the lip line cannot be followed any further along the surface,
     it is found slice by slice going back (the block after `if (!arrived)`).
  3. headGeometry.ts: a small follow-up to the diagonal cut.
  With these, a sweep of the muzzle placement sliders only (`sw8/`): 56 builds, 1 FAIL (toony cat
  muzzleLength=0: the lip line crosses itself), 11 WARN. They were reading the whisker pad set-up
  for that last FAIL when they were cut off.
