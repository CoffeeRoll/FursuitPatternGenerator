import type { CutGroup, Guide, GuideStep, MaterialLine, StepScene } from '../guide/assembly'
import type { PatternPiece } from '../pattern/buildPattern'
import { colorName } from '../pattern/colorNames'
import { pileText } from '../model/fur'
import { toeColor, toeFingers, toeName, type HandpawDesign } from './design'
import { REGION } from './mesh'
import type { HandpawPattern } from './pattern'

/**
 * The handpaws' assembly guide: what to buy, what to cut, and the build in order. The pads are domed and sewn onto
 * the palm, the toe pieces joined, the back sewn to the palm with the claws in the seam, then the cuff, the glove and
 * a little batting. Each step has a picture of the paw with the parts it adds in orange.
 */

export type PawView = 'palm' | 'back' | 'three' | 'side'

/** What a step's picture shows: the paw from one side, with some parts highlighted. */
export interface PawScene {
  view: PawView
  /** Regions (REGION values) to highlight, the claws and the bean flaps. */
  fresh: (number | 'claws' | 'flaps')[]
  /** The finished pair with fur, for the cover and the last step. */
  finished?: boolean
  /** The finger escapes: drawn open, or shut with the bean flaps as parts of their own (to highlight them). */
  escapes?: 'open' | 'shut'
}

export interface PawGuide {
  guide: Guide
  /** One per step. */
  scenes: PawScene[]
}

/** The head's step pictures are drawn from this; the paws draw their own (see `scenes`). */
const NO_SCENE: StepScene = { done: [], fresh: [], base: false, eyes: false, nose: false }

type Units = 'mm' | 'in'

/** Fabric to buy for some pieces: length off a 150 cm (60") wide bolt, in quarter metres or yards, with room to lay them out. */
function yardage(pieces: PatternPiece[], sa: number, units: Units): string {
  let area = 0
  for (const p of pieces) {
    let per = 0
    for (let i = 0; i < p.outline.length; i++) {
      const a = p.outline[i]
      const b = p.outline[(i + 1) % p.outline.length]
      per += Math.hypot(b[0] - a[0], b[1] - a[1])
    }
    area += (p.stats.area + per * sa) * p.quantity
  }
  // pieces don't tile: half as much again for the gaps between them; and the longest piece has to fit along the
  // nap (the bolt's length), whatever the area says
  let longest = 0
  for (const p of pieces) {
    const ys = p.outline.map((q) => q[1])
    longest = Math.max(longest, Math.max(...ys) - Math.min(...ys) + 2 * sa)
  }
  const length = Math.max((area * 1.5) / 1500, longest + 20)
  if (units === 'in') {
    const quarters = Math.max(1, Math.ceil(length / 228.6))
    const whole = Math.floor(quarters / 4)
    const part = ['', '1/4', '1/2', '3/4'][quarters % 4]
    return `${[whole || '', part].filter(Boolean).join(' ')} yd of 60" wide fur`
  }
  const quarters = Math.max(1, Math.ceil(length / 250))
  return `${(quarters / 4).toFixed(2).replace(/0$/, '')} m of 150 cm wide fur`
}

