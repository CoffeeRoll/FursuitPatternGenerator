# Code review notes, attempt A (leg 1)

HEAD reviewed: 62849719e310411a2342e81b2c7da0b66b7999a2 (branch wip/v2-a, base 2dead80)
Diffs saved per file in this folder (*.diff).

## Checked so far
- brief + REPORT.json read.
- headModel.ts diff read in full (1781 diff lines), once. Line numbers below are of the CURRENT file unless marked 'diff'.

## Findings
(severity | area | title | evidence | fix)

### From reading headModel.ts (to be confirmed by probes where marked PROBE)
- S1 (major?, robustness/sliders) Fixed-step shrink loops for the nose: constructor loop `W *= 0.85; H *= 0.85` up to 12 tries
  (diff ~l.409-681) and a second one after the tables `k = 0.8` up to 12 tries (diff ~l.746-770). Both scale width AND height
  together, so 1 mm more on one slider can make the whole nose 15-20 % smaller => jump while dragging. PROBE 1 mm steps.
  Also hard caps: W = min(noseWidth/2, 0.9*hwTip), H = min(noseHeight/2, 0.5*(hTop+hBot)) => dead stretch above the cap. PROBE.
- S2 (major?, nose position / code) The nose is no longer in the field's front pole: zFront is the bare snout's pole and the pad
  stands in front of it (zNoseFront). `size()` was patched, but every other consumer of zFront / frontLocate / paramOf sees the
  bare snout. frontLocate marches `sculpt` (no pad) then paramOf; on the pad the returned param's point() is shifted by lift*n.
  CHECK consumers by grep (printable base, bounding boxes, camera, picking).
- S3 (major?, outside nose/lips) Snout tip reshaped for everyone: front face is now a blunt cone leaning back 17 deg (LEAN 0.3,
  0.2 sideways) from an apex under the nose; apexZ depends on nose half-height, philtrumLength and lipCurve (mouth sliders now
  move the snout tip in z); the top-front corner radius under the nose (topR/topK) depends on noseHeight, overriding
  muzzleTipRound on the centre line. Report says "reshaped", gives no amounts. PROBE amounts vs base.
- S4 (minor/major?, outside nose/lips) raiseNormal is used for ALL bumps (brows, eye sockets, forehead dome, whisker pads), not
  only the lips: direction of raise now taken over a span 2|d|-1 mm. Changes eye sockets/brows slightly on every base. Report
  mentions it only inside the lip paragraph. PROBE amount.
- S5 (minor, outside) yFaceLow clamp: muzzleVertical below (yFaceLow - hm0) is dead (reported). CHECK whether any default base is clamped.
- S6 (minor, outside) muz(): interior distance of the boxy cross-section changed (dR<0 branch); sculpt(): cheek/tuft fillets fade
  within 32 mm of the apex; hull(): rows mirrored past both poles (the BACK pole too). All small, none quantified in the report.
- S7 (perf) the nose fit in the constructor does ~600 ray marches per attempt, up to 13 attempts; second loop re-traces. PROBE time at
  noseWidth=120/noseHeight=90. featured(): raiseNormal costs 6 hull evals per displaced point instead of 2 (4 extra when |d|>0.75 mm).
- S8 (code) HeadModel fields set inside the retry loop are mutable non-readonly with dummy initialisers (apexY, topR, ...);
  `noseFrame` (readonly) reassigned in the second loop but `noseY` and frame origin are not updated after shrinking about bTip (harmless?).
- S9 (code) zNoseFront only sampled on the centre line (theta 0 and PI, 41 samples back 24 mm): assumes the pad's foremost point is on x = 0.
- S10 (lip) side part of the sheet reaches yCorner "at a slope": slope discontinuity of the sheet at z = zCorner (pads are faded out there, so OK);
  tracer falls back to a slice-by-slice search when stepping fails; if neither finds points the line jumps straight to the mouth corner (no guard/test?).

## Left to check (in order)
1. headModel.ts diff (model: nose frame, gauge, dome, lift, traceNose, lipLevel, lipDisp, buildLip, raiseNormal, yFaceLow clamp, constructor purity, shrink loop)
2. regions.ts, params.ts, baseStyle.ts
3. headGeometry.ts
4. tests (noseAndLips, mouthLip, vision), README
5. probes: old design load, 1 mm slider stepping (nose W/H/protrusion, lipPuff), surface diff vs base away from nose/lips, timing, purity (tables passed in)

## Progress log (leg 1)
- Read: regions.ts, params.ts, baseStyle.ts, headGeometry.ts diffs; noseAndLips.test.ts, mouthLip.test.ts, vision.test.ts diffs.
- The other reviewer (critic/NOTES.md) already measured: 1 mm stepping on toony wolf + toony cat (no jumps there; dead stretches F4-F7),
  shape change outside nose/lips (their F3), sanitizeParams -> 36, sweep24, timing at defaults. Not redone here.
