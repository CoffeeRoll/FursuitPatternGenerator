export const meta = {
  name: 'base-models-v2-attempts',
  description: 'Three independent redesigns of the nose and the :3 lips, each built, criticised by a fresh reviewer and refined',
  phases: [
    { title: 'Implement', detail: 'three independent attempts, each in its own checkout (two continue interrupted work)' },
    { title: 'Critique', detail: 'a fresh reviewer per attempt: renders, sweeps, code' },
    { title: 'Refine', detail: 'fix the verified defects, re-check, commit' },
  ],
}

const S = '/tmp/claude-0/s/720324897355/scratchpad/v2'
const BRIEF = `${S}/BRIEF.md`
const TOOLS = `${S}/tools`

const LENSES = [
  {
    key: 'a',
    port: 5201,
    resume: true,
    name: 'conforming geometry',
    lens: `Your angle: **exact, conforming geometry**. Favour constructions where things agree by construction rather than by tuning.
- Nose: build a tilted nose frame at the top-front corner of the snout tip (for example: the support point of the snout tip in a direction tilted up from straight-ahead, with the frame's normal along that direction). Give the nose a rounded-triangle planform through a smooth gauge function in that frame (for example a p-norm of three half-planes, blended toward an ellipse as the shape slider goes to "round"). Raise the bulge as a *conforming inflation of the field* (d' = d - h(a, b), h with compact support equal to the outline), so the sculpted nose and the painted outline are the same curve by construction and the nose wraps whatever corner it sits on. Trace the painted outline by projecting the planform onto the surface along the nose normal (HeadModel.entryDistance) rather than marching straight back with frontLocate. Guarantee that the front pole stays well inside the nose (for example by leaning the front face back a little below the nose).
- Lips: replace the closest-point-on-polyline distance with a smooth analytic "mouth sheet": a level set L = y - Y(x, z) whose zero set is the lip (in front the omega curve as a function of |x| with a slightly rounded centre, along the sides the lip height as a function of z, blended smoothly), with broad C2 pad domes and a soft crease expressed in L. Make the traced lip line and the crease the same curve. Consider denser mesh rows over the front of the muzzle if a clean lip line needs it.
These are suggestions that fit your angle, not orders: if you find something better in the same spirit, do that.`,
  },
  {
    key: 'b',
    port: 5202,
    resume: true,
    name: 'maker-built solid',
    lens: `Your angle: **how a fursuit maker would actually build it**. Think in physical parts: a carved foam snout, a separately made nose piece glued onto its top-front corner, two soft pads for the lip lobes, fur stretched and sewn over all of it.
- Nose: model the nose as its own solid in the field: a rounded-triangle cushion with its own roundness (independent of how sharp the snout's corner is), in a tilted frame, seated on the top-front corner and blended in with a small fillet, like the pink nose in the fursuit reference. The painted outline is the rim of that cushion as it meets the snout. Consider giving the user a "position" slider (front of the snout <-> top-front edge <-> top) with a default on the edge.
- Lips: design the two lobes from sewability first. Fur is a fabric: a pad of height h over radius r costs strain of the order (h/r)^2, so broad, low domes read as plump lobes and still lie flat without darts, while small steep bumps force the pattern to split. Aim to *reduce* the number of auto-split fur pieces compared with the baseline while making the lobes read better. Build the pad and crease from simple smooth functions in a lip-aligned frame, and smooth out anything a closest-point distance does to a tightly curved line.
These are suggestions that fit your angle, not orders: if you find something better in the same spirit, do that.`,
  },
  {
    key: 'c',
    port: 5203,
    name: 'character first',
    lens: `Your angle: **the look of each animal, first**. You have a free hand on technique; what matters is that every one of the 24 bases looks right at its default settings and that the sliders can reach the characters people want.
- Start from the two reference photos and from what each species' nose and mouth look like (cat: a small, sharp inverted triangle with a flat top; dogs, wolves, foxes: a broad rounded triangle / shield; ferret, raccoon, otter: their own takes; rabbit: a small Y-shaped nose; bear: broad and blunt; deer: wide and low; dragon: no real nose pad). Make the nose shape function produce those characters across the range of the shape slider (add a second shape control only if one slider cannot cover them), then set each base's nose and mouth values in src/presets/*.json and the Toony derivation (toonify) so each base looks right as it loads.
- Treat the tip of the snout as one designed side profile: bridge -> nose -> philtrum -> upper lip -> lower lip -> chin. Reshape the snout tip itself where that is what it takes for the nose to sit naturally on the top-front edge and for the two lobes to read like the fursuit reference.
- The lips must be smooth by construction (see the brief's analysis of where the wrinkles come from): whatever you build, build it from smooth functions, not from a closest-point distance to a polyline.
These are suggestions that fit your angle, not orders: if you find something better in the same spirit, do that.`,
  },
]

