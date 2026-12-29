import type { CutGroup, Guide, GuideStep, MaterialLine } from '../guide/assembly'
import { colorName } from '../pattern/colorNames'
import { pileText } from '../model/fur'
import { liningColor, toeColor, toeName, type HandpawDesign } from './design'
import { REGION } from './mesh'
import { backPaw, radiusAt } from './backPaw'
import { capPieces } from './backPattern'
import { NO_SCENE, yardage, type PawGuide, type PawScene, type Units } from './guide'
import type { HandpawPattern } from './pattern'

/** Elastic lengths, rounded to 5 mm. */
const round5 = (mm: number) => Math.round(mm / 5) * 5

/**
 * The assembly guide for a paw worn on the back of the hand: the toes sewn to the back, then the back and its lining
 * sewn together and turned, with the finger loops and straps (or the fingertip caps) sewn on the lining first, then a
 * little batting, and for the half glove, the paw sewn to the glove.
 */
export function buildBackPawGuide(design: HandpawDesign, pattern: HandpawPattern, title: string, units: Units): PawGuide {
  const bp = backPaw(design)
  const pieces = pattern.pieces
  const has = (id: string) => pieces.some((p) => p.id === id)
  const sa = pieces[0]?.seamAllowance ?? 6.35
  const split = design.toeFur
  const loops = bp.style === 'loops'
  const letter = (a: string, b: string) => pattern.seams.find((s) => s.ids?.[0] === a && s.ids?.[1] === b)?.label ?? ''
  const seam = (test: (a: string, b: string) => boolean) => pattern.seams.find((s) => s.ids && test(s.ids[0], s.ids[1]))?.label ?? ''
  const L = {
    rim: letter('paw-back', 'paw-lining'),
    base: seam((a, b) => a === 'paw-back' && b !== 'paw-lining'),
    tips: seam((a, b) => a !== 'paw-back' && b === 'paw-lining'),
    toes: seam((a, b) => a.startsWith('paw-finger-') && b.startsWith('paw-toe-')),
  }
  const ids = (prefix: string) => pieces.filter((p) => p.id.startsWith(prefix)).map((p) => p.id)
  const toePieces = ids('paw-toe-')
  const fingerPieces = ids('paw-finger-')
  const darts = pieces.some((p) => p.info.some((i) => i.startsWith('V: a dart')))
  const furBody = pieces.filter((p) => p.material === 'Faux fur' && p.color === design.colors.fur)
  const furToes = pieces.filter((p) => p.material === 'Faux fur' && p.color !== design.colors.fur)
  const mm = (v: number) => (units === 'in' ? `${(v / 25.4).toFixed(1)}"` : `${v} mm`)
  const total = (v: number) => (units === 'in' ? `${Math.ceil(v / 25.4)}"` : `${Math.ceil(v / 100) * 10} cm`)

  // the elastic: a loop round each finger's first and middle bones and the thumb, snug, the ends overlapped 1 cm; the
  // straps from the paw's edge on one side, under the palm (or the wrist), to the edge on the other
  const fingerLoops = bp.loops.map((l) => {
    const c = bp.chains[l.chain]
    return { finger: c.name, length: round5(2 * Math.PI * (radiusAt(c, l.u) + 0.5) * 0.85 + 10) }
  })
  const straps = bp.strapAt.map((s) => {
    let xl = Infinity
    let xr = -Infinity
    for (let x = bp.shape.lo[0]; x < bp.shape.hi[0]; x += 1)
      if (bp.shell([x, s.y, bp.underside(x, s.y) + 0.8]) < 0) {
        xl = Math.min(xl, x)
        xr = Math.max(xr, x)
      }
    return { width: s.width, length: round5(0.85 * (xr - xl + 0.5 * design.hand.width) + 2 * sa) }
  })
  const caps = capPieces(bp, design).map((c) => ({ toe: c.toe, elastic: round5(2 * c.half * 0.8) }))

  // ------------------------------------------------------------------ what to buy
  const lining = liningColor(design)
  const materials: MaterialLine[] = [
    {
      what: `Faux fur, ${colorName(design.colors.fur)}`,
      amount: yardage(furBody, sa, units),
      note: `${pileText(design.pile)}. Brush the pile toward the toes before tracing; the NAP arrows point that way.`,
    },
  ]
  if (furToes.length) materials.push({ what: `Faux fur for the toes, ${colorName(toeColor(design))}`, amount: yardage(furToes, sa, units), note: 'The same pile as the body, or a little shorter.' })
  materials.push({
    what: `Minky or fleece for the lining, ${colorName(lining)}`,
    amount: units === 'in' ? 'A fat quarter (18" × 22")' : 'A 50 × 50 cm piece',
    note: 'Soft against the skin, with a little stretch.',
  })
  if (design.claws) materials.push({ what: `Plastic claws, ${colorName(design.colors.claws)}`, amount: '8 (4 per paw)', note: 'Sew-in claws with a flat base or a hole to stitch through.' })
  if (loops) {
    materials.push({
      what: `6 mm (¼") elastic, ${colorName(design.colors.cuff)}`,
      amount: total(2 * fingerLoops.reduce((n, l) => n + l.length, 0)),
      note: `For the finger loops: ${fingerLoops.length} per paw.`,
    })
    for (const s of straps)
      materials.push({
        what: `${s.width} mm (${s.width < 22 ? '¾' : '1'}") elastic, ${colorName(design.colors.cuff)}`,
        amount: total(2 * s.length),
        note: s === straps[0] ? 'For the palm straps.' : 'For the wrist straps.',
      })
  } else {
    materials.push({ what: `A pair of fingerless gloves, ${colorName(design.colors.cuff)}`, amount: '1 pair', note: 'Thin stretchy knit. The paws are sewn onto their backs.' })
    materials.push({ what: '6 mm (¼") elastic', amount: total(2 * caps.reduce((n, c) => n + c.elastic, 0)), note: 'For the hems of the fingertip caps.' })
  }
  materials.push({ what: 'Polyester batting', amount: 'A handful', note: 'A thin layer in the toes and over the back gives the plump shape.' })
  materials.push({ what: 'Thread', amount: 'Polyester, matching the fur', note: loops ? 'Strong thread: the loops and straps take a lot of pulling.' : 'Strong thread: the paws get pulled on and off a lot.' })
  const tools = [
    'Sharp craft knife or small pointed scissors (cut fur from the back, through the backing only)',
    'Marker for tracing on the fur backing',
    'Pins or sewing clips',
    'Sewing machine (a straight and a zigzag stitch), or a hand needle and a lot of patience',
    'Hand-sewing needle',
    'Pet slicker brush, to free the fur trapped in the seams',
  ]

  // ------------------------------------------------------------------ what to cut
  const cut: CutGroup[] = [
    {
      title: 'Fur',
      note: 'Trace with the pattern face down on the fur backing, the NAP arrow pointing with the pile. Cut one as traced and one flipped: one for each paw.',
      pieces: pieces.filter((p) => p.material === 'Faux fur'),
    },
    { title: 'Lining', note: 'Cut the lining one as traced and one flipped too, and the caps two of each.', pieces: pieces.filter((p) => p.material !== 'Faux fur') },
  ]

  // ------------------------------------------------------------------ the build
  const steps: GuideStep[] = []
  const scenes: PawScene[] = []
  const add = (stage: GuideStep['stage'], heading: string, text: string[], parts: string[], scene: PawScene) => {
    steps.push({ stage, title: heading, text, parts: parts.filter(has), scene: NO_SCENE })
    scenes.push(scene)
  }
  if (split && L.toes)
    add(
      'pads',
      'Join the toes',
      [
        `Pin each toe to its finger along seam ${L.toes}, fur sides together, matching the notches. Push the fur in away from the edge as you pin.`,
        `Sew ${sa.toFixed(0)} mm in from the edge. Open the seam and brush the fur out of it from the right side.`,
      ],
      [...fingerPieces, ...toePieces],
      { view: 'back', fresh: [REGION.toes] },
    )
  if (darts)
    add(
      'pads',
      'The darts',
      [
        'The V at the top of Back between each pair of toes is a dart, and so is the V near the end of each toe. Fold each one in half, fur sides together, so its two sides lie on each other, and sew from the open end to the point.',
        'They take in the fullness, so the back domes over the knuckles and the toes round off at the end.',
      ],
      ['paw-back', ...toePieces],
      { view: 'back', fresh: [REGION.fur, REGION.toes] },
    )
  if (design.claws)
    add(
      'pads',
      'Place the claws',
      [
        'On each toe, put each claw on the fur side at its small circle, pointing inward (toward the wrist), its base at the edge. Stitch through the base or its hole so it stays put.',
        'They are sewn into the seam with the lining and point out when the paw is turned right side out.',
      ],
      toePieces,
      { view: 'back', fresh: ['claws'] },
    )
  if (L.base)
    add(
      'pads',
      'Sew the toes to the back',
      [
        `Pin each ${split ? 'finger' : 'toe'} to the top edge of Back along seam ${L.base}, fur sides together, matching the notch in its middle. Each one runs from the point between two toes to the next (or to the edge).`,
        'Sew each one, starting and stopping exactly at those points, so the stitching of neighbouring toes meets there. Open the seams and brush the fur out.',
      ],
      ['paw-back', ...(split ? fingerPieces : toePieces)],
      { view: 'back', fresh: [REGION.toes] },
    )
  if (loops) {
    const byFinger = new Map<string, number[]>()
    for (const l of fingerLoops) byFinger.set(l.finger, [...(byFinger.get(l.finger) ?? []), l.length])
    const list = [...byFinger].map(([f, ls]) => `${f[0].toUpperCase()}${f.slice(1)} ${ls.map(mm).join(' and ')}`).join('; ')
    add(
      'paw',
      'The finger loops',
      [
        `Cut the strips of 6 mm elastic for the loops: ${list}. The first length of each finger is for its first bone, the second for its middle bone.`,
        'Overlap the ends of each strip by 1 cm and zigzag them into a ring. Lay each ring on the right side of Lining across its short line, and sew it down across the line, through the ring and the lining.',
      ],
      ['paw-lining'],
      { view: 'palm', fresh: ['loops'] },
    )
    add(
      'paw',
      'The straps',
      [
        `Cut a strip of ${straps[0].width} mm elastic ${mm(straps[0].length)} long for the palm strap and one of ${straps[1].width} mm elastic ${mm(straps[1].length)} long for the wrist strap.`,
        `Pin the ends of each to the right side of Lining at the notches marked strap, the strip lying across the lining. Seam ${L.rim} catches the ends.`,
      ],
      ['paw-lining'],
      { view: 'palm', fresh: [REGION.strap] },
    )
  } else
    add(
      'paw',
      'The fingertip caps',
      [
        `Fold the straight edge of each cap to the back by the seam allowance over a strip of 6 mm elastic (${caps.map((c) => `${mm(c.elastic)} for ${toeName(design.pairing, c.toe).toLowerCase()}`).join(', ')}), stretched a little, and zigzag it down.`,
        'Pin each cap right side up on the right side of Lining, its curve on the curve marked cap for its toe, and sew round the curve. The hemmed edge stays open: the fingertip slides in under it.',
      ],
      ['paw-lining', ...pieces.filter((p) => p.id.startsWith('paw-cap')).map((p) => p.id)],
      { view: 'palm', fresh: [REGION.lining] },
    )
  add(
    'paw',
    'Sew the back to the lining',
    [
      'Cut Lining down between the toes, along the lines, to the notches.',
      `Put the back and the lining right sides together, ${loops ? 'the loops and straps' : 'the caps'} inside between them. Pin round the edge: seam ${L.rim} along the sides and the wrist end${L.tips ? ` and seam ${L.tips} round each toe` : ''}, matching the notches.`,
      'The fur side is a little longer round the edge than the lining, to give the paw its shape: ease it in between the notches.',
      'Sew all round, slowly over the toes, turning the work at the bottom of each cut, and leave 8 cm open at the wrist end. Clip into the allowance round the curves and at the bottom of each cut, close to the stitching.',
      'Turn the paw right side out through the opening, pushing each toe out with a chopstick, and pick the fur out of the seams with a pin or the slicker brush.',
    ],
    ['paw-back', ...fingerPieces, ...toePieces, 'paw-lining'],
    { view: 'three', fresh: [REGION.fur, REGION.toes] },
  )
  add(
    'finish',
    'Batting',
    [
      'Push a thin layer of batting into each toe and over the back, until the paw is plump but still soft enough to bend.',
      'Turn the edges of the opening in and close it with small ladder stitches.',
    ],
    [],
    { view: 'side', fresh: [REGION.fur, REGION.toes] },
  )
  if (!loops)
    add(
      'finish',
      'Sew it to the glove',
      [
        'Put a glove on. Lay the paw on the back of your hand with each fingertip in its cap, and pin the lining to the glove across the back of the hand and the wrist.',
        'Take it off and sew them together there with long hand stitches through the lining and the glove only. Leave the toes free past the knuckles, so the fingers can bend under them.',
      ],
      [],
      { view: 'palm', fresh: [REGION.glove] },
    )
  add(
    'finish',
    'Putting it on',
    [
      loops
        ? 'Slip your hand through the wrist strap and the palm strap, then each finger through its loops. The toes lie along the backs of your fingers and follow them as they bend.'
        : 'Pull it on like a glove, sliding each fingertip into its cap. The toes lie along the backs of your fingers and follow them as they bend.',
    ],
    [],
    { view: 'side', fresh: [], finished: true, bent: true },
  )
  add(
    'finish',
    'Brush and trim',
    [
      'Brush all the seams. Trim the fur a little shorter between the toes to show that they are apart.',
      'Make the second paw the same way, with the pieces cut flipped.',
    ],
    [],
    { view: 'three', fresh: [], finished: true },
  )

  const guide: Guide = {
    title,
    baseType: 'foam',
    intro: [
      `Handpaws worn on the back of the hand: a fur paw over a lining, held on ${loops ? 'by elastic loops round the fingers and straps across the palm and wrist' : 'by a fingerless glove, with a cap over each fingertip'}. Your palm and fingertips stay bare. Print this guide once and keep it by you. The pattern pieces print separately, at full size, from the Pattern tab; the piece names and seam letters (A, B, C ...) here match the ones printed on them.`,
      'In each picture the parts the step adds are in orange; the rest of the paw is in grey.',
    ],
    materials,
    tools,
    cut,
    steps,
  }
  return { guide, scenes }
}
