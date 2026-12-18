# Base models v2: nose shape, nose position, smooth lips

This is the shared brief for everyone working on this round. Read it fully before you start.

## 1. What the user asked (their words)

> "I'd like to take another swing at improving the base models. Currently the noses aren't
> triangular enough and the more I'm the front of the snout than on the top-front edge? And the :3
> style looks a little wrinkley. Can you make a new branch and give a good try for improving these
> base models? I'd like to compare them to the work that [was done before] and see what needs to
> improve before this product can ship."

How we read it (the second sentence is garbled by autocorrect):

1. **Nose shape.** The noses read as ovals / buttons. They should read as a *rounded triangle*:
   a wide, gently rounded top edge, sides that converge, and a narrower rounded apex at the bottom
   that runs into the philtrum.
2. **Nose position.** "they're more on the front of the snout than on the top-front edge": today
   the nose is a button stuck on the front face of the muzzle. It should sit **on the top-front
   edge**: straddling the corner where the bridge of the snout turns down into the front face, so
   it caps that corner in side view, shows clearly from above, and its top edge is at the top of
   the muzzle in the front view.
3. **The ":3" mouth** (the ω-shaped upper lip with its two pads) looks wrinkly. The pads should be
   two clean, smooth, plump lobes with one clean lip line; no ridges, folds, facets or streaks.

The product is a fursuit head designer (a web app): the user picks a base (12 species, each in a
Toony and a Realistic style), adjusts sliders, and gets a sewing pattern for the fur, foam pieces,
a 3D-printable base, and so on. "Base models" = the head shapes of those 24 bases. The user will
compare this round with the previous one side by side, in the app.

## 2. References (look at them)

- `/tmp/claude-0/s/720324897355/scratchpad/v2/ref/ref_23878_5.png` : a toony fursuit head. Pink
  rounded-triangle ("shield") nose at the very top of the muzzle front, wrapping over the
  top-front edge; a short philtrum; two big smooth white muzzle lobes forming the ω; a small lower
  lip below. **This is the target look for the Toony style.**
- `/tmp/claude-0/s/720324897355/scratchpad/v2/ref/ref_23878_4.png` : a real ferret. Rounded
  triangle nose at the top-front tip of the snout, facing forward-and-up; philtrum; upper lip
  lobes; small chin. Target for the Realistic style.

## 3. Where things stand (measured on the code you start from)

Rendered without fur ("clay"), all 24 bases: `/tmp/claude-0/s/720324897355/scratchpad/v2/base/clay/sheet_1.png` … `sheet_4.png`
(columns: front, three-quarter, side, top; the nose is tinted, the lip line is red).
Mean curvature of the true surface (red = convex, blue = concave):
`/tmp/claude-0/s/720324897355/scratchpad/v2/clay0_curv/sheet_1.png`.
The app itself (fur colours view): `/tmp/claude-0/s/720324897355/scratchpad/v2/cur_col_front.png`,
`cur_col_34.png`, `cur_side.png`, `cur_top.png`, and `cur_fluffy.png` (fluffy fur) in the same folder.

Numbers (file `base/clay/metrics.json`; definitions in section 7):

| | baseline over the 24 bases |
|---|---|
| nose tilt (mean nose normal above straight-ahead) | −4.5° … 9°: the nose faces straight forward |
| nose triangularity | 0.04 … 0.29 (an ellipse is 0, a sharp triangle 0.67) |
| lip zone dihedral angles off the lip line, p99 / max | 10–40° / 17–177° : folds and ridges |

Root causes found so far:

- **Shape.** `buildNose` (regions.ts) draws `x = W·sin φ·(1 + 0.32·s·cos φ)`: at most 0.28
  triangularity at `noseShape = 1`, and `toonify` (baseStyle.ts) multiplies `noseShape` by 0.8.
  The bulge itself (`noseField` in headModel.ts) is an ellipsoid with a mild width warp.
- **Position.** `noseY = tipCenter + hm0·taper·0.45` and the ellipsoid is pushed out along +z from
  the front face: a forward-facing button below the top-front corner.