- Probes launched (scratch test _critic_code.test.ts, copy in this folder; outputs in critic_code/base and critic_code/new):
  A = numbers in both codes (zStop, ycm, cranium grid points) ; B = old design + rebuild from tables ; C = 1 mm stepping on
  realistic ferret / realistic dragon / toony rabbit / realistic fox ; D = 90 random slider combinations (validity + 1 mm jump) ;
  E = alignEyes with the held snout + mesh rows.

### Findings from the smaller files and the tests (reading)
- R1 (minor, robustness) regions.ts ~l.565-581: polygon-clipping errors are swallowed with bare `catch {}`: on a throw the marking is
  silently NOT applied to that panel (`next.push(r); continue`) or goes without its slivers. No warning, catches everything.
- R2 (minor, code) meshRows + MESH_FRONT live in headModel.ts (the model knows about the render mesh); same nv => rows elsewhere on the head
  are further apart (amount: probe E). guide/renderSteps.ts uses 60x50 and 160x130 meshes: also changed.
- R3 (ok) grep: frontLocate has no users outside headModel.ts; zFront users (regions, furSeams, neckSkirt, mouth, jawHinge) use it as the chart's
  front pole, which is still right. So S2 is at most polish (public helpers frontLocate / paramOf ignore the pad).
- R4 (ok) lipCurve slider max 30; toonified values <= 13.4: in range. noseTilt def: 0..60, default 36, unit 'deg', hint OK (long but plain).
- T1 (minor, tests) vision.test.ts: the ferret case used to pin the 'eyes' fallback (mode === 'eyes', muzzle untouched); now either mode passes
  and the fallback branch may no longer be exercised by any test. In 'face' mode the result's muzzleVertical is now pushed below what the
  face can hold (dead zone) - check probe E.
- T2 (minor, tests) noseAndLips.test.ts: 'straddles the corner' pins the frame normal = the slider value (tautology); the real checks are the
  top/bottom normals and the depth seen from above (good, would fail for a forward button). Lip smoothness thresholds pin today's values
  (p99 < 16, sharpest < 28; toony cat special-cased 20/55; puff 1 and slider extremes allow single edges up to 65 deg although the test is
  named 'do not fold over'). No test for: slider continuity, rebuild from tables giving the same nose/lip, lipPuff doing something above 0.5.
- T3 (ok) mouthLip.test.ts change is a fair update (sample further from the line, expects > 4 mm, crease level < 1 mm): not weakened.

## PROBE RESULTS (leg 1) - files: new/probeB.txt, new/probeC.txt(+json), new/probeD.json, new/probeE.txt, base|new/probeA.json, base|new/probeF.txt
Scratch tests: _critic_code.test.ts (A-E), _critic_code2.test.ts (F); base = out/a/basecopy (== 2dead80).