const CHECKS = {
  type: 'object',
  properties: {
    tsc: { type: 'string', description: 'clean, or the errors' },
    lintWarnings: { type: 'number' },
    build: { type: 'string' },
    tests: { type: 'string', description: 'e.g. "431 passed" or the failures' },
    sweep: { type: 'string', description: 'first line of sweep.txt, plus any FAIL lines' },
    patterns: { type: 'string', description: 'summary of patdiff.txt: new warnings, split counts, stretch changes' },
  },
  required: ['tsc', 'lintWarnings', 'build', 'tests', 'sweep', 'patterns'],
}

const REPORT = {
  type: 'object',
  properties: {
    branch: { type: 'string' },
    commit: { type: 'string', description: 'full hash of the final commit in the checkout' },
    approach: {
      type: 'object',
      properties: {
        noseShape: { type: 'string', description: 'how the nose solid / bulge and its planform are modelled' },
        nosePosition: { type: 'string', description: 'how the nose is placed and tilted on the top-front edge, and how the front pole is kept inside it' },
        noseOutline: { type: 'string', description: 'how regions.nose is traced and why it matches the bulge' },
        lip: { type: 'string', description: 'how the pads, philtrum and crease are built now and why they are smooth' },
        mesh: { type: 'string', description: 'any change to the viewport mesh, or "unchanged"' },
        other: { type: 'string', description: 'anything else that changed shape (snout tip, chin, ...) and why' },
      },
      required: ['noseShape', 'nosePosition', 'noseOutline', 'lip', 'mesh', 'other'],
    },
    parameters: { type: 'string', description: 'new or changed sliders (key, label, range, default), preset and toonify changes' },
    filesChanged: { type: 'array', items: { type: 'string' } },
    testsChanged: { type: 'string', description: 'tests added, and existing tests changed with the reason for each' },
    checks: CHECKS,
    metrics: { type: 'string', description: 'the "min / median / max" block that eval.sh printed for the 24 bases (new and baseline)' },
    knownIssues: { type: 'array', items: { type: 'string' } },
    evidence: { type: 'array', items: { type: 'string' }, description: 'absolute paths of the most telling images you produced' },
    dispositions: {
      type: 'array',
      description: 'refine stage only: what you did about each defect you were given',
      items: {
        type: 'object',
        properties: { title: { type: 'string' }, action: { type: 'string', enum: ['fixed', 'partly fixed', 'not a defect', 'left'] }, note: { type: 'string' } },
        required: ['title', 'action', 'note'],
      },
    },
    notes: { type: 'string', description: 'what a person merging the best parts of several attempts should know' },
  },
  required: ['branch', 'commit', 'approach', 'parameters', 'filesChanged', 'testsChanged', 'checks', 'metrics', 'knownIssues', 'evidence'],
}

const CRITIQUE = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    scores: {
      type: 'object',
      description: '1 (bad) to 10 (ship it), judged against the brief and the two reference photos',
      properties: {
        noseShape: { type: 'number' },
        nosePosition: { type: 'number' },
        lipSmoothness: { type: 'number' },
        overallLook: { type: 'number' },
        robustness: { type: 'number' },
        codeQuality: { type: 'number' },
      },
      required: ['noseShape', 'nosePosition', 'lipSmoothness', 'overallLook', 'robustness', 'codeQuality'],
    },
    checks: CHECKS,
    defects: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['blocker', 'major', 'minor', 'polish'] },
          area: { type: 'string', description: 'nose shape | nose position | nose outline | lips | snout | pattern | performance | robustness | compatibility | tests | docs | code' },
          title: { type: 'string' },
          evidence: { type: 'string', description: 'image paths, numbers, bases, slider values, file:line' },
          suggestedFix: { type: 'string' },
        },
        required: ['severity', 'area', 'title', 'evidence', 'suggestedFix'],
      },
    },
    keep: { type: 'array', items: { type: 'string' }, description: 'what is good here and must survive the fixes' },
  },
  required: ['summary', 'scores', 'checks', 'defects', 'keep'],
}