- **Wrinkles.** They are in the shape itself, not just the mesh: the same folds show on a 4x finer
  mesh. `lipDisp` (headModel.ts) builds the pads and the crease from the *closest point on a
  72-segment polyline*. That distance field has kinks along the medial axis of the tightly curved
  ω (the "W" of spikes under the nose in the curvature sheet), a kink on the centre line (mirror),
  facets where the nearest segment switches, and it mixes two different distance measures
  (`s` and `sPad`). The profiles are also steep and narrow (`1 − exp(−s/4)`, a 7 mm crease) while
  the viewport mesh (`buildHeadMesh`, 200 x 170) has rows about 3–4 mm apart at the muzzle, so
  what survives is under-sampled into ridges.
- A lesser, older artefact: faint radial streaks where the muzzle meets the face (the ray table
  interpolating across the muzzle/face fillet). Not the priority, but do not make it worse.
- The pads cost pattern quality: the fur over them is auto-split into extra pieces on most bases
  (file `base/patstat.json`: toony cat 6 splits, otter 5, rabbit 4, …). Smoother, broader pads
  should need fewer.

## 4. What "done" looks like

Judged first by eye (clay sheets and the app, all 24 bases, against the two references), then by
the numbers. Targets, not laws: if you miss one for a good reason, say so.

**Nose shape**
- A clear rounded triangle on the default slider setting of every canine / feline / mustelid /
  rodent-like base, in the front view *and* in the app's three-quarter view. Triangularity
  ≥ 0.40 there; ≥ 0.55 at `noseShape = 1`; ≤ 0.10 at `noseShape = 0` (a round button must still be
  possible). Species whose nose really is rounder (bear, deer, otter) may sit lower but should
  still be wider at the top than the bottom. The dragon has only a small snout tip.
- The painted nose region (`regions.nose`, a hole in the fur where the separately made nose is
  glued) must match the sculpted bulge: no painted nose on flat fur, no bare bulge outside the paint.
- Rounded corners, no cusps, symmetric, and it must stay a valid single outline at every slider
  extreme (width 20–120, height 15–90, protrusion 0–35).

**Nose position**
- The nose straddles the top-front corner of the snout. Mean nose normal 30–50° above
  straight-ahead on the default setting (`noseTiltDeg`); from above a clear band of nose shows
  (at least a third of its height); in side view it caps the corner; in the front view its top
  edge is at the top of the muzzle outline.
- It must work on a tight corner (dragon, fox, wolf: small `muzzleTipRound`) and on a big dome
  (ferret, otter, rabbit, cat) alike, and on very short muzzles (rabbit 40 mm, cat 45 mm).
- The nose stays the frontmost thing on the head (`frontmostIsNose` true, `noseLeadMm` ≥ about
  2 mm): the lip pads must not stick out past the nose.
- Whether to expose the position as a slider (front ↔ top) is your call; if you add a parameter,
  wire it properly (section 6).

**Lips**
- Two smooth lobes above a single clean ω line, a clean shallow philtrum between them, a soft
  lower-lip tuck under the line. No ridges, facets, "W" spikes, or streaks: check with
  `SHADE=curv MESH=fine`.
- Off-line dihedral p99 ≤ about 12° and max ≤ about 25° on every base at the default lip puff,
  and still smooth at `lipPuff = 1` and at every slider extreme of the mouth group.
- The lip line itself (`model.lip`, used for the fur seams, the foam panels and for where a moving
  jaw separates) must stay a clean, non-self-crossing line from the mouth corner to the centre
  under the nose, and the visible crease must follow that same line.
- Fewer auto-split fur pieces than the baseline, never more.

**No regressions**
- All 24 bases look right from every side; nothing else on the head changes shape noticeably
  except where needed for the above (say what and why).
- `check.sh`: type check clean, lint at exactly 15 warnings and 0 errors, build OK, full test
  suite green. Update a test only where the *intended* behaviour changed, and say which.
- `eval.sh`: slider sweep with 0 FAIL (the baseline: 13 FAIL and 292 WARN out of 424 builds,
  see `base/sweep/sweep.txt`), pattern comparison with no new warnings, no fur or foam piece more
  than 0.03 worse in max stretch without a reason.
- Speed: the head is rebuilt on every slider drag. `buildMs` and `meshMs` within about +15% of
  the baseline. The lip displacement runs once per surface point (tens of thousands of times per
  mesh, and again in the pattern flattening): keep it cheap.
- Existing saved designs and share links must still load (new parameters get defaults through
  `sanitizeParams`; never rename or remove an existing parameter key).

