export const meta = {
  name: 'base-models-v2-judges',
  description: 'Blind panel: four judges with different eyes compare the candidates for the new nose and :3 lips on all 24 bases',
  phases: [
    { title: 'Judge', detail: 'four independent judges, each with their own lens and their own blind labels' },
  ],
}

// args: { sets: [{ dir: '/abs/judge1', labels: ['P','Q','R','S'] }, { dir: '/abs/judge2', labels: ['W','X','Y','Z'] }] }
// Each set holds the same candidates under different labels and in a different row order:
//   <dir>/sheets/<style>_<id>_{A,B,C,D}.png   one row per candidate, one column per view
//   <dir>/numbers.txt                          all candidates side by side
//   <dir>/cand/<label>/numbers.txt, sweep.txt, sweep_all_bases.txt, clay/, curv/, puff1/, app/
const S = '/tmp/claude-0/s/720324897355/scratchpad/v2'
const SETS = args.sets

const BASES = 'base (generic), bear, cat, deer, dragon, ferret, fox, husky, otter, rabbit, raccoon, wolf; each in two styles, toony and realistic (24 bases)'

const VERDICT = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: 'your verdict in a few sentences, as you would say it to the client' },
    ranking: { type: 'array', items: { type: 'string' }, description: 'the labels, best first' },
    scores: {
      type: 'array',
      description: 'one entry per candidate; 1 (bad) to 10 (ship it); leave out a score your lens does not cover',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          noseShape: { type: 'number', description: 'is the nose a rounded triangle (where the species should have one)' },
          nosePosition: { type: 'number', description: 'does it sit on the top-front corner of the snout, capping it' },
          lips: { type: 'number', description: 'two smooth, plump lobes over one clean line; a relaxed :3' },
          overallLook: { type: 'number', description: 'would the client be happy to see this on every base' },
          robustness: { type: 'number', description: 'sliders, moving jaw, sewing patterns, speed' },
          comment: { type: 'string' },
        },
        required: ['label', 'comment'],
      },
    },
    perBase: {
      type: 'array',
      description: 'one entry per base you looked at',
      items: {
        type: 'object',
        properties: {
          base: { type: 'string', description: 'e.g. toony:wolf' },
          best: { type: 'string' },
          worst: { type: 'string' },
          note: { type: 'string', description: 'what decided it; anything broken on this base, and for which label' },
        },
        required: ['base', 'best', 'note'],
      },
    },
    strengths: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, points: { type: 'array', items: { type: 'string' } } }, required: ['label', 'points'] } },
    weaknesses: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, points: { type: 'array', items: { type: 'string' } } }, required: ['label', 'points'] } },
    grafts: { type: 'array', items: { type: 'string' }, description: 'if the best candidate were to borrow from the others: what, from which label, and why' },
    mustFix: { type: 'array', items: { type: 'string' }, description: 'what your best candidate still has to fix before this ships, worst first, with the base and the sheet where it shows' },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
  },
  required: ['summary', 'ranking', 'scores', 'perBase', 'strengths', 'weaknesses', 'grafts', 'mustFix', 'confidence'],
}

const intro = (set, who) => `You are one of four judges on a blind panel. ${who}

What is being judged: the base head models of a web app in which people design a fursuit head (an animal-character costume head) and get sewing patterns for it. The app has ${BASES}. Four candidates for the next version of those models are in front of you under the blind labels ${set.labels.join(', ')}. They are four states of the same code: at least one is the current state, the others are redesigns of the nose and the mouth. You are not told which is which; do not try to find out, and judge only what you see.

What the client asked for, in their words: "Currently the noses aren't triangular enough and they are more on the front of the snout than on the top-front edge. And the :3 style looks a little wrinkly."
What that means:
1. Noses should be rounded triangles: a wide rounded top edge, narrowing to a rounded point at the bottom that runs into the line down to the mouth. (Species whose real nose is not a triangle may differ sensibly: a bear's is broad and blunt, a deer's wide and low, a dragon has no real nose pad.)
2. The nose should sit on the top-front corner of the snout and cap it: seen from the side it wraps the corner, seen from above a band of it shows. It should not be a button stuck on the front face.
3. The ":3" mouth (two lip lobes under the nose, like a cat's or a cartoon animal's) should be two smooth, plump lobes over one clean line, without wrinkles, kinks or creases, and should read as a relaxed mouth, not a frown.
The target look is the toony fursuit head in ${S}/ref/ref_23878_5.png; ${S}/ref/ref_23878_4.png is a real ferret for comparison. Look at both first.

The material (use nothing outside ${set.dir} and ${S}/ref):
- ${set.dir}/sheets/<style>_<base>_A.png : untextured "clay" renders: front, three-quarter, side, top. One row per candidate (label at the left), one column per view. Thin dark lines are the nose outline and the lip line.
- ${set.dir}/sheets/<style>_<base>_B.png : the real app: nose and mouth close-up, front, three-quarter, and the same with fluffy fur.
- ${set.dir}/sheets/<style>_<base>_C.png : (8 bases only) a curvature map of the true surface, where wrinkles show as stripes, and the lips with the "Lip puff" slider at its maximum.
- ${set.dir}/sheets/<style>_<base>_D.png : (wolf, cat, ferret, otter) the app with the moving jaw on and the mouth open 25 degrees.
  <style> is toony or realistic; <base> is base, bear, cat, deer, dragon, ferret, fox, husky, otter, rabbit, raccoon, wolf.
- ${set.dir}/numbers.txt : measurements of all candidates side by side; ${set.dir}/cand/<label>/numbers.txt : per candidate, with a per-base table, the slider sweep (every muzzle, nose and mouth slider at both ends; FAIL = broken geometry) and the sewing-pattern statistics.

How to work
- Your budget is about 35 tool calls. Look at each sheet once, at the size it has. Keep notes in ${set.dir}/notes_${set.noteName}.md and add to them right after each sheet or two (per base: which label is best, which is worst, what is broken): you can be cut off without warning, and then only the notes survive. If that file already exists, a judge before you was cut off: carry on from it.
- Judge the candidates against the client's three points and the reference photo first, and against each other second. Say what you see plainly; where two candidates are equal, say so. A candidate that is better on most bases but broken on a few is a different thing from one that is evenly mediocre: report both facts.
- Your final message is your verdict (the structured fields you are asked for), not a chat reply. Use the labels exactly as given.`