const common = (L) => `Read the brief first, all of it: ${BRIEF}

Your checkout: ${S}/wt/${L.key}  (git branch wip/v2-${L.key}, already checked out; it starts at commit 2dead80, the code described in the brief)
Your dev-server port: ${L.port}
Your output directory for renders and logs: ${S}/out/${L.key}/
Tools: ${TOOLS}  (eval.sh, check.sh, the clay renderer, the slider sweep, pattern stats, app screenshots: see section 7 of the brief)
If someone was doing this same job before you and was cut off, their trail is in a NOTES.md under your output directory: read it right after the brief and carry on from it.`

const implementPrompt = (L) => `You are one of three engineers working independently on the same problem, each in a separate checkout of the same repository. Afterwards a panel compares the three results blind (renders of all 24 bases, in clay and in the app) and the best ideas get merged, so a complete, robust, good-looking result matters more than a clever fragment.

${common(L)}

${L.lens}

How to work
1. Read the brief. Look at the two reference photos and at the baseline sheets it lists, so you know the target and the starting point.
2. Read the code it maps: in src/model/headModel.ts the constructor, muz, noseField, volume, buildTable, featured, buildLip, lipDisp and the locate helpers; src/model/regions.ts buildNose; src/render/headGeometry.ts; src/model/params.ts; src/model/baseStyle.ts; a few src/presets/*.json.
3. Build it. Commit on the branch whenever the work is in a better state than the last commit (plain messages; no tests/_* files), so nothing can be lost. Iterate with "${TOOLS}/eval.sh ${S}/wt/${L.key} ${S}/out/${L.key}/q quick" (15 seconds: numbers next to the baseline, plus a clay sheet) and look at renders whenever the numbers move. Judge the shape in clay first; the fur hides problems.
4. Go through all 24 bases (Toony and Realistic), tune the presets and the Toony derivation where a base needs it, and check the slider extremes with the sweep.
5. Look at it in the real app before you call it done: start your dev server and take screenshots (Fur colours, zoomed, Front and three-quarter and Side and Top; and Fluffy fur) of at least Toony Ferret, Wolf, Cat, Rabbit, Dragon and Realistic Wolf, plus one base with a moving jaw. That is what the user will look at.
6. Tests: add tests that pin the new behaviour (nose is a rounded triangle, sits on the top-front edge, outline matches the bulge and encloses the front pole; lips are smooth; slider extremes stay valid). Update existing tests only where the intended behaviour changed. README: keep the nose and mouth descriptions true.
7. Before you report: run "${TOOLS}/eval.sh ${S}/wt/${L.key} ${S}/out/${L.key}/impl" (full, about 6 minutes) and "${TOOLS}/check.sh ${S}/wt/${L.key}" (about 4 minutes), fix what they show, stop your dev server, and commit everything on the branch (no tests/_* files).

Priorities if time runs short: nose position and shape first, then smooth lips, then per-base tuning, then tests and README. An honest list of known issues is worth more than a claim that everything is perfect: the next person to see your work is a reviewer who will check.

Your final message is your report (the structured fields you are asked for), not a chat reply.`

