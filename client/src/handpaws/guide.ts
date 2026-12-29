import type { CutGroup, Guide, GuideStep, MaterialLine, StepScene } from '../guide/assembly'
import type { PatternPiece } from '../pattern/buildPattern'
import { colorName } from '../pattern/colorNames'
import { pileText } from '../model/fur'
import { isBackPaw, toeColor, toeFingers, toeName, type HandpawDesign } from './design'
import { buildBackPawGuide } from './backGuide'
import { REGION } from './mesh'
import { keepsToeBorder, openingFor, openingY } from './opening'
import { shapeFor, type HandpawPattern } from './pattern'
import { evalPaw } from './shape'

/**
 * The handpaws' assembly guide: what to buy, what to cut, and the build in order. The pads are domed and sewn onto
 * the palm, the toe pieces joined, the back sewn to the palm with the claws in the seam, then the cuff, the glove and
 * a little batting. Each step has a picture of the paw with the parts it adds in orange.
 */

export type PawView = 'palm' | 'back' | 'three' | 'side'

/** What a step's picture shows: the paw from one side, with some parts highlighted. */
export interface PawScene {
  view: PawView
  /** Regions (REGION values) to highlight, the claws, and a back-of-hand paw's finger loops. */
  fresh: (number | 'claws' | 'loops')[]
  /** The finished pair with fur, for the cover and the last step. */
  finished?: boolean
  /** The finger escapes drawn open (they are drawn shut otherwise). */
  escapes?: 'open' | 'shut'
  /** A paw worn on the back of the hand, its fingers bent. */
  bent?: boolean
}

export interface PawGuide {
  guide: Guide
  /** One per step. */
  scenes: PawScene[]
}

/** The head's step pictures are drawn from this; the paws draw their own (see `scenes`). */
export const NO_SCENE: StepScene = { done: [], fresh: [], base: false, eyes: false, nose: false }

export type Units = 'mm' | 'in'