## 5. How the head model works (constraints that will bite you)

All code is in `client/`. Coordinates: +Y up, +Z forward, +X the character's left.
`θ` = angle around the head (0 top, ±π bottom centre); `v` = normalised arc length along Z, 0 at
the front pole (the frontmost point of the head), 1 at the back; `u` = θ.

`src/model/headModel.ts` (class `HeadModel`):

- The head is a signed distance field: cranium (`cran`) + muzzle tube (`muz`) + cheeks + nose
  (`noseField`), smooth-unioned in `volume()` / `field()`.
- `buildTable` ray-marches that field into tables: `NW = 220` slices of constant z (cosine
  spaced, dense at both poles) x `NT = 121` rays over θ 0..π from the slice centre
  `(0, cy(z))`, `cy` = midpoint of the slice's top and bottom on the centre line. The table keeps
  the **outermost** crossing per ray. Therefore:
  - every z-slice of the field must be **one region, star-shaped around its centre**: no
    overhangs across a slice, no second lump;
  - the field must have **one frontmost point** (the front pole, `zFront`, found by `extremeZ`
    on the centre line). Two forward lumps with a groove between them (e.g. lip pads modelled in
    the field) break this. That is why the lips are a displacement and not part of the field.
- `hull(z, θ)` = the table surface (bicubic). `featured(z, θ)` = hull + displacement along the
  hull normal: `bumpAt` (whisker pads, forehead, brows, eye sockets) + `lipDisp`.
  `point(z, θ)` = the final surface. `field()`, `frontLocate`, `sideLocate`, `marchZ`,
  `entryDistance` see the field only, **not** the displacement.
- The nose region is a **cap around the front pole**: `buildNose` (src/model/regions.ts) collects
  outline points, sorts them by θ and closes the ring through `[-π, 0] … [π, 0]`. So the front
  pole must lie inside the nose outline, with some margin, on every base and at every slider
  extreme, and the outline must be star-shaped around the pole in (θ, v). The fur never touches
  the pole singularity because the nose hole covers it.
- `buildLip()` traces the lip line (front ω curve via `lipCurveY` + `frontLocate`, then back along
  the side to the mouth corner `zMouthCorner` at `THETA_MOUTH`) and resamples it to 72 points:
  `model.lip = { params, frontStart, lobe }`. It reads the nose's bottom edge
  (`yNose = noseY − H·(1 + 0.08·noseShape)`): if the nose moves or changes shape, the philtrum
  must start at the nose's real bottom apex.
- The constructor also uses `noseY` for the chin room (`hhChin`, `yRecede`), for `zTip0`, and as
  the y guess of `extremeZ`. Keep those consistent with wherever the nose ends up.
- The tables are built in a web worker and passed back in (`new HeadModel(params, tables)`):
  everything the constructor derives must be a pure function of the parameters.
- Useful public helpers: `frontLocate(x, y)`, `sideLocate(z, y)`, `topLocate(x, z)`,
  `bottomLocate`, `paramOf(point)`, `project(target, guess)`, `entryDistance(origin, dir)`
  (ray-march the field from outside), `normal(z, θ)`, `tangentFrame`, `vOfZ` / `zOfV`,
  `evalUV(u, v)`.

Other places the nose or lip reach:

- `src/model/regions.ts`: `buildNose`, panels and seams around the muzzle, `regions.lip`.
- `src/render/headGeometry.ts`: `buildHeadMesh(model, nu = 200, nv = 170)`, the viewport mesh
  (regular grid, rows uniform in v). Also used by `hooks/useHeadScene.ts`,
  `workers/head.worker.ts`, `guide/renderSteps.ts`. Rows need not stay uniform (the uv attribute
  must remain the true u, v), but more vertices cost fur shells and rebuild time.
- `src/model/params.ts`: slider definitions (`noseWidth`, `noseHeight`, `noseProtrusion`,
  `noseShape`; mouth: `philtrumLength`, `lipCurve`, `lipWidth`, `lipPuff`, …).
  `src/model/baseStyle.ts`: `toonify` derives the Toony set from the realistic values in
  `src/presets/*.json`.
