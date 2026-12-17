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
