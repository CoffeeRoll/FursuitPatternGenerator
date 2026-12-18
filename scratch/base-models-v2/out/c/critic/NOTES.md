# Critic notes, attempt c (look + behaviour review), leg 1
HEAD reviewed: 02f6732 (branch wip/v2-c). All outputs under out/c/critic/.

## Checked so far
- Brief read; reference photos and baseline sheet_1 viewed.
- eval.sh full started (log: eval_full.log).

## Findings
(none yet)

## Left to check
1. eval full numbers (metrics.txt, sweep/sweep.txt, patdiff.txt)
2. check.sh
3. sweepall (sweep24/sweep.txt)
4. clay sheets 1-4, curv sheet, puff1 sheet
5. app shots (fur colours front + 3/4, fluffy front; jaw open on two bases)
6. slider response / breaking (lip puff 0/0.5/1, nose sliders stepped, combos)

## Leg 1 progress log
- eval full: metrics.txt read (my own run). Defaults: tilt 32.7-46 (all 24 in 30-50), tri 0.33-0.56 (all canine/feline/mustelid/rodent bases >= 0.41; bear .35/.39, deer .35/.35, dragon .34/.33), lead 2.8-9.7, offP99 6.97-14.71 (only toony cat 14.71 > 12), offMax 11.2-40.4 (toony cat 40.4, toony ferret 25.17 marginal), frontNose true on all 24, buildMs 87/95.5/136 vs 99/107/147, meshMs 20/21/36 vs 23/26.5/37 (faster than baseline).
- sweep (8 key bases): 439 builds, 22 FAIL, 63 WARN (baseline 13 FAIL, 292 WARN). GATE "0 FAIL" MISSED and FAIL count is above the baseline. See sweep/sweep.txt, sweepdiff.txt.
- chain.sh started (scratch measurements -> scratch/critic.txt, clay renders -> sheet_*.png, app shots -> app_*.png, check.sh -> check.log, sweepall -> sweepall.log). chain.log has the stage times.
- Viewed clay sheets 1-4 (critic/clay/sheet_N.png), curv sheet (critic/curv/sheet_1.png), puff1 sheet (critic/puff1/sheet_1.png). First impressions (to be confirmed by close renders):
  * GOOD: every base has a clear rounded-triangle nose capping the top-front corner, visible from above, outline hugging the bulge; lobes are broad and smooth, one clean lip line, relaxed omega, no W spikes under the nose, no down-hooks seen at the corners.
  * curv (true surface): a fringe of short radial hatch marks ("comb teeth") along the lower-side rim of the nose on every key base (toony wolf, ferret, cat, base, dragon, realistic wolf, bear) -> compare with baseline clay0_curv.
  * realistic bear: lip pads end in an abrupt vertical step at the sides of the boxy snout (clay sheet_3 row 2 front, curv sheet row 8: red/blue bracket lines at the pad ends), at the default puff and stronger at puff 1.
  * realistic wolf / husky / base: two "knuckles" beside the philtrum with a diagonal fold on each lobe; subtle at default, obvious at lipPuff 1 (puff1 sheet row 6).
  * realistic rabbit curv: a thin crease on the centre line running from the bridge through the philtrum and on down the chin -> check against baseline.
  * toony cat: messiest lip zone (crease through each lobe where the muzzle meets the face, radial spikes) offMax 40.4 / p99 14.7 -> over target.
  * nose top edge reads flat-to-concave with swept-back corners (crescent from above) on wolf/husky/base/bear; reference has a gently convex top edge (polish).
