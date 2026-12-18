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
