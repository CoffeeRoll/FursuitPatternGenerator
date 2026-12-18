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
- Slider part of probe 1 (an2.py) and probes 2/3 (_cc2.test.ts both codes -> cc2_new.json/cc2_base.json; _cc3.test.ts new only -> cc3_new.json; table an3.py):
  F1 (stronger) the whole front of the snout below the nose sits further back on EVERY base: centre line z at fixed heights y = ycTip+10/0/-10/-20/-30: -8.7..-15.6 / -5.4..-13.8 / -6.3..-12.2 / -7.2..-14.2 / -5.3..-19.0 mm vs base (median about -10). zFront -3.9..-9.2. So lips + chin ~10 mm further back for the same Muzzle length (rabbit muzzle is 40 mm). Lowest chin higher: +10.3 r-rabbit, +6.8 r-bear, +6.4 r-cat, +5.1 t-rabbit, +3.5 t-cat. Mouth corner point (x,y,z): t-otter (-5.1,+7.7,-22.7), r-otter (-8.8,+3.5,-9.6), r-rabbit y +10.4, r-cat (-1,+6.6,-4), r-bear y +4.5.
  F7 MAJOR Chin recede slider dead at its low end (new): mesh does not move at all for chinRecede 0->0.1 on every base tested; 0->0.2 toony cat, r-bear; 0->0.3 r-rabbit, r-otter (their default is 0.45..0.5). At chinRecede=0 the front still leans back: r-rabbit centre line at ycTip-20/-40: -17.2/-32 (base -3.1/-17.7); r-otter -16/-33 (base -3/-18); toony wolf -5.8/-29.4 (base upright to -30). Cause: headModel.ts:1038-1042 rc = max(recede, rake).
  F5 confirmed: Tilt dead above 33.8 r-rabbit (34->60 moves 0.0), 36.7 r-otter, 40.3 t-cat, 41.6 r-bear, 41.9 t-ferret, 47.2 t-wolf. No tested base reaches 60.
  F8 Protrusion (0..35) levels off: r-rabbit (default 10) 9->12 moves 0.3 mm, 12->35 0.3 mm in total, D constant 10.1; t-ferret 20->35: 0.8 mm; t-cat 20->35: 0.9; r-otter 20->35: 0.4; t-wolf still 0.6..1.3 per 5 mm. Engineers' test only steps toony wolf +-6 with a floor of 0.05 mm per mm.
  F9 Lip puff 0 -> 0.01: 0.71 mm pop on every base (crease+tuck appear at once; lipShape null at 0), then 0.01->0.05 only 0.2 mm. Base code had the same kind of pop (0.5 mm). polish.
  F10 lip angle numbers are helped by the denser rows: same surface on even rows (as base mesh): off-line p99 7.8/13.8/20.2 (min/med/max), max 14.1/21.5/45.8, against 7.0/9.4/14.7 and 11.2/17.5/40.4 on the attempt's rows; base code 10.5/23.5/39.8 and 17.4/37.5/177. Real gain, but on equal rows 18 of 24 bases are over the p99 target of 12 (t-cat 20.2, r-deer 17.9, t-ferret 16.4, t-raccoon 16.4). Rows at the eyes are x1.19..x1.47 the even spacing (vEye 0.27..0.44), x1.47 behind v=0.41; doc comment in headGeometry.ts says "a quarter further apart".
  Philtrum / Lip curve: alive round the defaults; philtrum dead above 14..20 (cap, as before: base had the 0.4*room cap too). lipSettle constant vs slider. OK.
  Cost OK: full build x0.91-0.93 of base, from tables x1.03-1.06 (+1.7 ms), regions x0.84-0.95, mesh x0.76-0.98, 20k lip-zone point evals x0.38-0.55; underNose 1600 calls 10-12 ms vs 4-5 ms for point+normal. Pure: head from tables identical to fresh (0 mm, same lip line).
  Compatibility OK by reading + their test: sanitizeParams fills noseTilt 32, no key renamed/removed, noseTilt unit 'deg' so scaleToFit leaves it alone. Label of noseShape changed to 'Round <-> triangle' (key same).
  Commit 02f6732 carries "Co-Authored-By: Claude Fable 5.2" + "Claude-Session:" trailers (brief: no trailers, no model names). No debug leftovers in src diff.