/** Fabric to buy for some pieces: length off a 150 cm (60") wide bolt, in quarter metres or yards, with room to lay them out. */
export function yardage(pieces: PatternPiece[], sa: number, units: Units): string {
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
  if (isBackPaw(design)) return buildBackPawGuide(design, pattern, title, units)
  const pieces = pattern.pieces
  const byId = (id: string) => pieces.find((p) => p.id === id)
  const has = (id: string) => !!byId(id)
  const letter = (a: string, b: string) => pattern.seams.find((s) => s.ids?.[0] === a && s.ids?.[1] === b)?.label ?? ''
  const sa = pieces[0]?.seamAllowance ?? 6.35
  const flip = design.escapes.flip
  const beans = flip ? [] : design.escapes.beans
  const border = keepsToeBorder(design)
  const split = design.toeFur
  const pads = pieces.filter((p) => p.material === 'Minky')
  const furBody = pieces.filter((p) => p.material === 'Faux fur' && p.color === design.colors.fur)
  const furToes = pieces.filter((p) => p.material === 'Faux fur' && p.color !== design.colors.fur)
  const palmJoin = border ? 'paw-palm-flap' : 'paw-palm'
  const L = {
    rim: letter('paw-back', 'paw-palm'),
    tips: letter(split ? 'paw-back-toes' : 'paw-back', 'paw-palm-toes'),
    toesBack: letter('paw-back', 'paw-back-toes'),
    toesPalm: letter(palmJoin, 'paw-palm-toes'),
    cuff: letter('paw-back', 'paw-cuff'),
  }
  /** Short seams round the rim besides the sides and the toe tips: where a flip-top's flap meets the back. */
  const extraRim = pattern.seams.filter((q) => q.ids?.[0]?.startsWith('paw-back') && q.ids[1]?.startsWith('paw-palm') && q.label !== L.rim && q.label !== L.tips)
  const names = (list: string[]) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}` : (list[0] ?? ''))
  const nameOf = (id: string) => byId(id)?.name ?? id

  // a flip-top's elastic: the hem along the opening, the hand strap across the palm and the thumb loop (mm, each paw)
  const shape = shapeFor(design)
  let hem = 0
  if (flip) {
    const o = openingFor(shape, design)
    let last: [number, number] | null = null
    for (let x = shape.lo[0]; x <= shape.hi[0]; x += 2) {
      const y = openingY(o, x)
      if (evalPaw(shape, x, y, 0, true).d >= 0) continue
      if (last) hem += Math.hypot(x - last[0], y - last[1])
      last = [x, y]
    }
  }
  const strap = Math.round((design.hand.width * 0.9 + 2 * sa) / 5) * 5
  const loop = 70
  const elastic = (flip ? 2 * (Math.round(hem * 0.85) + strap + loop) : 0) + (design.cuffBand ? 0 : 450)
  const elasticAmount = units === 'in' ? `${Math.ceil(elastic / 25.4)}"` : `${Math.ceil(elastic / 100) * 10} cm`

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
  if (flip) materials.push({ what: 'Lining or fleece', amount: 'Two flap facings', note: 'For the underside of the flaps.' })
  if (design.claws) materials.push({ what: `Plastic claws, ${colorName(design.colors.claws)}`, amount: '8 (4 per paw)', note: 'Sew-in claws with a flat base or a hole to stitch through.' })
  materials.push({
    what: 'A pair of stretchy gloves',
    amount: '1 pair',
    note: flip
      ? 'Fingerless gloves, or gloves with the fingers cut off at the knuckles. Sewn in, they hold the paw on.'
      : beans.length
        ? `Thin knit gloves. Cut the fingertips off the ${beans.map((id) => toeName(design.pairing, id).toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' and $1')} finger${beans.reduce((n, id) => n + toeFingers(design.pairing)[id].length, 0) > 1 ? 's' : ''}.`
        : 'Thin knit gloves, in a colour close to the fur.',
  })
  materials.push({ what: 'Polyester batting and fiberfill', amount: 'A handful', note: 'A thin layer of batting gives the plump shape; a pinch of fiberfill domes each pad.' })
  if (elastic)
    materials.push({
      what: '6 mm (¼") elastic',
      amount: elasticAmount,
      note: [flip ? 'For the hems at the palm openings, the hand straps and the thumb loops.' : '', design.cuffBand ? '' : 'For the cuff hems.'].filter(Boolean).join(' '),
    })
  if (flip) materials.push({ what: 'Small sew-in magnets', amount: '8 (4 per paw)', note: 'Strong ones (neodymium): they hold through two layers of fur.' })
  if (beans.length) materials.push({ what: 'Tear-away stabilizer, or scraps of lining', amount: 'A few scraps', note: 'Behind the buttonholes while you sew them.' })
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
  const holeFingers = beans.flatMap((id) => toeFingers(design.pairing)[id])
  const fingerNames = names(holeFingers)
  const holePieces = pieces.filter((p) => p.id.startsWith('paw-palm') && p.labels.some((l) => l.text === 'slit')).map((p) => p.id)
  if (split && (!flip || border) && L.toesPalm)
    add(
      'pads',
      'Join the palm toes',
      [
        `Pin Palm toes to ${nameOf(palmJoin)} along seam ${L.toesPalm}, fur sides together, matching the notches at each toe. Push the fur in away from the edge as you pin.`,
        `Sew ${sa.toFixed(0)} mm in from the edge. Open the seam and brush the fur out of it from the right side.`,
      ],
      [palmJoin, 'paw-palm-toes'],
      { view: 'palm', fresh: [REGION.toes] },
    )
  if (beans.length)
    add(
      'pads',
      'Sew the buttonholes',
      [
        `The boxes under the beans on ${names(holePieces.map(nameOf))} are buttonholes. Trim the fur inside each box down to the backing and pin a scrap of stabilizer or lining behind it.`,
        'Sew round each box with a buttonhole stitch, or a narrow, close zigzag down the long sides and a wide one across the ends. Cut it open along the slit line, between the stitching.',
      ],
      holePieces,
      { view: 'palm', fresh: [REGION.slit] },
    )
  if (flip) {
    const flap = border ? ['paw-palm-flap', 'paw-palm-toes'] : ['paw-palm-toes']
    add(
      'pads',
      'Face the flap',
      [
        `Put Flap facing on ${border ? 'the flap (Palm flap and Palm toes, joined)' : nameOf('paw-palm-toes')}, right side to the fur side, and sew them together along the edge marked \u201cfaced edge\u201d. Turn the facing to the back, press the edge flat with your fingers and topstitch close to it. Baste the other edges together inside the seam allowance.`,
        'The faced edge is the top of the opening: the flap folds back from it.',
      ],
      [...flap, 'paw-flap-facing'],
      { view: 'palm', fresh: [REGION.toes] },
    )
    add(
      'pads',
      'Hem the palm opening',
      [
        'On Palm, fold the edge marked \u201copen: hem\u201d to the back by the seam allowance over a strip of elastic, stretched a little, and zigzag it down from notch to notch. This edge is the bottom of the opening; the elastic keeps it snug across your fingers.',
      ],
      ['paw-palm'],
      { view: 'palm', fresh: [REGION.fur], escapes: 'open' },
    )
  }
  add(
    'pads',
    'Sew the pads on',
    [
      `Lay each pad in its dotted outline on the palm side, matching it to the pad it names${beans.length ? ', each bean just above its buttonhole' : ''}. Trim the fur inside the outline down to the backing first, so the pad sits flat and the fur does not poke through.`,
      'Sew the pads down by hand with small ladder stitches, or with a narrow zigzag close to the edge. Before closing the last few centimetres, push in a pinch of fiberfill to puff each pad.',
    ],
    padIds,
    { view: 'palm', fresh: [REGION.pad] },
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
  if (flip) {
    add(
      'paw',
      'The magnets',
      [
        'Sew each magnet into a little pocket of lining on the back of the fur at its circle marked \u201cmagnet\u201d: in the two middle toes and low on the back, where the toe tips land when the toes fold back. Check that each pair attracts before you sew them down.',
      ],
      ['paw-back', 'paw-back-toes'],
      { view: 'three', fresh: [], escapes: 'open' },
    )
    add(
      'paw',
      'The hand strap and thumb loop',
      [
        `Cut a strip of elastic ${strap} mm long and pin its ends to the fur side of Palm at the notches marked \u201cstrap\u201d, so it lies across the palm. Seam ${L.rim} catches the ends; turned right side out, the strap lies inside across your palm and holds the paw on.`,
        `Sew the ends of a ${loop} mm strip of elastic together to the back of Palm at the circle marked \u201cthumb loop\u201d. Your thumb goes through the loop.`,
      ],
      ['paw-palm'],
      { view: 'palm', fresh: [] },
    )
  }
  add(
    'paw',
    'Sew the back to the palm',
    [
      `Put the back and the palm fur sides together. Pin around the edge: seam ${L.rim} along the sides${extraRim.length ? `, ${names(extraRim.map((q) => `seam ${q.label}`))} where the flap meets them` : ''}${L.tips && L.tips !== L.rim ? ` and seam ${L.tips} round the toe tips` : ''}, matching the notches between the toes. Leave the cuff open.`,
      flip
        ? 'The palm\u2019s hemmed edge and the flap\u2019s faced edge meet but are not sewn together: that is the opening. Sew all round, and backstitch over the notches at its ends, which take the strain each time it opens. Clip into the allowance between the toes so the curves turn smoothly.'
        : 'Sew all round, slowly over the toes. Clip into the allowance between the toes, close to the stitching, so the curves turn smoothly.',
      'Turn the paw right side out through the cuff and pick the fur out of the seams with a pin or the slicker brush.',
    ],
    ['paw-back', 'paw-palm', 'paw-back-toes', 'paw-palm-flap', 'paw-palm-toes'],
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
        ? 'Take the paw off and tack the batting to the glove with a few loose stitches. Then tack the glove inside the paw round the cuff and along the palm\u2019s hemmed opening, so the paw stays on with the toes folded back. Leave the glove free of the toes: the fingers have to slide out of them.'
        : 'Take the paw off and tack the batting to the glove with a few loose stitches, and the glove\u2019s fingertips to the inside of the toes, so everything stays in place when you pull your hand out.',
      ...(beans.length ? [`Cut the ${fingerNames} fingertip${holeFingers.length > 1 ? 's' : ''} off the glove just past the last joint, and keep the batting clear of the buttonholes so the fingertips find them.`] : []),
    ],
    [],
    { view: 'three', fresh: [] },
  )
  if (beans.length)
    add(
      'finish',
      'Using the buttonholes',
      ['Draw a fingertip back a little, bend it and push it out through its buttonhole. Draw it back in to hide it.'],
      [],
      { view: 'palm', fresh: [], finished: true, escapes: 'open' },
    )
  if (flip)
    add(
      'finish',
      'Using the flip-top',
      [
        'Draw the fingers back out of the toes and out through the opening across the palm, then fold the toes back over the back of the paw, where the magnets hold them. To close it, fold the toes forward and slide the fingers back in.',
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