const JUDGES = [
  {
    key: 'artist',
    set: 0,
    who: 'Your eye: a character artist who builds fursuit heads. You care about how each animal reads as a character: the nose and the mouth are the centre of the face.',
    task: (set) => `Your part: the look in the real app. Go through the B sheet of every one of the 24 bases (24 sheets), and the A sheet (clay) where you need the side or top view to decide. For each base: which candidate's nose and mouth make the best character, which the worst, and is anything plainly wrong? Then score each candidate on nose shape, nose position, lips and overall look.`,
  },
  {
    key: 'sculptor',
    set: 1,
    who: 'Your eye: a sculptor and surface inspector. You look at form without colour: is the shape right, is the surface clean.',
    task: (set) => `Your part: the form. Go through the A sheet (clay: front, three-quarter, side, top) of every one of the 24 bases, and all eight C sheets (curvature and lip puff at maximum). For each base: is the nose a rounded triangle, does it cap the top-front corner (side view) and show from above (top view), does the painted outline sit on the bulge, are the two lobes smooth with one clean line, are there creases, kinks, ridges or dents anywhere on the snout, and did anything else change for the worse (snout tip, chin, bridge, cheeks)? Then score each candidate on nose shape, nose position, lips and overall look.`,
  },
  {
    key: 'client',
    set: 0,
    who: 'Your eye: the client\'s. You asked for these three things, you have the reference photo pinned to the wall, and you will pick the one you want shipped.',
    task: (set) => `Your part: the client's three points, strictly, on the bases the client will open first. For toony ferret, wolf, cat, base, dragon, rabbit and realistic wolf, rabbit, bear, fox: the A and B sheets (and the C sheet where there is one). Then all eight D sheets (moving jaw, mouth open): the client uses the moving jaw, and a mouth that looks broken when open is not acceptable. For each base: which candidate would you pick, which would you reject, and why. Then score each candidate on the three points and overall, and say which one you would ship and what would still bother you about it.`,
  },
  {
    key: 'engineer',
    set: 1,
    who: 'Your eye: the pattern maker and robustness engineer. A head model that looks good at its defaults but breaks when a slider moves, or whose fur pieces will not lie flat, is not shippable.',
    task: (set) => `Your part: robustness and the sewing side. Start from ${set.dir}/numbers.txt, then each candidate's numbers.txt (slider sweep on the 8 key bases and on all 24 bases: read the FAIL lines and what kind they are; warnings by kind; pattern statistics: fur pieces that had to be auto-split, other warnings, worst stretch, slivers; head build and mesh build time). Then the eight D sheets (moving jaw, mouth open: stray triangles, gaps, a see-through mouth) and the eight C sheets (lip puff at maximum; curvature). Look at a few A sheets of the bases the numbers single out as worst for some candidate (lowest nose lead, highest fold angle). Score each candidate on robustness (and on the other points only as far as you looked). For each candidate: what would break in users' hands, and how serious is it.`,
  },
]

const results = await parallel(JUDGES.map((j) => () => {
  const set = { ...SETS[j.set], noteName: j.key }
  return agent(`${intro(set, j.who)}

${j.task(set)}`, { label: `judge:${j.key}`, phase: 'Judge', schema: VERDICT }).then((v) => (v ? { judge: j.key, set: j.set, labels: set.labels, verdict: v } : null))
}))
return results
