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