- Consumers of `regions.nose`: `fur.ts` (no fur there), `render/paintTexture.ts` (nose colour),
  `pattern/buildPattern.ts` (fur opening "Nose · glue to nose"), `guide/renderSteps.ts`,
  `model/picking.ts`, `components/PiecePicker.tsx`, `components/SeamEditor.tsx`.
- `src/model/furSeams.ts`, `src/model/mouth.ts`: seams and the mouth interior follow the lip line.
- Tests that touch this area: `tests/mouthLip.test.ts`, `features.test.ts`, `seams.test.ts`,
  `fur.test.ts`, `picking.test.ts`, `strands.test.ts`, `wearer.test.ts`, `cheekFluff.test.ts`.
- `README.md` describes the muzzle, nose and mouth sliders: keep it true.

## 6. If you add or change a parameter

Add it to `HeadParams` and `PARAM_DEFS` (params.ts) with a sensible default so old designs keep
their look as far as reasonable, give it a label and hint in the app's voice (plain, short, no
jargon), check `toonify`, tune `src/presets/*.json` where a species needs it, and cover it in a
test. Do not export non-components from `.tsx` files (lint rule).

## 7. Tools (all in `/tmp/claude-0/s/720324897355/scratchpad/v2/tools`)

Run them against **your own checkout**. They copy themselves into `client/tests/` as `_*.ts`
files, which git ignores; never commit a `tests/_*` file.

- `eval.sh <checkout> <outdir> quick` : about 15 s. Clay sheet + metrics for 8 key bases, next to
  the baseline. Use this constantly while you work.
- `eval.sh <checkout> <outdir>` : about 6 min. All 24 bases, curvature sheets, lip puff at
  maximum, the slider sweep, pattern statistics compared with the baseline. Run before you report.
- `check.sh <checkout> [notests]` : type check, lint, build, full test suite (3 min).
- Clay renderer directly (from `<checkout>/client`):
  `OUT=/abs/dir WHO=toony:cat,realistic:wolf VIEWS=front,q34,side,top,nose,under,low34 MESH=app|fine SHADE=clay|curv LINES=1|0 PARAMS='{"lipPuff":1}' SIZE=520 npx vitest run tests/_clay.test.ts`
  then `python3 tools/claysheet.py /abs/dir --rows 6 --cell 240` makes `sheet_N.png`.
  `MESH=app` is exactly what the viewport shows; `MESH=fine` is the true surface.
  (The variable is `SHADE`, not `MODE`: vitest owns `MODE`.)
- Slider sweep directly: `SWEEP=1 OUT=/abs/dir [WHO=…] [GROUPS=muzzle,nose,mouth] [KEYS=a,b] npx vitest run tests/_clay.test.ts`
  → `sweep.txt`. New sliders in those groups are swept automatically.
- Patterns: `OUT=/abs/file.json [WHO=…] JAW=0|1|both npx vitest run tests/_patstat.test.ts`,
  `python3 tools/patdiff.py base/patstat.json new.json`.
- The app: `tools/wt.sh serve <checkout> <port>` starts that checkout's dev server (use only the
  port you were given), `tools/wt.sh stop <checkout> <port>` stops it. Screenshots:
  `PORT=<port> VIEW="Fur colours" ZOOM=5 CAMS="Front,¾,Side,Top" node tools/shots.cjs <outdir> "Ferret,Wolf,Cat" "Toony,Realistic"`
  (put `DSF=2` in front for double-resolution screenshots, worth it for close looks at the nose and mouth)
  (preset names: Generic base, Bear, Cat, Deer, Dragon, Ferret, Red fox, Husky, Otter, Rabbit,
  Raccoon, Wolf; `VIEW="Fluffy fur"` for the furry view; add a last argument `jaw` for a moving
  jaw). `python3 tools/grid.py <dir> <out.png> "Toony_Ferret,Toony_Wolf" "Front,¾"` tiles them.
  The app's WebGL needs these Chromium flags, already in the script:
  `--use-angle=swiftshader --enable-unsafe-swiftshader --ignore-gpu-blocklist`.

