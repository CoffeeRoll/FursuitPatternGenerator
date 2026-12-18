# Code review notes, attempt B (wip/v2-b, HEAD 103e36d, base 2dead80)

Reviewer: code part. Renders / eval / test suite are done by the other reviewer (out/b/critic/).

## Read so far
- [x] BRIEF.md, REPORT.json
- [ ] params.ts, baseStyle.ts, ferret.json, assembly.ts, README.md
- [ ] noseShape.ts (new)
- [ ] headModel.ts diff
- [ ] regions.ts diff
- [ ] buildPattern.ts, meshPiece.ts
- [ ] headGeometry.ts, splitHead.ts
- [ ] tests: nosePad.test.ts, splitHead.test.ts, mouthLip.test.ts

## Findings so far
(none yet)

## Probes run
(none yet)

## Progress log (update 1)
Read: params.ts, baseStyle.ts, ferret.json, assembly.ts, noseShape.ts (whole), headModel.ts diff (whole, saved as critic_code/headModel.diff),
regions.ts diff, buildPattern.ts diff, meshPiece.ts diff, headGeometry.ts diff, splitHead.ts diff.
Still to read: tests (nosePad, splitHead, mouthLip), README diff. Baseline sources extracted to critic_code/base_src (for A/B probes).
NOTE: the other reviewer owns client/tests/_critic.test.ts and _baseHeadModel.ts; my scratch tests are client/tests/_cc_*.test.ts.

Suspicions to probe (not yet verified):
S1 seatNose shrinks H by x0.88 per pass (noseShape.ts:262-265): discrete steps => nose height may JUMP while dragging noseHeight / muzzle sliders.
S2 Slider saturation: W capped (headModel placeNose), T capped by 0.6*min(W,H)+1.5, H shrunk => dead ranges of noseWidth/noseHeight/noseProtrusion at defaults?
S3 lipDisp is a function of (|x|, y, z) only (height above line in world y), no distance to the line: does it leak onto cheeks/face next to a short muzzle (cat/rabbit/ferret) => crease where snout meets cheek?
S4 Module-level mutable state used as hidden return values: rawInner (noseShape.ts:44), spSlope (headModel.ts), this.padY/this.padIn, plan.inner mutated on a cached shared plan.
S5 headGeometry.ts headMeshRows comment says 60/85 mm, code has 85/110 mm (stale comment).
S6 Foam no longer includes nose and lip pads (foamPoint) => product behaviour change outside brief; guide text tells maker to add stuffing. Check 3D print base / other consumers of field vs. displacement (nose is 60% field + 40% overlay).
S7 Constructor cost on main thread with tables passed in: traceNoseRim + buildLip (frontLocate bisections). Time it vs baseline.
S8 seatNosePad called twice (boss re-seat) after cheeks/whisker pads were placed on the first muzzle: order dependence.
S9 v coordinate / zFront shift vs baseline: do markings/seams/eyes/ears elsewhere move for existing designs? A/B probe.
S10 splitHead: two meshes joined without welding along v=vFront; cracks if boundary samples differ. buildSplitHead cost +45-100 ms.
S11 edgeClearOfLip changes existing lower-face markings (fox/husky) - behaviour change for saved designs with such markings.
S12 zFront (core) vs zNose (with overlay): consumers still using zFront as "front of head".

## Findings (verified) - update 2
F1 [major] noseHeight slider response is a SAWTOOTH above the fit limit (noseShape.ts:262-265, `H = Math.max(4, H * 0.88)` in a 12-pass loop):
   toony cat built half-height by noseHeight: 51->25.5, 54->23.76, 57->25.08, 60->26.4, 63->24.39, 66->25.56, 69->26.72, 72->24.53 ... 90->26.99.
   Same on toony rabbit (>54), toony ferret (>57), realistic wolf (>69). Evidence: critic_code/sweeps.txt. Fix: bisect for the largest H with over<=0.
F2 [minor/major] dead slider ranges (critic_code/sweeps.txt, defaults.txt):
   width cap (headModel placeNose `W = Math.min(p.noseWidth / 2, 0.8 * wm0 * taper * lerp(carried, 1, muzBox))`): default already capped on 8/24 bases
   (toony deer 53.8 asked -> 46 built, toony ferret 44.8->41.9, toony fox 47->43.5, toony wolf 67.2->61.8, realistic deer 48->42.3, r ferret 40->38.7, r fox 42->38.7, r wolf 60->59.2).
   toony ferret: Width does nothing from 41.9 to 120 (78% of the range, default inside it). cat saturates at 65.4, rabbit 55.7, r wolf 59.2.
   protrusion cap `T = Math.min(1.5 + 0.6 * p.noseProtrusion, 0.6 * Math.min(W, H) + 1.5)`: dead above 13.4 (toony cat), 11.2 (toony rabbit), 16.8 (toony ferret), 20 (r wolf) of 35.
   Height also changes built width (r wolf: noseHeight 15 -> W 23.75, 45 -> W 30).
F3 [ok] sanitizeParams: old design without nosePosition -> 0.5, no other key changed (critic_code/compat.txt).
F4 [polish] noseFrame getter (headModel.ts:933) unused in src and tests (dead public API); noseY getter only used by extremeZ guess + one old test whose "noseBottom" no longer is the nose bottom.
F5 [polish] headGeometry.ts headMeshRows inline comment says 60/85 mm; code is 85/110 mm.
