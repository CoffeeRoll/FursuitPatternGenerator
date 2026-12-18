export const meta = {
  name: 'base-models-v2-relay-3',
  description: 'Continue the three redesigns of the nose and the :3 lips: finish building C, two fresh reviewers per attempt, then refine each; stages already done are skipped',
  phases: [
    { title: 'Build', detail: 'short legs that hand over through notes; A and B are built, C continues' },
    { title: 'Critique', detail: 'two fresh reviewers per attempt (one looks and measures, one reads the code), each in at most two short legs' },
    { title: 'Refine', detail: 'fix the verified defects in short legs, re-check, commit' },
  ],
}

// What earlier runs already finished, per attempt (the results are in files under out/<key>/):
//   build: true          the build relay is finished; its report is out/<key>/REPORT.json
//   buildStart: n        the build relay continues at leg n
//   look / code: true    that review is finished; it is out/<key>/REVIEW_look.json / REVIEW_code.json
//   lookStart / codeStart: n   that review continues at leg n (from the reviewer's notes)
//   refineStart: n       the refine relay continues at leg n
//   refine: true         the refine relay is finished
const PRE = (args && args.pre) || {}
const pre = (L) => PRE[L.key] || {}

const S = '/tmp/claude-0/s/720324897355/scratchpad/v2'
const BRIEF = `${S}/BRIEF.md`
const TOOLS = `${S}/tools`

const LENSES = [
  {
    key: 'a',
    port: 5201,
    maxLegs: 5,
    name: 'conforming geometry',
    lens: `Your angle: **exact, conforming geometry**. Favour constructions where things agree by construction rather than by tuning.
- Nose: build a tilted nose frame at the top-front corner of the snout tip (for example: the support point of the snout tip in a direction tilted up from straight-ahead, with the frame's normal along that direction). Give the nose a rounded-triangle planform through a smooth gauge function in that frame (for example a p-norm of three half-planes, blended toward an ellipse as the shape slider goes to "round"). Raise the bulge as a *conforming inflation of the field* (d' = d - h(a, b), h with compact support equal to the outline), so the sculpted nose and the painted outline are the same curve by construction and the nose wraps whatever corner it sits on. Trace the painted outline by projecting the planform onto the surface along the nose normal (HeadModel.entryDistance) rather than marching straight back with frontLocate. Guarantee that the front pole stays well inside the nose (for example by leaning the front face back a little below the nose).
- Lips: replace the closest-point-on-polyline distance with a smooth analytic "mouth sheet": a level set L = y - Y(x, z) whose zero set is the lip (in front the omega curve as a function of |x| with a slightly rounded centre, along the sides the lip height as a function of z, blended smoothly), with broad C2 pad domes and a soft crease expressed in L. Make the traced lip line and the crease the same curve. Consider denser mesh rows over the front of the muzzle if a clean lip line needs it.
These are suggestions that fit your angle, not orders: if you find something better in the same spirit, do that.`,
  },
  {
    key: 'b',
    port: 5202,
    maxLegs: 5,
    name: 'maker-built solid',
    lens: `Your angle: **how a fursuit maker would actually build it**. Think in physical parts: a carved foam snout, a separately made nose piece glued onto its top-front corner, two soft pads for the lip lobes, fur stretched and sewn over all of it.
- Nose: model the nose as its own solid in the field: a rounded-triangle cushion with its own roundness (independent of how sharp the snout's corner is), in a tilted frame, seated on the top-front corner and blended in with a small fillet, like the pink nose in the fursuit reference. The painted outline is the rim of that cushion as it meets the snout. Consider giving the user a "position" slider (front of the snout <-> top-front edge <-> top) with a default on the edge.
- Lips: design the two lobes from sewability first. Fur is a fabric: a pad of height h over radius r costs strain of the order (h/r)^2, so broad, low domes read as plump lobes and still lie flat without darts, while small steep bumps force the pattern to split. Aim to *reduce* the number of auto-split fur pieces compared with the baseline while making the lobes read better. Build the pad and crease from simple smooth functions in a lip-aligned frame, and smooth out anything a closest-point distance does to a tightly curved line.
These are suggestions that fit your angle, not orders: if you find something better in the same spirit, do that.`,
  },
  {
    key: 'c',
    port: 5203,
    maxLegs: 10,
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
      description: '1 (bad) to 10 (ship it), judged against the brief and the two reference photos; score only what your part of the review covered',
      properties: {
        noseShape: { type: 'number' },
        nosePosition: { type: 'number' },
        lipSmoothness: { type: 'number' },
        overallLook: { type: 'number' },
        robustness: { type: 'number' },
        codeQuality: { type: 'number' },
      },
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
    complete: { type: 'boolean', description: 'true when you have been through your whole list; false when you stopped at the budget' },
    notChecked: { type: 'array', items: { type: 'string' }, description: 'what is left to check, in order; empty when complete' },
  },
  required: ['summary', 'defects', 'keep', 'complete'],
}

