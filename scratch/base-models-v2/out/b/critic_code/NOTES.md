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

## Findings (verified) - update 3   (probe outputs in critic_code/*.txt; probe tests are client/tests/_cc_*.test.ts)
F6 [major, new] findStop (headModel.ts:2260, unchanged code) reads the top line WITH the nose pad on it; the pad's back rim is inside its search range,
   so the "stop" (and regions.ts:161 zStopSeam, regions.ts:420 stripe marking start) jumps onto the nose's back edge:
   toony base nosePosition>=0.8: stop 156 -> 195.2, seam 156.9 -> 195.2 (rimTop 194.9); toony bear noseProtrusion>=20: seam 152.2 -> 182.1; toony bear nosePosition>=0.7 -> 175.5;
   realistic bear nosePosition>=0.7: seam 167.1 -> 193; realistic otter nosePosition>=0.9: seam 148.2 -> 170.5.  (critic_code/stop2.txt, stop.txt)
   Also flip-flop between two candidates ~8-10 mm apart with any nose slider (toony fox pos 0/0.5 -> 162, else 154; r husky; toony wolf noseHeight 50/90 -> 162.5 else 154):
   at DEFAULTS toony fox seam is 162.3 vs start 153.6, realistic husky 164.2 vs 157.9. (flip-flop itself is older: second difference of a sampled profile.)
   Fix: search on the carved snout (foamPoint(z,0)) and start behind noseRim[0].
F7 [major/minor] shape changes outside nose+lips, not disclosed in magnitude (critic_code/shape.txt, elsewhere.txt, param-independent slice gaps vs start):
   snout planform bowed (headModel.ts `this.bow = 1 / (2 * Math.max(34, 1.3 * wm0 * taper))`): widest half-width at 50% snout length: r otter -15.6, t otter -14.8, rabbits -12, cats -11.5, bears -7.8 mm;
   chin/jaw underside at 75% snout length +8..9.6 mm on base, bears, otters, rabbits, r cat; +3..6 at 50%.
   zMouthCorner moved: toony otter 154.6 -> 132.8 (-21.8), r otter 161 -> 146.7, r bear 177.8 -> 170, r cat 147.1 -> 142.8 (REPORT says "mouth corner unchanged").
   face 40 mm behind the face line: 2-2.6 mm narrower per side on cat/rabbit/otter/ferret (whisker pads cut with rzBack) - this one is disclosed.
   head length (zNose vs old front) -2.6..-3.9 mm; meridianLength -15.7/-17.7 mm on cats => v shifts up to -5.9 mm at mid-head.
F8 [minor] cost (interleaved, min ms): full build new/start: cat 122/113, ferret 115/100 (+15%), r wolf 114/102, r otter 115/103, dragon 117/107, r rabbit 112/103 => +8..15%.
   rebuild from worker tables on the MAIN thread (useHeadScene.ts:84): 35-41.5 vs 30-32.4 => +16..29% (+5..9 ms per drag).
   muz() per call 2x slower in the snout region (200k calls: 48.8 vs 24.8 ms cat; 56.4 vs 24.9 ferret); field +10..21%. (cost2.txt, cost_parts.txt, prof_tables.txt)
F9 [ok] purity: model rebuilt from tables is bit-identical (rim, lip, points), also with another model built/evaluated in between (purity.txt).
F10 [ok] no lip displacement > 0.05 mm further than 30 mm from the lip line; no nose lift outside the rim at defaults on 24 bases (leaks.txt).

## Findings (verified) - update 4
F1+ sawtooth at 1 mm resolution (jumps.txt): toony cat noseHeight 53 -> 54: built half-height 26.5 -> 23.76, nose tip y jumps 4.5 mm, lip line with it; realistic wolf 71 -> 72: 35.5 -> 31.68, tip jumps 6.3 mm.
F6+ pattern consequence (stop3.txt): toony bear noseProtrusion 18 -> 19: zStop 152.2 -> 181.9; pattern at 16 vs 20: foam Muzzle top 26 -> 6 cm2, fur "Muzzle top - Tan muzzle" piece disappears (22 -> 21 pieces).
    toony generic base nosePosition 0.75 -> 0.8: foam Muzzle top 33 -> 9 cm2, fur Muzzle top piece disappears (21 -> 20 pieces).
    Extremes: realistic wolf nosePosition 1 + noseHeight 90: stop 231.5 (true stop ~155); realistic fox same: 234.2 (extremes.txt).
F11 [minor] paint != bulge at muzzle extremes (low.txt, extremes.txt): muzzleVertical -110: rim cut short by the tear guard (traceNoseRim NOSE_TEAR_*), pad lift continues outside the painted cap:
    toony bear 5.8 mm (718 grid samples > 0.3 mm), toony otter 5.7, toony ferret 4.7, toony cat 2.9, realistic cat 2.3, realistic rabbit 1.5.
    realistic dragon muzzleSlope 25 + nosePosition 0: a 2.4 mm ghost of the pad on the bridge ~29 mm behind the nose (deep = max(depthTop, depthTip) + 0.6*hhTip + 4 is too generous when the bridge runs along the nose's axis).
    toony rabbit muzzleVertical <= -90: front pole is on the forehead (y 0, z 137.5), rim collapses to the pole (no nose region), pad still bulges 2.3 mm; the start code had the pole on the forehead too (older limitation, not in the sweep's base list).
    REPORT says paint and bulge match "by construction": not so where the tear guard / span / deep fade cut one and not the other.
F12 [minor] lip line at extremes (lipline.txt): steadyLip drops samples; toony rabbit noseHeight 90: 59 of 72 points, longest step 20.1 mm (start 1.7 mm); toony rabbit nosePosition 0: 62 pts, 13.4 mm (start 1.8);
    toony cat muzzleHeight 50: 62 pts 13.7 mm (start 4.3); realistic cat muzzleLength 0: 62 pts, 11 mm (start 1.5). Kept line stays within 1.5 mm of the crease in those.
    muzzleVertical -110: kept line 39-53 mm off the crease (start also broken there: its sweep FAILed "lip line crosses itself"); the sweep's FAIL -> WARN there is steadyLip removing the zigzag, the 180 deg fold remains.
F13 [minor] moving-jaw meshes (split.txt): buildSplitHead 151-179 ms vs 100-109 ms; vertices 10.8k+0.6k -> 17k+3k on toony cat (+75%). Debounced (useHeadScene.ts:169), so per settle, not per drag frame.
F14 [minor] foam bevels (foam_bevels.txt): measureBevel (buildPattern.ts:234-262) still walks model.point/model.normal (finished surface with nose pad + lip pads) while foam pieces are flattened from foamPoint/foamNormal.
    "Muzzle top | Muzzle side" bevel: toony cat up to 40 deg (start 30), realistic wolf 10-30 (start 10-20); not separated from the re-carved corner.
F15 [polish] 5 of 11 commits carry Co-Authored-By/Claude-Session trailers (6406199, 28ca5af, 17f027c, 92b592d, 103e36d); REPORT says two.
F16 [minor] muzzleTipRound has no effect on the nose/top corner below ~0.5 on toony wolf (jumps.txt: zNose, rim constant for 0..0.4) because rSeat = max(rTip, NOSE_SEAT * ...). Not yet compared with start.
