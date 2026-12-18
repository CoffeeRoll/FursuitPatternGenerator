# Code review notes, attempt A (leg 1)

HEAD reviewed: 62849719e310411a2342e81b2c7da0b66b7999a2 (branch wip/v2-a, base 2dead80)
Diffs saved per file in this folder (*.diff).

## Checked so far
- (nothing yet) brief + REPORT.json read.

## Findings
(severity | area | title | evidence | fix)

## Left to check (in order)
1. headModel.ts diff (model: nose frame, gauge, dome, lift, traceNose, lipLevel, lipDisp, buildLip, raiseNormal, yFaceLow clamp, constructor purity, shrink loop)
2. regions.ts, params.ts, baseStyle.ts
3. headGeometry.ts
4. tests (noseAndLips, mouthLip, vision), README
5. probes: old design load, 1 mm slider stepping (nose W/H/protrusion, lipPuff), surface diff vs base away from nose/lips, timing, purity (tables passed in)