const LEG = {
  type: 'object',
  properties: {
    did: { type: 'array', items: { type: 'string' }, description: 'what this leg did, one line each, with the evidence (numbers, files)' },
    state: { type: 'string', description: 'where the attempt stands now, in a few sentences' },
    remaining: { type: 'array', items: { type: 'string' }, description: 'what is left before the job is finished, in order; empty when finished' },
    finished: { type: 'boolean', description: 'true only when every point of the definition of finished holds now and has been checked' },
    commit: { type: 'string', description: 'short hash of the last commit on the branch' },
    report: REPORT,
  },
  required: ['did', 'state', 'remaining', 'finished', 'commit'],
}

const wt = (L) => `${S}/wt/${L.key}`
const out = (L) => `${S}/out/${L.key}`

const common = (L) => `Read the brief first, all of it: ${BRIEF}

The checkout: ${wt(L)}  (git branch wip/v2-${L.key}, already checked out; the work started from commit 2dead80, the code described in the brief)
Dev-server port for this attempt: ${L.port}
Output directory for renders, logs and notes: ${out(L)}/
Tools: ${TOOLS}  (eval.sh, check.sh, the clay renderer, the slider sweep, pattern stats, app screenshots: see section 7 of the brief)`

const relayRules = (L, calls) => `How this job is run: as a relay. A long working session gets expensive (everything you read stays with you and is paid for again on every step), so the work is done in short legs by engineers who hand over through a notes file. You are one leg.
- Read the brief, then ${out(L)}/HANDOVER.md (the coordinator's list of what was left when the relay started, and the order to work in), then ${out(L)}/NOTES.md (the relay's memory: the design, what is done and verified, what was tried and dropped, lessons, how far things are now). Trust the notes: do not re-derive or re-check what they record as done. If there is no NOTES.md yet, you are the first: create it.
- Your leg is about ${calls} tool calls. Take the next unfinished item or two, in order, and do them properly rather than touching many. When you are near the budget, do not start anything new: bring the tree back to a state that type-checks, commit it (plain descriptive message; no tests/_* files), bring NOTES.md up to date, and return. Leaving an item half done with a clear note is fine: the next engineer carries on from it. Waiting for a long command (the full evaluation, the test suite) costs nothing: run those in one call with a long timeout.
- Keep what you take in small. Grep for the function you need and read that range of lines, not the file. Never print a whole diff or a whole log: pipe through grep / head / tail, or write to a file and read the part you need. Look at one 520 px render when one will do rather than a sheet, and at a sheet rather than several. Do not look again at what the notes already describe.
- You can be cut off without warning (the usage limit of the account), and then nothing you have not written down survives. So: commit each working step as you go (small work-in-progress commits are fine, as long as the tree type-checks), and add a line to the State section of NOTES.md right after each step you finish (what changed, the numbers, where the evidence is), not only at the end.
- NOTES.md is the memory of this relay. Before you return, make it true and complete for someone who has read nothing else: the design in a few lines, what is done and verified (with the numbers), what you were in the middle of, what is left in order, known problem cases, lessons. Edit it in place so it stays short and current (replace stale lines rather than only appending).`

const FINISHED = (L, evalDir) => `1. Shape: on all 24 bases at their default settings the nose is a rounded triangle sitting on the top-front corner of the snout, its painted outline matches the bulge, and the lips are two smooth lobes over one clean line; checked by looking at clay renders made after the last change of shape.
2. Sliders: the sweep shows 0 FAIL, or each remaining FAIL is explained in the notes.
3. The real app has been looked at after the last change of shape (Fur colours zoomed: Front, three-quarter, Side, Top; Fluffy fur; at least Toony Ferret, Wolf, Cat, Rabbit, Dragon and Realistic Wolf; one base with a moving jaw).
4. Tests pin the new behaviour (the nose is a rounded triangle, sits on the top-front edge, its outline matches the bulge and encloses the front pole; the lips are smooth; slider extremes stay valid); existing tests were changed only where the intended behaviour changed; the README is true.
5. "${TOOLS}/eval.sh ${wt(L)} ${out(L)}/${evalDir}" (full, about 6 minutes) and "${TOOLS}/check.sh ${wt(L)}" (about 4 minutes) have been run on the final commit and are clean, or each failure is explained.
6. No debug hooks left, no tests/_* file committed, the dev server stopped, everything committed on the branch.`