const continuePrompt = (L) => `You are taking over one of three independent attempts at the same problem, each in a separate checkout of the same repository. Other engineers worked on this attempt before you, one after the other, and each was cut off part-way (the machine was restarted; nothing was wrong with their work). Their work is in the checkout, committed on the branch, possibly with a last uncommitted change. Your job is to finish it: complete, robust, good-looking, committed and reported. Afterwards a reviewer checks it, and then a panel compares the three results blind (renders of all 24 bases, in clay and in the app) and the best ideas get merged, so a complete, robust, good-looking result matters more than a clever fragment.

${common(L)}
(Keep working in that checkout, on the same branch. You are continuing their design, not starting over.)

The angle this attempt follows (stay in its spirit):
${L.lens}

Read, in this order
1. The brief.
2. ${S}/out/${L.key}/HANDOVER.md: the coordinator's note on where things stand and what is left, in order.
3. ${S}/out/${L.key}/NOTES.md: the running notes of the engineers before you. Trust them; do not re-derive what they already say. Keep adding to that file as you go (a few lines per step), so that the next person could take over from you just as easily.
4. The code as it stands: git -C ${S}/wt/${L.key} log --oneline 2dead80..HEAD and git -C ${S}/wt/${L.key} status --short, then read the parts of the diff against 2dead80 that your next step needs. It is large: read it in parts, once.

What to do
1. Get your bearings cheaply: "${TOOLS}/eval.sh ${S}/wt/${L.key} ${S}/out/${L.key}/q quick" (15 seconds: numbers next to the baseline, plus one clay sheet). Look at that sheet next to the two reference photos.
2. Work through the handover's list in its order. Commit after each step that leaves things better (plain messages; no tests/_* files), so nothing can be lost. Judge the shape in clay first; the fur hides problems.
3. The usual finish, where the handover does not already say it is done: all 24 bases looked at (Toony and Realistic) and tuned where needed; slider extremes checked with the sweep; the real app looked at (Fur colours, zoomed, Front and three-quarter and Side and Top; and Fluffy fur; at least Toony Ferret, Wolf, Cat, Rabbit, Dragon and Realistic Wolf, plus one base with a moving jaw); tests that pin the new behaviour (nose is a rounded triangle, sits on the top-front edge, outline matches the bulge and encloses the front pole; lips are smooth; slider extremes stay valid), existing tests changed only where the intended behaviour changed; README true.
4. Before you report: run "${TOOLS}/eval.sh ${S}/wt/${L.key} ${S}/out/${L.key}/impl2" (full, about 6 minutes) and "${TOOLS}/check.sh ${S}/wt/${L.key}" (about 4 minutes), fix what they show, stop your dev server, and commit everything on the branch (no tests/_* files).

Priorities if time runs short: nose position and shape first, then smooth lips, then robustness at the slider extremes, then per-base tuning, then tests and README. An honest list of known issues is worth more than a claim that everything is perfect: the next person to see this work is a reviewer who will check.

Your final message is your report (the structured fields you are asked for), describing the attempt as it now stands, not a chat reply.`

const critiquePrompt = (L, impl) => `You are reviewing one of three independent attempts at the same problem. You did not write it. A judging panel will compare the attempts next, so your job is to find what is wrong, weak or fragile in this one *now*, while it can still be fixed, and to say what is good and must be kept. Be specific and evidence-based; an unsupported complaint is useless, and so is praise.

${common(L)}

You must NOT edit any tracked file in the checkout (the eval tools copy two scratch tests into client/tests/_*; that is fine). Write your own scratch output only under ${S}/out/${L.key}/critic/, and keep your own running notes in ${S}/out/${L.key}/critic/NOTES.md (findings so far, what you have and have not checked); do not edit the engineers' NOTES.md one level up.

The engineer's own report:
${JSON.stringify(impl, null, 1)}

What to do
1. Read the brief; look at the two reference photos and the baseline sheets.
2. Read the change: git -C ${S}/wt/${L.key} log --oneline 2dead80..HEAD and git -C ${S}/wt/${L.key} diff 2dead80 HEAD (it is the whole attempt).
3. Run "${TOOLS}/eval.sh ${S}/wt/${L.key} ${S}/out/${L.key}/critic" (full, about 6 minutes) and "${TOOLS}/check.sh ${S}/wt/${L.key}" (about 4 minutes). Do not trust the report's numbers; measure.
4. Look. Every clay sheet (all 24 bases: front, three-quarter, side, top), the curvature sheets, the lip-puff-at-maximum sheets. For each base ask: is the nose a rounded triangle? Is it on the top-front edge, capping the corner in the side view and visible from above? Does the painted outline sit exactly on the bulge? Are the two lobes smooth and plump with one clean line, like the fursuit reference? Did anything else get worse (snout tip, chin, bridge, cheeks)? Compare against the baseline sheets and the references.
5. Look in the real app: "${TOOLS}/wt.sh serve ${S}/wt/${L.key} ${L.port}", then screenshots with ${TOOLS}/shots.cjs: Fur colours zoomed (ZOOM=5) Front, three-quarter, Side, Top and Fluffy fur Front for at least Toony Ferret, Wolf, Cat, Rabbit, Dragon and Realistic Wolf, Bear; one base with a moving jaw opened (OPEN=25 ... jaw). Check errors.txt is []. Stop the server afterwards.
6. Try to break it: slider extremes beyond the sweep (two sliders at once, e.g. a huge nose on a tiny snout, a nose position slider at both ends with protrusion 0 and 35, lipPuff 1 with lipCurve 30 and lipWidth 1.6, muzzleLength 0), a saved design without the new parameters (does sanitizeParams give a sane default?), and time the head build and mesh build.
7. Review the code: correctness, the architectural constraints in section 5 of the brief (one frontmost point, star-shaped slices, the front pole inside the nose, constructor pure in the parameters), performance of anything called per surface point, readability, comments, slider labels and hints, tests that actually pin the behaviour, README.

Return a prioritised defect list (blocker = wrong or broken on a default base, or a failed gate; major = clearly visible weakness against the brief; minor; polish), each with evidence and a concrete suggested fix, plus scores and a list of what to keep.

Your final message is your review (the structured fields you are asked for), not a chat reply.`