- sweepdiff.txt (8 key bases): 17 FAIL only in new (15 nose-area on muzzleSlope=25 x6, muzzleWidth=60 x4, muzzleTaper=0.3 x2, muzzleHeight=180 x2, muzzleVertical=30 x1; 2 lip crossing on realistic rabbit muzzleLength=0 and muzzleVertical=30), 5 in both, 8 fixed.
- patdiff.txt: "20 new warnings/errors" by the tool's count; realistic wolf new foam warning Muzzle side 16% (0.119 -> 0.158); auto-split total 78 -> 76 but more on several bases.
- Baseline curv sheet viewed (v2/clay0_curv/sheet_1.png): baseline has the W spikes under the nose; radial spikes where muzzle meets face on toony cat/ferret are about the same as now (not worse); baseline nose rim has NO comb hatch -> the comb along the nose rim is new in this attempt (true surface).
- scratch/critic.txt (my scratch test, critic/_critic.test.ts = tools/_clay.test.ts + critic_append.ts):
  * defaults: built nose size / slider 0.93-1.01 (W), 0.95-1.01 (H) on all 24: good. Painted outline is 1.7-3.3 mm outside the line where the pad is 0.5 mm high (3.3-6.1 mm outside the 1.5 mm line); bulge beyond the outline <= 0.09 mm: nothing bare outside the paint, paint slightly generous (fillet toe).
  * lip line at defaults: down-hook into the mouth corner on realistic bear (-2.6 mm over last 12 mm, 26.5 deg turn 1 mm from the corner), realistic otter (-1.3 mm, 37.7 deg turn 6 mm from corner), toony bear (-1.0/-2.0 mm, gentle). Kink in the line on toony cat (38 deg front view, 26 deg 3D, ~14-18 mm from the corner) and toony ferret (29 deg at 35 mm from corner). Others <= 21 deg and |hook| <= 0.2 mm.
  * lip puff 0..1 (vertex movement vs puff 0, mm): ferret 5.2, wolf 6.2, cat 4.6, r-bear 7.1, r-wolf 7.9: grows at every 0.1 step. realistic rabbit saturates: 2.1 at 0.6 -> 2.7 at 1.0. Nose lead stays >= 2.8. At puff 1: offP99 14.2 ferret, 15.5 wolf, 18.1 cat, 14.2 r-bear (target ~12); offMax 29.3 ferret, 57.5 cat, 31.6 r-bear (target ~25).
  * combos (8 key bases): nothing throws. hugeNose(120x90)+tinySnout(60x50): lip-zone folds 105-167 deg on 5/8, A on toony dragon, X on realistic rabbit. narrowTallNose(20x90): folds 176-180 deg on toony ferret, toony cat, realistic rabbit; A on realistic wolf. hugeNose alone: toony cat 180 deg fold. len0: folds 176-180 on toony ferret/wolf/dragon, F on toony cat, X on realistic rabbit. wideFlatNose(120x15): built width only 31.6 (toony ferret) .. 61.9: width is capped hard when height is small. puff1+curve30+width1.6: no flags, offMax 24-41 (cat 69). tilt60+prot0: built tilt 33-51; tilt0: built 4-8 deg.
  * mouth sliders: lipWidth looks DEAD above ~1.05 on toony ferret and from 0.87 to 1.6 on realistic wolf (identical metrics) -> verify with vertex movement. philtrumLength identical for 33.3 and 40 on toony ferret and toony cat (dead top end). toony cat lipWidth 0.87: 72 deg kink in the lip line.
- nose slider stepping (scratch/critic.txt tail, scratch/steps.csv), default muzzle:
  * noseWidth DEAD: toony ferret 55..120 (built stays 53.8; default 44.8), realistic wolf 80..120 (75.1; default 60), toony cat 88..120 (89.4). Linear below that. The report's "only acts at far muzzle extremes" is not what I measure.
  * noseProtrusion saturates: pad thickness toony ferret 2.7 -> 9.7 over 0..35 but 9.4 -> 9.7 over 22..35 (dead), realistic wolf dead 26..35, toony cat dead 18..35.
  * noseTilt DEAD at the top: toony ferret 40..60 (built 44.0 -> 44.9), realistic wolf 46..60, toony cat 40..60. At 0 the built tilt is ~7 deg. noseTilt=0 gives lip-zone crease offMax 50 (toony ferret), 63 (toony cat).
  * noseHeight: responsive over the whole range (ferret, wolf). toony cat: JUMP of -8.8 mm in built height between slider 77 and 79, folds (offMax 180) at large heights on toony ferret and toony cat.
  * noseShape: tri -0.01 at 0 (round button OK) rising to 0.53 (ferret) / 0.52 (r-wolf) / 0.54 (cat) at 1: target >= 0.55 narrowly missed; nearly flat over the last 0.1-0.2; fast in the first 0.1 (0 -> 0.15). Shape also changes the measured tilt by ~9 deg (31 at shape 0, 40 at shape 1).