const lastLegNote = (i, max) => (i >= max ? `This is the last leg available (${i} of ${max}). Whatever is still open, leave the tree committed in a state that type-checks, and fill "report" with the full account of the attempt as it stands, known issues included.` : `This is leg ${i} of at most ${max}.`)

const buildLeg = (L, i) => `You are one of several engineers building one of three independent attempts at the same problem, each attempt in its own checkout of the same repository. When the attempts are finished, reviewers check each one, and then a panel compares them blind (renders of all 24 bases, in clay and in the app) and the best ideas get merged. A complete, robust, good-looking result matters more than a clever fragment.

${common(L)}

The angle this attempt follows (stay in its spirit):
${L.lens}

${relayRules(L, i === 1 && L.key === 'c' ? 50 : 40)}

The attempt is finished when all of this holds:
${FINISHED(L, 'final')}

${lastLegNote(i, L.maxLegs)}

Your final message is the structured report of your leg, not a chat reply. Set "finished" to true only if all six points hold now; if you do, also fill "report": the full account of the attempt as it stands (for the reviewers and for whoever merges the best parts of the three attempts). Otherwise leave "report" out (unless this is the last leg).`

const reportPrompt = (L) => `One of three independent attempts at the same problem has been built by a relay of engineers. Write the structured report of that attempt as it stands now. Do not change any tracked file; this is a writing job of about 15 tool calls.

${common(L)}

Sources, in this order: ${out(L)}/NOTES.md (the engineers' notes); git -C ${wt(L)} log --oneline 2dead80..HEAD and git -C ${wt(L)} diff --stat 2dead80 HEAD; the latest full evaluation under ${out(L)}/ (look for final2/, final/, or the newest directory holding metrics.txt, sweep/sweep.txt and patdiff.txt: quote the min / median / max block of metrics.txt, the first line of sweep.txt with its FAIL lines, and the last lines of patdiff.txt). If the notes do not say whether check.sh passed on the last commit, say "not recorded" rather than guessing. Read only what you need of the code (grep for the functions the notes name) to describe the approach accurately.

Your final message is the report (the structured fields you are asked for), not a chat reply.`

const CRITIC_LEGS = 2

const critiqueIntro = (L, report) => `You are reviewing one of three independent attempts at the same problem. You did not write it. A judging panel compares the attempts next, so your job is to find what is wrong, weak or fragile in this one now, while it can still be fixed, and to say what is good and must be kept. Be specific and evidence-based: an unsupported complaint is useless, and so is praise.

${common(L)}

You must NOT edit any tracked file in the checkout (the eval tools copy two scratch tests into client/tests/_*; that is fine, and so are scratch tests of your own named client/tests/_*.test.ts).

The engineers' own report${report ? `:\n${JSON.stringify(report, null, 1)}` : ` is in the file ${out(L)}/REPORT.json (JSON; read it once, before you start).`}
`

const criticRules = (dir, i) => `How this review is run: in short legs, because a long working session gets expensive (everything you read stays with you and is paid for again on every step). You are leg ${i} of at most ${CRITIC_LEGS}.
- Your budget is about 40 tool calls. Coverage comes first: find what is wrong and document it with evidence. Do not dig for the root cause in the code beyond a quick look and do not design the fix in detail: the engineers who fix it do that. One line of "suggested fix" is enough.
- Keep running notes in ${dir}/NOTES.md: what you have checked, each finding as soon as you have it (severity, evidence, where the files are), and what is left to check. You can be cut off without warning (the account's usage limit), and then only the notes survive.
- If ${dir}/NOTES.md already exists, a reviewer before you was cut off or reached the budget. Carry on from it: trust what it records as checked (the evaluation outputs in that folder stay valid as long as the checkout's HEAD is the commit the notes name), do what is left, and return the complete review: every finding in the notes plus your own.
- Keep what you take in small: numbers before pictures, a sheet rather than single renders, parts of files rather than files, never a whole diff or log on screen. Waiting for a long command costs nothing: run the evaluation and the test suite in one call each with a long timeout (or in the background while you look at what is already there).
- When you are near the budget, stop and return what you have: set "complete" to false and list in "notChecked" what is left${i < CRITIC_LEGS ? ' (a second reviewer then carries on from your notes)' : ''}. Set "complete" to true when you have been through the whole list.`