const refinePrompt = (L, impl, crit) => `You are taking over one of three independent attempts at the same problem for its final round before a judging panel compares them blind. A first engineer built it; a reviewer then tried hard to find its faults. Your job: make this attempt as good as it can be.

${common(L)}
(The checkout already contains the first engineer's commits. Keep working on the same branch.)

The angle this attempt follows (stay in its spirit):
${L.lens}

The first engineer's report:
${JSON.stringify(impl, null, 1)}

The reviewer's findings:
${JSON.stringify(crit, null, 1)}

What to do
1. Read the brief and the change so far (git -C ${S}/wt/${L.key} diff 2dead80 HEAD). Look at the reviewer's renders under ${S}/out/${L.key}/critic/ and at the two reference photos.
2. Verify each defect yourself before acting on it: the reviewer can be wrong, and a "fix" for a non-problem makes things worse. Then fix the real ones in order of severity. Keep what the reviewer listed under "keep".
3. Beyond the list: look at the result with your own eyes against the references. If the nose still does not read as a rounded triangle on the top-front edge, or the lobes are still not clean, that outranks every minor item.
4. Re-check everything: "${TOOLS}/eval.sh ${S}/wt/${L.key} ${S}/out/${L.key}/final" (full) and "${TOOLS}/check.sh ${S}/wt/${L.key}", plus app screenshots of a few bases. Stop your dev server. Commit on the branch (no tests/_* files).

Report in the same structured form as the first engineer (the state of the attempt as it is now, not a diff of reports), and fill "dispositions" with what you did about each of the reviewer's defects.

Your final message is your report, not a chat reply.`

const results = await pipeline(
  LENSES,
  (L) => agent(L.resume ? continuePrompt(L) : implementPrompt(L), { label: `${L.resume ? 'continue' : 'implement'}:${L.key} (${L.name})`, phase: 'Implement', schema: REPORT }),
  (impl, L) => {
    if (!impl) return null
    return agent(critiquePrompt(L, impl), { label: `critique:${L.key}`, phase: 'Critique', schema: CRITIQUE }).then(
      (crit) => ({ impl, crit }),
      (e) => ({ impl, crit: null, critError: String(e && e.message) }),
    )
  },
  (prev, L) => {
    if (!prev) return null
    const { impl, crit } = prev
    if (!crit || !crit.defects || !crit.defects.length) {
      log(`attempt ${L.key}: no defects to fix (${crit ? 'clean review' : 'review failed'}), skipping refine`)
      return { key: L.key, name: L.name, impl, crit, final: impl }
    }
    return agent(refinePrompt(L, impl, crit), { label: `refine:${L.key}`, phase: 'Refine', schema: REPORT }).then(
      (fin) => ({ key: L.key, name: L.name, impl, crit, final: fin || impl }),
      (e) => ({ key: L.key, name: L.name, impl, crit, final: impl, refineError: String(e && e.message) }),
    )
  },
)

return results.map((r, i) => r || { key: LENSES[i].key, failed: true })