export function buildPawGuide(design: HandpawDesign, pattern: HandpawPattern, title: string, units: Units): PawGuide {
  const pieces = pattern.pieces
  const byId = (id: string) => pieces.find((p) => p.id === id)
  const has = (id: string) => !!byId(id)
  const letter = (a: string, b: string) => pattern.seams.find((s) => s.ids?.[0] === a && s.ids?.[1] === b)?.label ?? ''
  const sa = pieces[0]?.seamAllowance ?? 6.35
  const flip = design.escapes.flip
  const beans = flip ? [] : design.escapes.beans
  const split = design.toeFur
  const pads = pieces.filter((p) => p.material === 'Minky')
  const furBody = pieces.filter((p) => p.material === 'Faux fur' && p.color === design.colors.fur)
  const furToes = pieces.filter((p) => p.material === 'Faux fur' && p.color !== design.colors.fur)
  const L = {
    rim: letter('paw-back', 'paw-palm'),
    tips: letter(split ? 'paw-back-toes' : 'paw-back', 'paw-palm-toes'),
    toesBack: letter('paw-back', 'paw-back-toes'),
    toesPalm: letter('paw-palm', 'paw-palm-toes'),
    cuff: letter('paw-back', 'paw-cuff'),
  }

  // ------------------------------------------------------------------ what to buy
  const materials: MaterialLine[] = [
    {
      what: `Faux fur, ${colorName(design.colors.fur)}`,
      amount: yardage(furBody, sa, units),
      note: `${pileText(design.pile)}. Brush the pile toward the toes before tracing; the NAP arrows point that way.`,
    },
  ]
  if (furToes.length) materials.push({ what: `Faux fur for the toes, ${colorName(toeColor(design))}`, amount: yardage(furToes, sa, units), note: 'The same pile as the body, or a little shorter.' })
  materials.push({ what: `Minky for the pads, ${colorName(design.colors.pads)}`, amount: units === 'in' ? 'A fat quarter (18" × 22")' : 'A 50 × 50 cm piece', note: 'Minky or any short-pile fleece with a little stretch.' })
  if (design.cuffBand) materials.push({ what: `Ribbing, ${colorName(design.colors.cuff)}`, amount: 'Two cuff bands (see the pattern)', note: 'Stretchy rib knit, as on sweatshirt cuffs.' })
  if (flip) materials.push({ what: 'Lining or fleece', amount: 'Two flap facings', note: 'For the underside of the toe flaps.' })
  if (design.claws) materials.push({ what: `Plastic claws, ${colorName(design.colors.claws)}`, amount: '8 (4 per paw)', note: 'Sew-in claws with a flat base or a hole to stitch through.' })
  materials.push({
    what: 'A pair of stretchy gloves',
    amount: '1 pair',
    note: flip
      ? 'Fingerless gloves, so the whole hand can come out.'
      : beans.length
        ? `Thin knit gloves. Cut the fingertips off the ${beans.map((id) => toeName(design.pairing, id).toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' and $1')} finger${beans.reduce((n, id) => n + toeFingers(design.pairing)[id].length, 0) > 1 ? 's' : ''}.`
        : 'Thin knit gloves, in a colour close to the fur.',
  })
  materials.push({ what: 'Polyester batting and fiberfill', amount: 'A handful', note: 'A thin layer of batting gives the plump shape; a pinch of fiberfill domes each pad.' })
  if (flip || !design.cuffBand) materials.push({ what: '6 mm (¼") elastic', amount: flip ? '50 cm (20")' : '45 cm (18")', note: flip ? 'For the palm hems at the opening.' : 'For the cuff hems.' })
  if (beans.length) materials.push({ what: 'Small sew-in magnets or hook-and-loop dots', amount: `${beans.length * 2} pairs`, note: 'To keep the bean flaps shut.' })
  materials.push({ what: 'Thread', amount: 'Polyester, matching the fur and the pads', note: 'Strong thread: the paws get pulled on and off a lot.' })
  const tools = [
    'Sharp craft knife or small pointed scissors (cut fur from the back, through the backing only)',
    'Marker for tracing on the fur backing',
    'Pins or sewing clips',
    'Sewing machine (a straight and a zigzag stitch), or a hand needle and a lot of patience',
    'Hand-sewing needle for the pads and claws',
    'Pet slicker brush, to free the fur trapped in the seams',
  ]

  // ------------------------------------------------------------------ what to cut
  const cut: CutGroup[] = [
    {
      title: 'Fur',
      note: 'Trace with the pattern face down on the fur backing, the NAP arrow pointing with the pile. Cut one as traced and one flipped: one for each paw.',
      pieces: pieces.filter((p) => p.material === 'Faux fur'),
    },
    { title: 'Pads', note: 'Minky has a little nap too: cut all the pads the same way up.', pieces: pads },
  ]
  const other = pieces.filter((p) => p.material !== 'Faux fur' && p.material !== 'Minky')
  if (other.length) cut.push({ title: 'Cuff and lining', pieces: other })

  // ------------------------------------------------------------------ the build
  const steps: GuideStep[] = []
  const scenes: PawScene[] = []
  const add = (stage: GuideStep['stage'], title: string, text: string[], parts: string[], scene: PawScene) => {
    steps.push({ stage, title, text, parts: parts.filter(has), scene: NO_SCENE })
    scenes.push(scene)
  }
  const padIds = pads.map((p) => p.id)

  if (design.padPuff >= 2)
    add(
      'pads',
      'Dome the pads',
      [
        'On the back of each pad, fold each V mark in half, right sides together, and sew it from the edge to the point. The pad cups into a shallow dome.',
        'Turn the edge allowance under all round and tack it with long stitches, so the pad keeps its outline.',
      ],
      padIds,
      { view: 'palm', fresh: [REGION.pad] },
    )
  const beanList = beans.map((id) => toeName(design.pairing, id).toLowerCase())
  const beanNames = beanList.length > 1 ? `${beanList.slice(0, -1).join(', ')} and ${beanList[beanList.length - 1]}` : beanList[0]
  const flapFingers = beans.flatMap((id) => toeFingers(design.pairing)[id])
  const fingerNames = flapFingers.length > 1 ? `${flapFingers.slice(0, -1).join(', ')} and ${flapFingers[flapFingers.length - 1]}` : flapFingers[0]
  if (beans.length)
    add(
      'pads',
      'Make the bean flaps',
      [
        `The ${beanNames} bean${beans.length > 1 ? 's are' : ' is'} cut twice for each paw. Sew each pair right sides together round the edge, leaving a short gap at the end toward the toe tip; turn it through and close the gap.`,
        'Sew one half of a magnet or a hook-and-loop dot inside each flap, near its other end (toward the wrist): that end lifts, and the magnet holds it shut.',
      ],
      beans.map((id) => `paw-bean-${id}`),
      { view: 'palm', fresh: ['flaps'], escapes: 'shut' },
    )
  if (split && !flip && L.toesPalm)
    add(
      'pads',
      'Join the palm toes',
      [
        `Pin Palm toes to Palm along seam ${L.toesPalm}, fur sides together, matching the notches at each toe. Push the fur in away from the edge as you pin.`,
        `Sew ${sa.toFixed(0)} mm in from the edge. Open the seam and brush the fur out of it from the right side.`,
      ],
      ['paw-palm', 'paw-palm-toes'],
      { view: 'palm', fresh: [REGION.toes] },
    )
  if (flip) {
    add(
      'pads',
      'Face the toe flap',
      [
        'Put Flap facing on Palm toe flap, right side to the fur side, and sew them together along the edge marked \u201cfaced edge\u201d. Turn the facing to the back, press the edge flat with your fingers and topstitch close to it. Baste the other edges together inside the seam allowance.',
        'The faced edge is the top of the opening: the toe flap folds back from it.',
      ],
      ['paw-palm-toes', 'paw-flap-facing'],
      { view: 'palm', fresh: [REGION.toes] },
    )
    add(
      'pads',
      'Hem the palm opening',
      [
        'On Palm, fold the edge marked \u201copen: hem\u201d to the back by the seam allowance over a strip of elastic, stretched a little, and zigzag it down from notch to notch. This edge is the bottom of the opening; the elastic keeps it snug across the back of the fingers.',
      ],
      ['paw-palm'],
      { view: 'palm', fresh: [REGION.fur], escapes: 'open' },
    )
  }
  add(
    'pads',
    'Sew the pads on',
    [
      `Lay each pad in its dotted outline on the palm side, matching it to the pad it names${beans.length ? ' (the bean flaps come next)' : ''}. Trim the fur inside the outline down to the backing first, so the pad sits flat and the fur does not poke through.`,
      'Sew the pads down by hand with small ladder stitches, or with a narrow zigzag close to the edge. Before closing the last few centimetres, push in a pinch of fiberfill to puff each pad.',
    ],
    padIds.filter((id) => !beans.some((b) => id === `paw-bean-${b}`)),
    { view: 'palm', fresh: [REGION.pad], ...(beans.length ? { escapes: 'shut' as const } : {}) },
  )
  if (beans.length)
    add(
      'pads',
      'Cut the slits and sew the flaps on',
      [
        'Trim the fur inside each flap bean\u2019s dotted outline down to the backing. Cut along the slit line across the toe, through the backing only; it will not fray, but a row of small zigzag round the slit stops it stretching.',
        'Lay each flap in its outline and sew it down across its end toward the toe tip only, with small ladder stitches. The rest stays free: the flap lifts from the wrist end like a lid, and the fingertip comes out through the slit under it.',
        'Sew the other half of each magnet or dot to the palm under the flap\u2019s free end, so the two halves meet when it is shut.',
      ],
      beans.map((id) => `paw-bean-${id}`),
      { view: 'palm', fresh: ['flaps', REGION.slit], escapes: 'open' },
    )
  if (split && L.toesBack)
    add(
      'pads',
      'Join the back toes',
      [`Pin Back toes to Back along seam ${L.toesBack}, matching the notches at each toe, and sew it as you did the palm.`],
      ['paw-back', 'paw-back-toes'],
      { view: 'back', fresh: [REGION.toes] },
    )
  if (design.claws)
    add(
      'paw',
      'Place the claws',
      [
        'On the back piece, put each claw on the fur side at its small circle, pointing inward (toward the wrist), its base at the edge. Stitch through the base or its hole so it stays put.',
        'They are sewn into the seam in the next step and point out when the paw is turned right side out.',
      ],
      [split ? 'paw-back-toes' : 'paw-back'],
      { view: 'back', fresh: ['claws'] },
    )
  add(
    'paw',
    'Sew the back to the palm',
    [
      `Put the back and the palm fur sides together. Pin around the edge: seam ${L.rim}${L.tips && L.tips !== L.rim ? ` along the sides and seam ${L.tips} round the toe tips` : ''}, matching the notches between the toes. Leave the cuff open.`,
      flip
        ? 'The palm\u2019s hemmed edge and the toe flap\u2019s faced edge meet but are not sewn together: that is the opening. Sew all round, and backstitch over the notches at its ends, which take the strain each time it opens. Clip into the allowance between the toes so the curves turn smoothly.'
        : 'Sew all round, slowly over the toes. Clip into the allowance between the toes, close to the stitching, so the curves turn smoothly.',
      'Turn the paw right side out through the cuff and pick the fur out of the seams with a pin or the slicker brush.',
    ],
    ['paw-back', 'paw-palm', 'paw-back-toes', 'paw-palm-toes'],
    { view: 'three', fresh: [REGION.fur, REGION.toes] },
  )
  if (design.cuffBand)
    add(
      'finish',
      'The cuff band',
      [
        'Sew the short ends of the cuff band together into a tube and fold it in half lengthwise, wrong sides in.',
        `Slip it over the cuff of the paw (inside out), raw edges together and the band\u2019s seam at a side, and sew seam ${L.cuff}, stretching the band to fit: its notches meet the middle of the back and of the palm.`,
      ],
      ['paw-cuff'],
      { view: 'three', fresh: [REGION.band] },
    )
  else
    add(
      'finish',
      'Hem the cuff',
      ['Fold the cuff edge in by the seam allowance over a strip of elastic, stretched a little, and sew it down with a zigzag.'],
      ['paw-back', 'paw-palm'],
      { view: 'three', fresh: [REGION.band] },
    )
  add(
    'finish',
    'Glove and batting',
    [
      `Put the glove on. ${design.pairing === 'middleRing' ? 'The middle and ring fingers go together into the wide centre toe' : 'The index and middle fingers go together into one centre toe'}; the thumb and little finger go into the low toes at the sides.`,
      'Wrap a thin layer of batting round the back of the gloved hand and a little into the tops of the toes, then slide the paw on over it. Add or take away batting until the paw is plump but the fingers can still bend.',
      flip
        ? 'Take the paw off and tack the batting to the glove with a few loose stitches. Leave the glove free of the toes: the fingers have to slide out of them.'
        : 'Take the paw off and tack the batting to the glove with a few loose stitches, and the glove\u2019s fingertips to the inside of the toes, so everything stays in place when you pull your hand out.',
      ...(beans.length ? [`Cut the ${fingerNames} fingertip${flapFingers.length > 1 ? 's' : ''} off the glove just past the last joint, and keep the batting clear of the slits so the fingertips find them.`] : []),
    ],
    [],
    { view: 'three', fresh: [] },
  )
  if (beans.length)
    add(
      'finish',
      'Using the bean flaps',
      [
        'Lift a flap by its wrist end and push the fingertip out through the slit. To close it, draw the fingertip back in and press the flap down until the magnet catches.',
      ],
      [],
      { view: 'palm', fresh: [], finished: true, escapes: 'open' },
    )
  if (flip)
    add(
      'finish',
      'Using the flip-top',
      [
        'Draw the fingers back out of the toes and out through the opening across the palm, then fold the toes back over the back of the paw. To close it, fold the toes forward and slide the fingers back in.',
      ],
      [],
      { view: 'three', fresh: [], finished: true, escapes: 'open' },
    )
  add(
    'finish',
    'Brush and trim',
    [
      'Brush all the seams. Trim the fur a little shorter around the pads and the beans so they stand out, and between the toes to show their shape.',
      'Make the second paw the same way, with the pieces cut flipped.',
    ],
    [],
    { view: 'three', fresh: [], finished: true },
  )

  const guide: Guide = {
    title,
    baseType: 'foam',
    intro: [
      'Handpaws, sewn over a pair of stretchy gloves. Print this guide once and keep it by you. The pattern pieces print separately, at full size, from the Pattern tab; the piece names and seam letters (A, B, C ...) here match the ones printed on them.',
      'In each picture the parts the step adds are in orange; the rest of the paw is in grey.',
    ],
    materials,
    tools,
    cut,
    steps,
  }
  return { guide, scenes }
}