const lookCritique = (L, report, i) => `${critiqueIntro(L, report)}
Your part of the review: how it looks and how it behaves. A second reviewer reads the code; you need not. Scratch output goes under ${out(L)}/critic/.

${criticRules(`${out(L)}/critic`, i)}

What to do, in this order
1. Read the brief (its last section lists what reviewers check beyond the gates); look at the two reference photos and at one baseline sheet, so you know the target and the starting point.
2. Measure. "${TOOLS}/eval.sh ${wt(L)} ${out(L)}/critic" (full, about 6 minutes), "${TOOLS}/check.sh ${wt(L)}" (about 4 minutes) and "${TOOLS}/eval.sh ${wt(L)} ${out(L)}/critic sweepall" (the slider sweep on all 24 bases, about 8 minutes). Do not trust the report's numbers.
3. Look at the defaults. The four clay sheets (all 24 bases: front, three-quarter, side, top), the curvature sheet, the lip-puff-at-maximum sheet. For each base ask: is the nose a rounded triangle? Is it on the top-front edge, capping the corner in the side view and visible from above? Does the painted outline sit exactly on the bulge? Are the two lobes smooth and plump with one clean line, like the fursuit reference, and does the mouth read as a relaxed ":3" from the front? Did anything else get worse (snout tip, chin, bridge, cheeks)? Use single 520 px renders only for the bases that look doubtful.
4. Look in the real app: "${TOOLS}/wt.sh serve ${wt(L)} ${L.port}", then screenshots with ${TOOLS}/shots.cjs (see the brief): Fur colours with DSF=2 ZOOM=5 Front and three-quarter, and Fluffy fur Front, for Toony Ferret, Wolf, Cat, Rabbit, Dragon and Realistic Wolf, Bear; two bases with the moving jaw on and the mouth open (OPEN=25 and a last argument jaw). Tile them with ${TOOLS}/grid.py rather than opening each. Check errors.txt is []. Stop the server afterwards.
5. Slider response and breaking it, rendered in clay or measured with a scratch test: Lip puff 0 / 0.5 / 1 (do the lobes get plumper all the way?); the nose's sliders stepped across their range on two bases (dead stretches, jumps); two sliders at once (a huge nose on a tiny snout; the nose's new slider at both ends with protrusion 0 and 35; lipPuff 1 with lipCurve 30 and lipWidth 1.6; muzzleLength 0). Note the head build and mesh build times from metrics.txt against the baseline.

Return a prioritised defect list (blocker = wrong or broken on a default base, or a failed gate; major = clearly visible weakness against the brief; minor; polish), each with evidence and a one-line suggested fix, plus scores for what you assessed and a list of what to keep. Fill "checks" from your own runs.

Your final message is your review (the structured fields you are asked for), not a chat reply.`

const codeCritique = (L, report, i) => `${critiqueIntro(L, report)}
Your part of the review: the code. A second reviewer looks at the renders and runs the full evaluation and the test suite (their outputs appear under ${out(L)}/critic/); you need not look at pictures or re-run those. Scratch output goes under ${out(L)}/critic_code/.

${criticRules(`${out(L)}/critic_code`, i)}

What to do, in this order
1. Read the brief (sections 4, 5 and 6 and the last section matter most to you).
2. Read the change: git -C ${wt(L)} log --oneline 2dead80..HEAD, git -C ${wt(L)} diff --stat 2dead80 HEAD, then the diff of the model files first (save each file's diff under critic_code/ and read it in a few large parts, once, taking notes as you go), then the pattern and render files, then the tests and the README.
3. Review it for:
   - correctness, and the architectural constraints of section 5 of the brief (one frontmost point, star-shaped slices, the front pole inside the nose outline with margin, a constructor that is a pure function of the parameters, the lip line a clean single line);
   - slider behaviour: fixed-step shrink loops, clamps and caps that make a slider jump or go dead around the defaults;
   - anything that changes shape outside the nose and the lips (snout planform, chin, mouth corner, where the 'stop' seam is found) and whether the report says so;
   - cost: anything called once per surface point (the head is rebuilt on every slider drag; the lip displacement also runs in the pattern flattening);
   - compatibility: a saved design without the new parameters must load with sensible defaults (sanitizeParams); no parameter key renamed or removed;
   - the pattern side: what the change does to the fur and foam pieces around the muzzle (regions.nose, the lip line, anything in src/pattern);
   - readability: names, comments that explain why in plain language, no debug leftovers, no dead code from abandoned experiments; slider labels and hints in the app's voice;
   - tests: do they pin the behaviour (would one fail if the nose went back to a forward-facing button, or the lips became wrinkled again)? Were existing tests weakened? Is the README true?
4. Check your strongest suspicions with small probes rather than arguing from reading alone (at most about six probes: a scratch test that loads an old design, steps a slider in 1 mm steps, compares a few surface points with the starting code, or times the head build).

Return a prioritised defect list (blocker = wrong or broken; major = a real risk or clear weakness; minor; polish), each with evidence (file:line, numbers) and a one-line suggested fix, plus scores for what you assessed (robustness, codeQuality) and a list of what to keep.

Your final message is your review (the structured fields you are asked for), not a chat reply.`

