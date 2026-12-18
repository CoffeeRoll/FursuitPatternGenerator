# Critic notes: attempt B (wip/v2-b @ 103e36d), look-and-behaviour review

Scratch output: this directory. Nothing in the checkout is edited (only tests/_* scratch files).

## Plan
1. refs + baseline sheets  2. eval.sh full -> critic/ (clay, curv, puff1, sweep, patstat)  3. check.sh
4. app shots on port 5202 -> critic/app*  5. break-it renders -> critic/brk*

## Status log
- [start] checkout clean at 103e36d. eval.sh full started in background -> critic/eval.log
- eval.sh clay/curv/puff1/sweep done (patterns still running). metrics.txt = report's numbers (tilt 32.8-37.2, tri 0.2-0.57,
  lead 2.3-7.7, offP99 6.8-13.7, offMax 12.5-33.5; ms median 123.5 vs 107 = +15 %, mesh 26 vs 26.5).
- sweep: 440 builds, 1 FAIL (realistic:bear muzzleWidth=60 nose area ratio 1.41), 51 WARN. Gate says 0 FAIL -> failed gate.
  Rows that got WORSE than baseline (offMax): toony cat noseHeight=90 177 (was 75), toony cat philtrumLength=40 179 (88),
  realistic rabbit muzzleVertical=30 180 (82), toony cat nosePosition=0 179.8 (new slider), realistic bear noseHeight=90 45 (29),
  toony ferret noseHeight=90 36 (21). muzzleVertical=-110 ~180 on most bases is inherited (baseline same).
- Seen: clay sheets 1-4, curv sheet, puff1 sheet. First impressions:
  + nose = rounded triangle on canines/ferret/raccoon; caps corner in side view; band from above. Good.
  + curvature: lips are clean bands, the W spikes are gone; radial fillet streaks same as baseline.
  ? toony cat / toony rabbit / realistic cat / realistic rabbit: nose bottom apex looks sharp (cusp?) -> check 520px
  ? realistic cat, realistic rabbit front: lumpy muzzle around nose (bumps beside nose, ridge to bridge) -> check 520px
  ? lip line hooks sharply downward at the outer end of the front part in front view (base, bear, dragon, otter, husky, wolf realistic)
  ? lobes are low/flat on canines (wolf, fox, husky): 'plump'? lipPuff=1 sheet looks barely different from default -> measure
  ? side view: nose sits as a knob above the bridge line (toony base, bear) -> check
  ? realistic wolf nose: flared top corners / concave sides
  ? realistic rabbit curvature: blue centre-line crease on chin and bridge
- eval.sh finished. patdiff: auto-splits 78 -> 24, never more on any base; "2 new warnings" = realistic dragon Brow (fur) 16 % -> 19 %
  (same warning, number moved). Pieces worse by > 0.03: Lower jaw (realistic rabbit 0.013->0.096, toony otter 0.018->0.097,
  realistic otter 0.023->0.078, realistic cat 0.013->0.065), raccoon Muzzle side 0.025->0.077 / 0.046->0.100, toony ferret foam
  Cheek 0.086->0.116, realistic cat Head top strip White muzzle 0.076->0.111. Back of head (fur) toony base 0.089->0.117,
  toony otter 0.095->0.111 (far from the change: claimed re-sampling noise). All under the 15 % warning.
- check.sh started in background -> critic/check.log
- check.sh DONE: tsc clean (exit 0), lint 15 warnings / 0 errors, build OK, tests 27 files / 530 passed (critic/check.log).
- Lip pad height constants: baseline amp = lipPuff*10*min(1,xEnd/25) (5 mm default, 10 max); new amp = lipPuff*6.4*min(1,xEnd/40)
  times size^2 (room to nose) -> pads at most 64 % of before; to measure (padMax in my combo sweep).
- params.ts: noseShape label still 'Triangle <-> round' with 0 = round, 1 = triangle (inherited), now next to 'Front <-> top' (0 = front).
- Scratch tool: critic/scratch/_critic.test.ts (copy of tools/_clay.test.ts; SWEEP=1 COMBOS=/abs/combos.json runs each combo on each
  WHO base and adds: polys/rings, theta flips, poleMm, minAng (cusp), bareMm/bareN (bulge outside paint), flatFrac (paint w/o bulge),
  padMax/tuckMin (lip pad mm)). Copied to wt/b/client/tests/_critic.test.ts (untracked scratch). combos: scratch/combos_break.json (71).

## Takeover (second critic session, started 05:58 UTC)
- Checkout still clean at 103e36d (HEAD commit 02:34), so the eval.sh (02:52-02:56) and check.sh (02:59) results above are for the
  code under review; reused, not re-run (timing re-measured separately, see below).
- brk/sweep.txt (864 builds: 37 FAIL, 448 WARN) was produced by the first session but not analysed. To do: analyse it; 520 px looks
  at the doubtful bases; app screenshots; clay renders of the break cases; timing.
