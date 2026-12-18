# Code review notes, attempt c, leg 1
HEAD reviewed: 02f673236bafc4faec43044a2768209a81e0b70d (branch wip/v2-c). Base 2dead80.
Per-file diffs saved in this folder (*.diff). The look/behaviour reviewer's notes: ../critic/NOTES.md.

## Checked so far
- Brief read. git log (23 commits) + stat read.

## Findings
(none yet)

## Left to check (in order)
1. headModel.ts diff (1075 lines) - placeNose, noseField, noseEdgeZ, muz cone, lipLineAt, buildLip, lipDisp, underNose
2. regions.ts, params.ts, baseStyle.ts, presets
3. headGeometry.ts, buildPattern.ts
4. tests (noseLip.test.ts, mouthLip.test.ts), README
5. probes: old design load, purity (tables passed in), 1 mm steps, shape outside nose/lips vs base, build time, lipDisp cost

## Progress log (leg 1)
- headModel.ts diff read completely (3 parts). Suspicions to verify by probe (P = probe needed):
  S1 (P) chinRecede dead: muz() front now `rk*lean + (rc-rk)*softplus(yRecede-y)` with rc = max(recede, rake); when recede (=1.25*chinRecede) < rake the chin term vanishes -> chin recede slider dead at its low end / around default on bases with big rake (round tip + small nose, rake up to 0.46).
  S2 (P) Tilt slider dead above tiltMax = atan(0.425)+asin(0.55*noseHalf/rTip) and tanMax=1.04*D/H: on round-tip/small-nose bases tiltMax may be <= default 32 -> slider dead at and above the default. (tests allow built tilt 28..50)
  S3 (P) Protrusion saturates: lift = 2+0.55*prot levelling off toward 0.65*min(W,H) with knee at 0.6 of that -> upper half of the 0..35 range nearly dead on normal noses.
  S4 (P) shape change outside nose/lips: snout front is now a cone in x and y (rake 0.14..0.5) -> planform of the tip, lobes and chin sit further back than base; hhChin/yRecede use a new noseLow. Quantify vs base commit.
  S5 (P) cost: placeNose marches the muzzle ~100x per pass from 300 mm away, runs in the constructor even when tables are passed in (main thread). underNose per foam point: ~50 bare() evals + point + 2 normals.
  S6 lipShape null when lipPuff <= 0.005 -> crease+tuck (0.7 mm) pop in at the first slider step (base code had the same with 0.5 mm) - polish.
  S7 lipDisp: at s = reach the crease term is not yet zero when reach < 11.5 mm (rFront min 8): step of <= 0.09 mm - polish.
  S8 buildLip side trace: when the bisection bracket fails and the slice does not cut the front curve, the previous slice's theta is pushed at the new z (stale point, silent) - fragile fallback.
  S9 noseEdgeZ: if no crossing is found before zMin it returns ~zMin (outline runs far back) and if the pole is not on the nose it returns a 0.5 mm ring: silent fallbacks at extremes.
  Readability: orphan doc comment before LIP_STD_DROP ("Above the line the lip's climb starts rounded...") far from LIP_SOFT/LIP_RISE; doc comment "Outward normal of the final surface." now stacked above hullNormal's, normal() left without; `lipSettle = 0` public mutable field; two lower-case comments in underNose; zCut and zFrontMin computed twice (same loop) in buildLip.
- regions/params/baseStyle/headGeometry/buildPattern diffs read; tests (noseLip.test.ts, mouthLip.test.ts) and README diff read.
- Probe: _cc.test.ts (this folder; copied to wt/c/client/tests/_cc.test.ts and to basewt/client/tests/, basewt = `git archive 2dead80 client` + node_modules symlink). Results cc_new.json / cc_base.json, table by an1.py.
  CONFIRMED (per base, new vs base, same absolute z planes; zFace and zTip0 identical in both):
  F1 MAJOR snout planform + chin changed far beyond nose/lips (cone front, rake 0.22..0.46): half-width at zTip0-15: -13/-13 cat, -18/-16 rabbit, -22/-29 otter (toony/realistic), -13 toony dragon, -8/-11 bear; at zTip0-25: -13/-17.5 otter, -12 toony rabbit, -8 cat/dragon; at mid-muzzle: -16/-11 rabbit, -12/-14 otter, -9.5/-5 cat. Bottom of slice (chin/front face) higher by +6..+18 mm at zTip0-15, +2..+11 at zTip0-25, +11.5/+12.9 at mid muzzle on rabbit, +7/+8 otter, +6.6/+8.5 cat, +6 bear. Report says "cone instead of flat face" but gives no sizes.
  F2 mouth corner moved, not reported: zMouthCorner -17.6 mm toony otter, -8.2 realistic otter; surface at the corner +10.4 mm higher realistic rabbit, +5.9 r-bear, +5.3 r-cat, +4.7 t-rabbit.
  F3 zStop moved, not reported: +9.8 toony fox, +8.3 toony wolf, +10.2 realistic husky, -6.2 toony husky (others within 1.4). Not on the nose pad (>= 80 mm behind front) - argmax of a second difference flips.
  F4 zFront (head length) 3.9..9.2 mm shorter on every base (nose stands less proud).
  F5 Tilt: used = 32 on all 24 at default (no clamp), but tiltMax = 33.8 r-rabbit, 35.0 t-dragon, 35.5 t-rabbit, 36.7 r-otter, 37.9 r-cat, 38.9 t-otter, 40.3 t-cat -> slider (0..60) dead right above the default there.
  F6 lipSettle 0..27.6 mm (r-dragon 27.6, r-base 25.2, r-husky 22.6, r-wolf 18.2, fox/raccoon 14.9): real philtrum up to 5x the slider's 7 mm; the slider hint ("Gap between the bottom of the nose and where the upper lip splits") is no longer true.
  recede > rake on all 24 at defaults (no dead chin at default); low end of Chin recede to check in slider part.
