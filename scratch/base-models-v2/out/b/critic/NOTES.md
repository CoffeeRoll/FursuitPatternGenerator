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