Metric definitions (`metrics.json`, measured on the viewport mesh):
`noseTiltDeg` = angle of the nose's area-weighted mean normal above +Z;
`noseTopAreaFrac` = share of the nose area whose normal points more than 30° upward;
`noseTriangularity` = 1 − (outline width at 25% of its height) / (width at 75%), seen along the
nose's mean normal; `noseWidthSeen` / `noseHeightSeen` = outline size seen along that normal;
`noseLeadMm` = how far the nose's frontmost point is ahead of everything that is not nose;
`lipDihedralDeg` = angles between neighbouring mesh triangles within 24 mm of the lip line (nose
excluded); `lipDihedralOffLineDeg` = the same without the quads within 3.5 mm of the line;
`buildMs` = time to build the head; `meshMs` = time to build the viewport mesh.

Baseline outputs to compare with: `/tmp/claude-0/s/720324897355/scratchpad/v2/base/`
(`clay/`, `clay/metrics.json`, `patstat.json`, `sweep/sweep.txt`).

Images are large: prefer the numbers while iterating, look at a sheet when the numbers say it is
worth it, and look at single PNGs (520 px) for detail.

## 8. Practical notes

- **Usage is metered and can run out mid-task.** Two habits keep that from hurting:
  - *Keep your context small.* Everything you read or view stays with you and is paid for again
    on every later step. Read the part of a file you need (grep, sed -n) rather than the whole
    file twice; look at one 520 px render when one will do rather than a whole sheet; prefer
    the numbers; do not re-view images you have already seen.
  - *Leave a trail.* Keep `NOTES.md` in your output directory up to date as you go (a few lines:
    what the design is, what is done and verified, what you are in the middle of, what is left,
    known problem cases). If you are cut off, whoever continues starts from that file.

- Machine: 4 cores, shared with one other agent working at the same time. Do not start more than
  one heavy command at once. The full test suite takes about 3 minutes: run it in the
  background or with a long timeout (≥ 500000 ms). Never busy-wait (a loop such as
  `until [ -f file ]; do :; done` burns a whole core that everyone shares): run a long command
  with a long timeout, or in the background and wait for it to finish.
- The shell's working directory resets between commands: use absolute paths.
- vitest swallows `console.log`: write debug output to a file.
- Never run `npm install` (the dependencies are hard links shared with other checkouts) and never
  run `npx prettier`. Match the existing code style by hand (no semicolons, single quotes,
  2 spaces, long lines are fine, comments explain *why* in plain language).
- Work only inside the checkout you were given. Do not touch `/home/user/FursuitPatternGenerator`
  or any other checkout, do not push anything, do not create pull requests, do not stop
  processes you did not start, and stop your own dev server when you are done.
- If the checkout you were given already contains changes or commits that your instructions do
  not account for, a colleague working on the same task was interrupted part-way (the machine
  can be paused at any time). Do not start over and do not throw their work away: read
  `git status`, `git diff` and their notes under your output directory, work out how far they
  got, and carry on from there.
- Commit your work on the branch that is already checked out there (`git add -A && git commit`,
  plain descriptive message, no trailers, no tool or model names anywhere in code, comments or
  commit messages). Check `git status` shows no `tests/_*` file staged.

## What the reviewers check beyond the gates (learned from the first review; applies to every attempt)

- **The slider sweep on all 24 bases**, not only the 8 key ones: `tools/eval.sh <checkout> <outdir> sweepall` (about 8 minutes, writes `<outdir>/sweep24/sweep.txt`; the starting code's result is in `base/sweep24/sweep.txt`). Nothing may throw; each FAIL is fixed or explained.
- **Moving jaw on, mouth open** (`OPEN=25` and a last argument `jaw` for shots.cjs; see section 7): look at the nose outline, the lip line and the inside of the mouth. No stray or stretched triangles across the lip line (the lower-jaw mesh must not have edges much longer than the mesh size), no see-through gap between the upper lip and the mouth lining.
- **Every slider of the nose and mouth still does something over its whole range at the defaults, and responds smoothly**: Lip puff 0 -> 1 makes the lobes visibly plumper all the way; nose width, height and protrusion have no dead stretch around the default and no jump while dragging (step a slider in 1 mm steps and look at the built size).
- **The mouth from the front** reads as a relaxed ":3": the lip line does not end in down-hooks at the corners (a frown), and has no hairpin at the mouth corner.
- **Nothing outside the nose and the lips changes shape unless it has to**, and then the report says what and by how much: snout planform, chin, mouth corner, where the 'stop' seam sits (the stop search must not land on the nose pad).
- **Old designs**: a saved design without the new parameters loads with sensible defaults and looks the same elsewhere.