- steps.csv detail: toony cat noseHeight: lip-zone folds (offMax 176-180) from slider 55 up (default 26.9), and between 77 and 79 the built nose jumps (h 72.5 -> 63.7, w 41.2 -> 33.1, tilt 25.8 -> 34.9). toony ferret noseHeight: offMax > 35 from ~42, 180 at 75. Baseline sweep had toony cat noseHeight=90 at 75 deg (now 174), toony wolf 37 (now 50). Baseline FAILs at noseWidth=120 (toony ferret) and noseProtrusion=35 (toony cat, dragon) are gone (the clamps).
- Viewed sheet_puff.png (puff 0/0.5/1: lobes grow visibly at each step on ferret, wolf, cat; realistic bear's pads are flat slabs with square ends, worse at 1), sheet_shape.png (noseShape 0 = round button, default = rounded triangle, 1 = sharper; top edge straight in the nose's own view; upper corners sweep back into points in 3/4 on wolf), sheet_comboA.png (nose 120x90 on muzzle 60x50: nose becomes a saddle along the whole bridge, the painted outline has straight chords that do not follow the bulge, jagged tint edge, zigzag lip line -> broken look on all 4 bases shown; tilt 0/60 x protrusion 0/35 all sensible).
- App shots done (critic/app/*; all six errors.txt are []; dev server on 5203 was started by this review and stopped again). Montages: app_toony.png (BASE front / NEW front / NEW 3/4, Fur colours), app_real_jaw.png, app_fluffy.png.
  * In the app the noses read as rounded triangles on the top-front edge on all 8 bases shot, in Fur colours and in Fluffy fur; the :3 reads cleanly; nothing looks broken at whole-head scale. New noses look smaller from the front than the baseline ovals (part of the nose now lies over the top).
  * The "blocked" status chip (bottom left) and the Realistic Otter's blank white right eye in the Front shot are ALSO in the baseline shots (base/app/col5): not regressions of this attempt.
  * Wide noses (wolf) show swept-back upper corners ("wings") in the app too; reads as a cartoon dog nose, a matter of taste.
- follow.sh queued (runs after chain.done): comparison with the starting code's field (scratch/cmp.txt), dead-slider table on all 24 (scratch/critic2.txt), close renders (sheet_follow.png).
- Viewed sheet_comboC.png: lipPuff 1 + lipCurve 30 + lipWidth 1.6 -> ridges running along the TOP of the snout (realistic wolf, toony dragon q34), two small bumps above the nose (toony ferret), tall narrow philtrum spike; toony cat stays smooth. muzzleLength 0 -> nose outline degenerates to a flat-topped polygon with corner ticks (toony ferret, realistic wolf), a thin spike of the outline up the face on toony cat (the sweep's "frontmost not on the nose"), jagged lip line ends.
- Viewed app_crops.png (close crops of the DSF=2 app shots): without the jaw the nose/lobes/lip line are clean on toony ferret, wolf, cat, rabbit, realistic wolf, bear. WITH THE MOVING JAW ON (open 25): ragged (sawtooth) lower edge of the nose and a fan of radial pleats below the nose apex across the lobes on Toony Wolf, Toony Cat and Realistic Ferret (front), scalloped lower rim of the upper lip in 3/4; pale wedges at the mouth corners / strip under the upper lip that look like see-through gaps. -> compare with the baseline jaw shots (app_jaw_cmp.png) before rating.
- check.sh (critic/check.log): tsc exit 0; lint 15 warnings, 0 errors; build OK; tests 26 files, 566 passed.
- Viewed app_jaw_cmp.png (BASE vs NEW, jaw open 25, front crops; BASE 3/4): the ragged nose edge and the radial triangle fan with the jaw on are ALSO in the baseline (baseline realistic ferret is heavily faceted, worse than new; toony cat about the same). New is worse on the toony wolf: pleats under the nose apex on the white lobes and a scalloped lower lip rim in 3/4 (baseline rim smooth). NEW shows a pale band between the upper lip's lower rim and the top edge of the dark mouth lining on toony cat, realistic ferret (and thinly on toony wolf) that the BASE shots do not show -> checking pixel colours to confirm it is the background (see-through gap).