## Left to check
- fine sweep for jumps in placeNose (noseHeight/Width/Protrusion/Tilt in unit steps) [running next]
- other reviewer's check.log (tsc/lint/tests) for the checks block
- remove scratch tests from wt/c/client/tests (_cc*.test.ts) when done
- Probe 4 (_cc4.test.ts, cc4_new.json, an4.py): nose sliders in unit steps over the whole range on toony ferret, realistic rabbit, toony wolf, realistic cat. Nothing throws.
  F8 confirmed: Protrusion: nothing of the nose changes (tilt, D, W, H, centre, front, 3 outline edges all within 0.03 per step) for 9..35 on realistic rabbit (its default is 10), 19..35 realistic cat, 27..35 toony ferret.
  F11 Width dead at the top: nothing changes for 56..120 toony ferret (default 44.8), 64..120 r-rabbit, 84..120 toony wolf (default 67), 88..120 r-cat. (README says the nose is never wider than the tip can carry.)
  F5 confirmed again: Tilt dead 34..60 r-rabbit, 38..60 r-cat, 45..60 t-ferret, 52..60 t-wolf.
  F12 JUMP: noseShape 0.85 -> 0.90: dome height D drops 4.2 (t-ferret), 6.9 (t-wolf), 2.6 (r-cat) in one 0.05 step (typical step 0.15-0.3): NOSE_SAMPLES are dropped when their gauge passes 0.85 (headModel.ts placeNose `if (rho2 > 0.85) continue`).
  F13 JUMP/garbage: noseHeight 77 -> 78 realistic cat: D 34 -> 482 mm, centre moves 155 mm down / 249 mm back (surf() miss sentinel -far = -300 flows into c0, ey, ez, D); bottom outline edge jumps 12.6 mm (and +4.3 at 73->74); r-rabbit 77->78 D +8, toony ferret 87->88 bottom edge +11.3. Outline stays valid because the pad limit hides the dome.
- Probe 5 (_cc5.test.ts both codes): buildRegions over 24 bases + 48 variations near toony bear/otter/raccoon, realistic bear: max 206 ms (base 204), nothing throws -> the marking sliver guard holds, no stall seen.
  F12 pinned: noseShape 0.86 -> 0.87 (ONE slider step) on every base tried: nose front drops 1.9 mm toony wolf (8.06 -> 6.14; its default is 0.85), 1.6 t-ferret, 1.4 t-cat / r-fox, 1.2 r-cat, 0.9 t-rabbit; D 25.1 -> 17.7 t-wolf; side outline edge -2.2 mm. Noses at >= 0.87 (cat 0.92, rabbit 1) stand out about 30% less for the same Protrusion.
## Left to check
- (done) all planned items. Remaining only: tidy scratch tests in wt/c/client/tests/_cc*.test.ts (removed below).
- Probe 6 (_cc6.test.ts, cc6_new.json): mesh angles over the face (v 0.3..0.6: eyes, brows, cheeks) on the attempt's rows vs even rows, same surface: median x1.20 (p90) / x1.24 (p99), e.g. p99 realistic wolf 14.0 -> 18.0, r-deer 11.2 -> 15.2, r-raccoon 16.8 -> 20.4; back of head (v 0.6..0.95) x1.33 / x1.14 (values 2-5 deg). The cost of the denser front rows: mild.
- Checks taken from the other reviewer's run (../critic/check.log, sweep/sweep.txt, sweep24, patdiff.txt): tsc exit 0, lint 15 warnings 0 errors, build OK, 26 files / 566 tests passed; sweep 439 builds 22 FAIL 63 WARN (key bases), 1316 builds 69 FAIL 120 WARN (all 24); patterns: 20 new warnings by the tool's count, auto-split 78 -> 76, realistic wolf foam Muzzle side 0.119 -> 0.158.
- Scratch tests removed from wt/c/client/tests (git status clean; only the eval tools' _clay/_patstat remain). basewt/ in this folder is an export of 2dead80 (client only) with a node_modules symlink, safe to delete.

## STATUS: complete (leg 1). Final defect list, most important first
MAJOR  F1/F2/F4 snout front, lips, chin set back ~10 mm on every base; chin 5-10 mm shallower on rabbit/cat/bear; mouth corner moved on otter/rabbit/cat/bear; none of the sizes in the report.
MAJOR  F7 Chin recede dead at its low end; upright chin no longer reachable.
MAJOR  F12 noseShape 0.86 -> 0.87 pops the nose back 0.9-1.9 mm on every base (toony wolf default is 0.85).
MAJOR  F8 Protrusion dead from 9 on realistic rabbit (default 10); upper part dead on small noses.
MAJOR  F5 Tilt dead above 34..47 (no tested base reaches 60); right above the default on rabbit, otter, cat, dragon.
MAJOR  gates: sweep FAILs above the starting code (22 vs 13; 69 vs 35), more auto-split pieces on 8 bases, one new foam warning (engineers' own known issues, confirmed by the other reviewer's run).
MINOR  F11 Width dead at the top (56.. on toony ferret); F3 zStop moved 6-10 mm on 4 bases; F13 noseHeight >= 74..88 on short snouts: jumps of 4-13 mm and a 482 mm dome inside; F10 lip angle metric helped by the mesh rows, face rows x1.2-1.47 coarser, doc comment wrong; tests loose / single-base; F6 philtrum hint untrue; commit trailers; silent fallbacks.
POLISH F9 lip puff pop at 0 -> 0.01; comment slips; duplicated gauge code; many inline constants.