const SEVERITY = { blocker: 0, major: 1, minor: 2, polish: 3 }
const mergeDefects = (look, code) => {
  const all = [...look.defects.map((d) => ({ ...d, from: 'look' })), ...code.defects.map((d) => ({ ...d, from: 'code' }))]
  all.sort((a, b) => SEVERITY[a.severity] - SEVERITY[b.severity])
  return all
}
const oneReview = (L, r, who, file) => (r
  ? `From the reviewer who ${who}:\n${JSON.stringify({ defects: r.defects, keep: r.keep }, null, 1)}`
  : `From the reviewer who ${who}: in the file ${out(L)}/${file} (JSON with "summary", "defects" and "keep"; read it once).`)
const findingsText = (L, look, code) => (look && code
  ? `${JSON.stringify(mergeDefects(look, code), null, 1)}

What the reviewers said is good and must survive the fixes:
${JSON.stringify([...look.keep, ...code.keep], null, 1)}`
  : `${oneReview(L, look, 'looked and measured', 'REVIEW_look.json')}

${oneReview(L, code, 'read the code', 'REVIEW_code.json')}

("keep" is what that reviewer said is good and must survive the fixes. If NOTES.md already has the "Review findings" list, work from that and go back to the reviews only for the details of the item you are on.)`)

const refineLeg = (L, look, code, i, max) => `You are one of several engineers giving one of three independent attempts its final round before a judging panel compares the three blind (renders of all 24 bases, in clay and in the app). The attempt was built; two reviewers then tried hard to find its faults. The job now: make this attempt as good as it can be.

${common(L)}
(The reviewers' renders and logs are under ${out(L)}/critic/ and ${out(L)}/critic_code/.)

The angle this attempt follows (stay in its spirit):
${L.lens}

${relayRules(L, 40)}

The reviewers' findings. Verify each one yourself before acting on it: a reviewer can be wrong, and a "fix" for a non-problem makes things worse. Work through them worst first (blocker, major, minor, polish). Record in NOTES.md, under a heading "Review findings", what was done about each (fixed / partly fixed / not a defect / left, and why), so that the next engineer does not redo it.
${findingsText(L, look, code)}

Beyond the list: look at the result with your own eyes against the two reference photos. If the nose still does not read as a rounded triangle on the top-front edge, or the lobes are still not clean, that outranks every minor item.

Priorities, because the budget is tight (at most ${max} legs for this round): blockers first, then majors, then whatever shows on a default base. Take a minor or polish item only when it is a few minutes' work; record the others as "left" with one line of why. Do not start a redesign of something the reviewers listed under "keep".

This round is finished when every blocker and major finding is fixed, shown not to be a defect, or explained; the cheap minor ones are done; and all of this holds again after the changes:
${FINISHED(L, 'final2')}

${lastLegNote(i, max)}

Your final message is the structured report of your leg, not a chat reply. Set "finished" to true only if the round is finished as defined above; if you do, also fill "report": the full account of the attempt as it now stands, with "dispositions" saying what was done about each of the reviewers' findings. Otherwise leave "report" out (unless this is the last leg).`