### CONFIRMED DEFECTS
- P1 MAJOR (close to blocker; brief's checklist "the stop search must not land on the nose pad"): findStop() is unchanged from the
  starting code (largest upward bend of the top line, searched from zFront - 0.25*(zFront - zFace) - 5 backward) but the pad now lies on
  the bridge, so its back edge (the toe hollow) wins the search. new/probeF.txt "stop" lines: noseHeight = 90 alone moves zStop onto the
  nose's top edge on toony husky 157.4 -> 191.4, toony raccoon 146.8 -> 183.8, toony wolf 154.1 -> 214.8, realistic base 160.8 -> 206.1,
  realistic husky 163.6 -> 214.9 (+34 .. +61 mm); noseTilt = 60 alone on toony bear 153.0 -> 176.0; both together on 19 of 24 bases.
  Starting code: zStop constant under those sliders (toony fox 152.6 throughout). zStop feeds the stop seam (regions.ts:161), the mouth
  corner and zSeamCorner (headModel.ts ~l.1001-1013). The sweep does not look at zStop, so "0 FAIL" hides it. Fix: search the top line of
  the sculpted head (hull, no pad) or start behind noseOutline[0].z.
- P2 MAJOR lips switch off when the nose has little lead: buildLip caps amp by PAD_ROOM * (room behind zNoseFront - NOSE_LEAD) and sets
  lipShape = null when amp <= 0.05, which also removes the crease/tuck. new/probeF.txt "lip pad height": at lipPuff 0.5 and noseTilt 60,
  NONE for every protrusion 0..6 on toony cat, toony rabbit, realistic rabbit, toony wolf; at the default tilt, NONE at protrusion 0 on
  cat + both rabbits, and the pad height follows nose protrusion (toony cat 1.69 / 2.60 / 3.86 / 4.87 mm at protrusion 1 / 2 / 4 / 6).
  Starting code: 5.00 in all 40 cases. Fix: keep the tuck when the pads are held; make room by leaning/lowering pads, not by removing them.
- P3 MAJOR the snout's lowest position: ycm = clamp(muzzleVertical, max(-0.68 B, yFaceLow - hm0), ..) (headModel.ts ~l.525). Built snout centre
  at muzzleVertical -110, starting code -> new: toony cat -96.9 -> -57.9 (default -55: 2.9 mm of travel left, was 42), toony rabbit -96.9 -> -58.0,
  toony ferret -91.1 -> -58.2, raccoon -60.9, otter -62.7, fox -63.4, deer/dragon -68.4, husky/wolf -70.9, bear/base -73; realistic -58.4 .. -76.0.
  So the bottom 34-52 mm of the slider (range -110..30) is dead (was 13-21 mm), a saved design with a lower snout loads up to 39 mm
  higher, and alignEyes('face') now writes values inside the dead zone (new/probeE.txt: toony ferret -46 -> -81 while the snout is built at
  -58.2; realistic ferret -89 built -59.6; toony cat -72 built -57.9; toony wolf -74 built -70.9). No default base is clamped (probe A: ycm unchanged on all 24).
  vision.test.ts was relaxed to accept this. Report mentions the clamp, not the amounts, old designs or alignEyes.
- P4 MAJOR/MINOR (performance, not seen by buildMs gate): the page rebuilds the model from the worker's tables on every drag
  (designHead(d, tables)): median 34.4 -> 45.0 ms toony wolf, 31.0 -> 45.3 toony cat, 27.7 -> 41.9 realistic ferret, 30.9 -> 43.5 realistic fox
  (+31 .. +51 %, +11-14 ms on the main thread; base|new/probeF.txt). The nose fit (hundreds of ray marches), traceNose, the lip tracer and
  the pad-room scan all run again there. Fix: pass the fitted nose and lip line along with the tables, or cut the marches.
- P5 MINOR stop at the defaults: zStop +9.0 mm on toony fox (152.6 -> 161.6) and +9.6 on realistic husky (154.0 -> 163.6), -2.4 realistic deer,
  within 2 mm elsewhere (probe A). Not the nose (its top edge is 68 mm further forward): the argmax of a flat bend. Not in the report.
- P6 MINOR dead stretches (hard min() caps; other bases than the other reviewer stepped; new/probeC.txt): protrusion flat from about 12 of 35
  (realistic ferret rise 9.7 from 12, realistic dragon 8.1, toony rabbit 8.9, realistic fox 8.8 = its default 12: dead above the default);
  width flat from 47-48 of 120 on realistic ferret (41.5) and realistic fox (40.7), defaults 40 / 42 build 36.4 / 37.5 (9-11 % under the slider);
  height flat from 57-58 on ferret / fox, 66 toony rabbit, 75 realistic dragon.
- P7 MINOR lip line at combined sliders: 5 of 90 random combinations have a hairpin (turn 81-174 deg between two of the 72 points); in the
  starting code 4 of those 5 are as bad (170, 79, 151, 128) and 1 is clean (realistic base #79: 14 -> 84 deg). So not a regression overall, not fixed either.
  Also lip.frontStart = 1 on the DEFAULT realistic otter (starting code 18): the "front curve" runs to the mouth corner. Consumers not checked.
- P8 MINOR mesh rows (new/probeE.txt): 45-69 of 170 rows are packed over the snout front; elsewhere rows are 1.19x (realistic fox), 1.26x (toony wolf),
  1.35x (toony cat) further apart than before (eyes, brows, cheeks, back of head; also the 60x50 and 160x130 guide meshes).

### CHECKED AND FINE
- No jump in 1 mm steps of noseWidth / noseHeight / noseProtrusion on realistic ferret, realistic dragon, toony rabbit, realistic fox (largest step
  1.0 mm per mm; H does not move when W is stepped) and none for +1 mm at 90 random combinations: the fixed-step shrink loops (x0.85, x0.8) are
  not reached in practice (the min() caps and span() act first). Latent only.
- 90 random combinations of muzzle + nose + mouth sliders on random bases: nothing throws, front pole >= 1.5 mm inside the outline every time
  (least 2.0), outline never crosses itself in the chart, no non-finite vertex, no slow build (max 147 ms vs median 111).
- Rebuild from tables is bit-identical (nose outline, lip line, frame, 300 random surface points) on 6 cases incl. extremes: constructor is pure.
- sanitizeParams: missing noseTilt -> 36, junk -> 36, out of range clamped; no other key changes. No key renamed/removed (params.ts diff: +2 lines).
- Cranium behind the face line unchanged on most bases (grid of 1025 points: max move < 0.5 mm on 19 of 24). Larger only at the row next to the
  face on short snouts: toony rabbit 2.58 mm, realistic rabbit 1.83, realistic dragon 1.28, realistic cat 1.00 (underside where snout joins face; brow on dragon).
  raiseNormal therefore changes brows / eye sockets by well under 0.5 mm: S4 is not a problem.
- Whole head length (to the nose tip) is 1.4-4.8 mm shorter than before at the same muzzleLength (zFront -4.6..-10.5, pad +3.2..+7.3 in front of it).

## Left to check (leg 2, if any)
- threshold of the stop jump in 1 mm steps (how near the defaults), and what regions/seams do when zStop is on the nose edge
- consumers of lip.frontStart when it is 1 (regions.ts, furSeams.ts, mouth.ts)
- lips at noseTilt 40-60 with the DEFAULT protrusion (only protrusion 0..6 probed)
- readability pass of buildLip tracer / dead fields; git log trailers (engineers say legs 2-4 commits carry them)

## PROBE G (base|new/probeG.txt; scratch test _critic_code3.test.ts) - leg 1, final
- P1 thresholds (1-3 mm scans): the stop jumps onto the nose's top edge at noseHeight ~56 on toony raccoon (default 31.4; 146.8 -> 185.7),
  ~70 realistic base (163.0 -> 211.5), ~74 realistic husky (-> 218.3), ~78 toony wolf (161.9 -> 214.7); at noseTilt ~46 on toony bear
  (default 36; 153.0 -> 179.8). zMouthCorner / zSeamCorner did not move in those scans; regions.ts:161 zStopSeam = clamp(eyeZMax+10, zStop, ..)
  takes zStop as its lower bound. Pattern / seam result with the stop on the nose NOT looked at.
  Also unstable before that: realistic husky stop 153.5 at noseHeight 30-32, 163.5 from 34 (its default 38), 155.5 from 64; toony wolf +8 at 54.
- P9 MAJOR lip.frontStart / lip.lobe degenerate on two DEFAULT bases: realistic bear 1/2 (starting code 5/43), realistic otter 1/2 (18/46);
  toony otter 1/37 (2/42, inherited). buildLip (headModel.ts:1316-1327, 1381-1382): the scan from the split outward never meets x >= xJoin or a
  side-facing normal, so the "front curve" runs to the mouth corner, and the lowest point of the line is the corner itself. mouth.ts:48-50
  places the canines at lerp(arc[frontStart], arc[lobe], 0.4): 0.02 of the line from the corner on both (was 0.29 / 0.44; other bases 0.44-0.84).
  meshRows (headModel.ts:2384) also takes the whole line as "front". Not viewed in the app.
- P2 more: at the DEFAULT protrusion the Tilt slider lowers the pads: toony cat 4.87 / 4.10 / 3.32 / 2.21 / NONE at tilt 36 / 42 / 48 / 54 / 60;
  realistic rabbit 3.03 (already capped at the default: lipPuff 0.5 asks 5) / 2.42 / 1.83 / 0.50 / NONE; realistic fox 5.00 -> 1.98; toony ferret 5 -> 2.14;
  toony wolf 5 -> 3.50; toony bear 5.00 throughout. Nose lead at tilt 60: 1.2-2.4 mm.
- Commits: 16 lines in the 12 commit messages match co-authored / session / tool names (brief: no trailers). Code diff: none.
- regions.ts has 8 bare `catch {}`; 6 were there before, so the 2-3 new ones follow the file's habit (still silent).
- Other reviewer's logs (critic/): check.log tests 26 files / 441 passed; sweep 440 builds 0 FAIL 60 WARN; sweep24 1318 builds 0 FAIL 123 WARN;
  patdiff toony:base pieces 22 -> 24, auto-split 1 -> 3, cheek re-split lower/upper instead of back/front.
- Scratch tests removed from wt/a/client/tests and basecopy (copies kept here). git status of the checkout: clean.

## Line numbers (current headModel.ts): constructor 501; snout clamp 533; nose caps 595-596; retry loop 606-878 (W *= 0.85 at 875);
rise 783, area cap 848; second shrink loop k = 0.8 at 1025; traceNose 1061; buildLip 1101; rFront 1151; frontStart/lobe clamps 1381-1382;
pad room cap 1422; lipShape null 1426; raiseNormal 2001; meshRows 2381 (MESH_FRONT 278); findStop 2544.

## STATUS: leg 1 went through the whole list (complete). Severity order: P1, P2, P3, P9, P4 (major); pattern cost (major, engineers' own);
P5, P6, P7, P8, tests T1/T2, code structure (minor); README / catches / trailers (polish).