- [2nd session] Looked at refs, baseline sheet 1, new clay sheets 1-4, curv sheet, puff1 sheet; cmp/*.png = my 480 px composites.
  Lips: curvature clean (W spikes and centre kink gone; fillet streaks about as baseline; realistic rabbit centre-line crease is inherited).
- scratch/_crit2.test.ts (old model = tests/_baseHeadModel.ts left by the engineers, new model, same process) -> scratch/crit2.json:
  * build time interleaved on an idle machine: old 108.2 ms, new 114.8 ms median = +6 % (per base +2..+16 %). Speed gate OK.
  * pad height (max lipDisp): default old 2.9 / new 2.8 mm (same); at lipPuff=1 old 5.8, new 2.6 (toony base): the slider does nothing
    above 0.5 and goes slightly DOWN on base, bear, cat, deer, otter, raccoon (size^2 term). Dead / non-monotonic slider.
  * lip line: split under the nose is 10-20 mm higher than before (toony base -57.0 -> -42.4, dragon -57.2 -> -36.6), mouth corner
    unchanged -> the line now falls toward the corner: front-start minus corner y: toony base -5.2 -> +10.5, realistic base 7.4 -> 22.7,
    realistic dragon 6.3 -> 33.0, husky 6.4 -> 21.9. Shows as down-hooks at both ends of the line in the front view (downturned mouth).
- First looks at 480 px: nose triangle good on canines; small noses (cat, rabbit) have a sharp bottom tip and tight top corners,
  realistic wolf / cat / rabbit sides concave; realistic rabbit has a boxy pedestal round the nose. Side: nose proud of the bridge (ok).
- APP (port 5202, server stopped again): app/colT, colR (Fur colours DSF=2 ZOOM=5 Front+3/4), colZ3T/colZ3R (ZOOM=3, 3/4 Side Top),
  flufT/flufR (Fluffy Front), jawT (wolf, cat OPEN=25), jawT2 (generic base, dragon OPEN=25), jawFluf. errors.txt = [] in every run.
  Composites: app/colT_front.png, colT_q34.png, z3_close.png, fluf_front.png, fluf_cmp.png, jaw_close.png, jaw2_close.png.
  + noses read as rounded triangles in front and 3/4, cap the corner; looks like a made nose. Ferret/wolf/cat/rabbit good.
  - dragon + bear + generic base: mouth line now flat across the front with down-hooks at the ends (frown); dragon gets green
    'fangs' beside the mouth (fluf_cmp.png, colT_front.png). Baseline had a level / slightly smiling line.
  - MOVING JAW REGRESSION (verified against a baseline copy served on 5202 from critic/basewt = git archive 2dead80):
    app/jaw_base_vs_new.png, jaw_cat_base_vs_new.png. New: white see-through band between upper lip and mouth lining on toony
    generic base and dragon at 25 deg, bow-tie crossing lining with black see-through patches on toony cat; baseline: none.
    Jaw closed, fluffy cat: more red lining pokes out at the centre and at both ends (app/jawfluf_cmp.png).
  + moving-jaw nose outline is clean now (baseline: ragged star) -> keep splitHead.ts work.
  = fluffy specks at the front pole on the rabbit nose are in the baseline too.
- critic/basewt = private baseline copy (git archive 2dead80 + hard-linked node_modules, cache dirs removed). Not a git worktree.
- TODO: break-it clay renders; baseline numbers for the break combos (which folds are inherited); the 'threw' case.
- Official sweep vs baseline (my comparison of sweep.json): fold-overs (offMax > 120) 72 -> 16; 12 of the 16 inherited, 4 new:
  toony cat noseHeight=90 (75 -> 177), toony cat philtrumLength=40 (88 -> 179), toony cat nosePosition=0, realistic rabbit
  muzzleVertical=30 (82 -> 180; rendered: baseline far worse there, cmp/brk_rabbit_mv30.png). Renders cmp/brk_newfolds.png: only small
  specks at the lip line on cat noseHeight=90; not serious.
- Standard sweep on the 16 bases OUTSIDE the key set (critic/sweep16/sweep.txt): 878 builds, 19 FAIL, 87 WARN.
  16x 'nose area does not fit outline' (deer muzzleWidth=60/muzzleTaper=.3/muzzleSlope=25/noseProtrusion=35, fox + raccoon
  noseShape=0, fox muzzleSlope=25, toony bear muzzleWidth=60...), 1x toony rabbit muzzleVertical=-110 nose region EMPTY,
  1x THROW: toony bear chinRecede=1 (buildRegions: polygon-clipping 'Infinite loop ... sweep line'); also at 0.98.
  Baseline on the same bases (critic/sweep16_base, 7 keys): 17 FAIL (lip line crosses itself at muzzleVertical extremes, etc.) but NO
  throw at toony bear chinRecede (scratch/chin_basewt.json: 0 problems in 168 builds; scratch/chin_b.json: 2).
  -> all 24 bases: 20 FAIL in the standard sweep, not 1.
- Throws at multi-slider extremes (scratch/throw_*.json, 264 builds each): new 1 (realistic cat, 5 sliders), baseline 1 (realistic otter,
  6 sliders): same class, not new.
- Break renders (brkclay/, cmp/brk_bear_huge.png): realistic bear muzzleWidth=60 = a clean thimble over the narrow tip (egg, not a
  triangle), heuristic FAIL only; huge nose on tiny snout holds (teardrop, small lip wiggles).
- TODO: app behaviour at toony bear chinRecede=1; clay for nosePosition x protrusion, lipPuff+curve+width, muzzleLength=0, puff series.
- THROW in the real app (verified, port 5202, scratch/slider.cjs + scratch/inpage.cjs): Toony Bear, Chin recede = 0.98 ->
  console 'Region build failed Error: Unable to find segment ... in SweepLine tree' (app/chin/bear_chin098_log.json); the viewport
  catches it and keeps the old paint. In Node it throws at 0.98 and 1.0; in Chromium at 0.98 only (knife-edge polygon clipping).
  Baseline: no throw at any chinRecede 0.6..1 on any base (scratch/chin_basewt.json), no throw in its sweeps.
- Server stopped (both wt/b and critic/basewt).

## Final entries (second critic session, after the context reset)

- Residual lip crease: cmp/curv_cat_ferret_low34.png. Toony cat and ferret: W spikes at the lip are gone; what is left is a
  short crease from the nose corner to the lip and the usual fan streaks where the muzzle meets the cheek (as baseline).
- Realistic bear, default: lip line has a hairpin at the mouth corner (corner -> next point steps back 4.6 mm in z, then
  turns 175.8 deg; baseline 97.8, every other base <= 26.4). Small spur in the app: app/bear_corner.png.
- Nose plan radii (scratch/plan.txt): tip radius 0.207 of the box at shape 0.6, 0.099 at 1.0 -> about 10 mm on toony base,
  7 mm toony wolf, 4.3 toony cat, 2.4 realistic cat, 1.7 realistic rabbit. No cusps at defaults (min corner angle >= 94 deg).
- Lip puff: pad height new 2.8 mm at 0.5 and 2.6 mm at 1 on toony base (baseline 2.9 -> 5.8): cmp/puff_series.png.
- noseShape = 0 on fox / raccoon / wolf: clean round dome, one outline (cmp/brk_noseshape0.png). The sweep FAIL
  "nose area does not fit its outline" (ratio 1.41-1.52) is the heuristic tripping on a domed nose, not a visible break.

### Moving jaw (the worst finding)
- App, OPEN=25, Front: backdrop colour (#eef0f4) shows through the head between the upper lip and the lining.
  Backdrop-coloured share of the mouth box: toony generic base 6.3 % -> 24.9 %, toony dragon 5.0 % -> 27.5 %
  (app/jaw_base_vs_new.png). Cause: the front of the lip line is 10-20 mm higher, the lining (mouth.ts, mouthGeometry.ts,
  both unchanged) has a back wall that turns with the jaw and nothing above it; baseline hid that slot behind a low lip.
  Straight-on raster (scratch/_crit5.test.ts, jaw_b.json vs jaw_basewt.json): unlined part of the opening
  toony base 2043 -> 3760 mm2, toony cat 649 -> 2045, toony wolf 1115 -> 2945, toony rabbit 1455 -> 2836.
- Dark triangles inside the open lower jaw (generic base, wolf, cat: app/jaw_base_vs_new.png, app/jaw_wolf_low.png,
  app/jaw_cat_base_vs_new.png) are real mesh errors: the lower-jaw mesh has triangles that bridge the dip of the lip line.
  scratch/_crit7.test.ts, jawmesh_b_all.json vs jawmesh_basewt_all.json: longest jaw-mesh edge at the front 37-71 mm on
  22 of 24 bases (baseline 4-11.5 mm on all 24); more than 200 mm2 of jaw mesh above the lip line on 18 of 24 bases
  (toony otter 1451, toony base 1099, toony husky 972, toony bear 947; up to 7.9 mm above the line).
  Root cause: client/src/pattern/meshPiece.ts, the keep-test after the Delaunay step (about line 217) takes the centroid
  of the (u, v) parameters, while with the new `plane` option the triangles are chosen on the flat front map. Near the
  front pole the two disagree, so hull triangles in a concavity of the outline are kept. Only splitHead.ts passes `plane`
  (viewport moving-jaw mesh), so the pattern is not affected.
- Moving-jaw mesh build time (buildSplitHead), two runs each: x1.25 to x2.73, median x1.68 (+30 to +170 ms;
  toony cat 98 -> 268 ms); triangles +27 to +73 %. Regions build with the jaw on is about 13 % faster.

### State at the end
- Dev server on 5202 stopped (curl gives 000); no vite / vitest / chromium of mine left.
- Tracked files untouched (git status clean at 103e36d). My scratch tests in wt/b/client/tests/_crit*.test.ts are ignored files.
- Removed my own copies of _crit2 ... _crit7.test.ts from wt/b/client/tests/ again (originals stay in critic/scratch/;
  to rerun one, copy it to client/tests/ and run `OUT=/abs/out.json npx vitest run tests/<name>`; the same files run in
  critic/basewt/client for the baseline). _critic.test.ts (first critic session), _clay, _patstat, _baseHeadModel.ts left as found.