async function relay(L, kind, phaseName, start, max, makePrompt, run) {
  let last = null
  let report = null
  for (let i = start; i <= max; i++) {
    const r = await run(() => agent(makePrompt(i), { label: `${kind}:${L.key} leg ${i}`, phase: phaseName, schema: LEG }))
    if (!r) {
      log(`${kind}:${L.key} leg ${i} did not return; stopping this attempt here`)
      return { legs: i - 1, last, report, stopped: true, stoppedAt: i }
    }
    last = { did: r.did, state: r.state, remaining: r.remaining, finished: r.finished, commit: r.commit }
    if (r.report) report = r.report
    log(`${kind}:${L.key} leg ${i} (${r.commit}): ${r.finished ? 'finished' : 'left: ' + (r.remaining || []).slice(0, 3).join(' | ')}`)
    if (r.finished) return { legs: i, last, report, finished: true }
  }
  log(`${kind}:${L.key}: all ${max} legs used without finishing; going on with what is there`)
  return { legs: max, last, report, finished: false }
}

const REFINE_LEGS = 3

// Two agents run at a time. C has the most left to do, so it keeps one slot to itself (its calls go straight through),
// and the work on A and B shares the other: one call at a time, in the order asked for.
async function review(L, kind, start, makePrompt, run) {
  let last = null
  for (let i = start; i <= CRITIC_LEGS; i++) {
    const r = await run(() => agent(makePrompt(i), { label: `critique:${L.key} ${kind} leg ${i}`, phase: 'Critique', schema: CRITIQUE }))
    if (!r) {
      log(`critique:${L.key} ${kind} leg ${i} did not return`)
      return null
    }
    last = r
    log(`critique:${L.key} ${kind} leg ${i}: ${r.defects.length} findings, ${r.complete ? 'complete' : 'not complete, left: ' + (r.notChecked || []).slice(0, 3).join(' | ')}`)
    if (r.complete) break
  }
  return last
}

const direct = (fn) => fn()
function makeLane() {
  let tail = Promise.resolve()
  return (fn) => {
    const p = tail.then(fn, fn)
    tail = p.then(() => undefined, () => undefined)
    return p
  }
}
const shared = makeLane()

async function chain(L, run) {
  const P = pre(L)
  const res = { key: L.key, name: L.name }

  // build
  let report = null
  if (!P.build) {
    const build = await relay(L, 'build', 'Build', P.buildStart || 1, L.maxLegs, (i) => buildLeg(L, i), run)
    res.build = build
    if (build.stopped) return { ...res, stage: 'build' }
    report = build.report || (await run(() => agent(reportPrompt(L), { label: `report:${L.key}`, phase: 'Build', schema: REPORT })))
    if (!report) return { ...res, stage: 'report' }
    res.report = report
  }

  // two reviewers (in the shared lane one after the other; in C's own lane side by side when a slot is free)
  if (!P.refine) {
    const lookCall = () => (P.look ? null : review(L, 'look', P.lookStart || 1, (i) => lookCritique(L, report, i), run))
    const codeCall = () => (P.code ? null : review(L, 'code', P.codeStart || 1, (i) => codeCritique(L, report, i), run))
    const [look, code] = await Promise.all([lookCall(), codeCall()])
    if (look) res.look = look
    if (code) res.code = code
    if ((!P.look && !look) || (!P.code && !code)) {
      log(`critique:${L.key}: ${!P.look && !look ? 'the look review ' : ''}${!P.code && !code ? 'the code review ' : ''}did not return; stopping this attempt here`)
      return { ...res, stage: 'critique' }
    }
    if (look && code) {
      const defects = mergeDefects(look, code)
      log(`critique:${L.key}: ${defects.filter((d) => d.severity === 'blocker').length} blocker, ${defects.filter((d) => d.severity === 'major').length} major, ${defects.filter((d) => d.severity === 'minor').length} minor, ${defects.filter((d) => d.severity === 'polish').length} polish`)
      if (!defects.length) return { ...res, stage: 'done', final: report }
    }
    // (a review that came from an earlier run is read by the refine legs from its file)

    // refine
    const refine = await relay(L, 'refine', 'Refine', P.refineStart || 1, REFINE_LEGS, (i) => refineLeg(L, look, code, i, REFINE_LEGS), run)
    res.refine = refine
    if (refine.stopped) return { ...res, stage: 'refine' }
    const final = refine.report || (await run(() => agent(reportPrompt(L), { label: `report:${L.key} final`, phase: 'Refine', schema: REPORT })))
    return { ...res, stage: final ? 'done' : 'final report', final: final || report }
  }
  return { ...res, stage: 'done' }
}

const [A, B, C] = LENSES
const results = await Promise.all([chain(C, direct), chain(B, shared), chain(A, shared)])
return results
