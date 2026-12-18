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
