import type { Design } from '../model/design'
import type { PatternPiece, PatternResult, PieceShape, SeamInfo } from '../pattern/buildPattern'
import { foamThicknessText } from '../pattern/buildPattern'
import { MIN_BACKING, PILE_OVERHANG, type LockPlace } from '../pattern/lockPieces'

/**
 * The assembly guide: what to buy, what to cut and in which order to build the head. Built from
 * the design and its pattern, so it names the pattern's own pieces and seam letters. Pure: the
 * pictures are drawn later from each step's pieces (see renderSteps.ts).
 *
 * The order is how fursuit heads are usually built. The base comes first (foam panels glued up
 * from the top of the head outward, or the printed parts joined), then the eyes go in. The fur
 * is sewn into one base coat, starting at the muzzle; extras like the hair and cheek fluff go onto the coat, and
 * the finished coat is glued down onto the base like a mask. Ears, neck and mouth follow, and
 * the nose and trimming finish it.
 */

/** What a step's picture shows. Piece ids refer to the pattern's pieces (and their shapes). */
export interface StepScene {
  /** Pieces already in place, drawn as they are. */
  done: string[]
  /** Pieces added in this step, highlighted. */
  fresh: string[]
  /** The finished base under the pieces: the foam panels or the printed shell. */
  base: boolean
  /** The base itself is what this step adds (a printed base). */
  freshBase?: boolean
  /** A printed base's moving jaw is what this step adds. */
  freshJaw?: boolean
  eyes: boolean
  freshEyes?: boolean
  nose: boolean
  /** Seen from the front three-quarter, not turned toward what the step adds (to show the ears' fronts). */
  frontView?: boolean
  /** Seen from higher up, to show the top of the head (hair locks). */
  fromAbove?: boolean
}

export type GuideStage = 'base' | 'coat' | 'finish'

export interface GuideStep {
  stage: GuideStage
  title: string
  /** Instructions, one paragraph each. */
  text: string[]
  /** Pattern pieces this step uses (shown as small outlines next to the picture). */
  parts: string[]
  /** How many of a part this step uses where that is fewer than are cut (a hair layer sews some of a group's locks). */
  counts?: Record<string, number>
  scene: StepScene
}

export interface MaterialLine {
  what: string
  amount: string
  note?: string
}

export interface CutGroup {
  title: string
  note?: string
  pieces: PatternPiece[]
}

export interface Guide {
  title: string
  baseType: Design['features']['baseType']
  materials: MaterialLine[]
  tools: string[]
  cut: CutGroup[]
  steps: GuideStep[]
}

type Units = 'mm' | 'in'

const STAGE_TITLE: Record<GuideStage, string> = {
  base: 'The base',
  coat: 'The fur coat',
  finish: 'Putting it together',
}
export const stageTitle = (s: GuideStage) => STAGE_TITLE[s]

// ------------------------------------------------------------------ pieces by kind

export type PieceKind = 'foam' | 'coat' | 'hair' | 'lock' | 'cheek' | 'ear' | 'neck' | 'mouth' | 'eye' | 'earInsert' | 'teeth' | 'other'

export function pieceKind(p: Pick<PatternPiece, 'id' | 'group'>): PieceKind {
  const id = p.id
  if (p.group === 'foam') return 'foam'
  if (id === 'template:eye') return 'eye'
  if (id.startsWith('template:earInsert')) return 'earInsert'
  if (/^template:(teeth|fang|tongueInsert)/.test(id)) return 'teeth'
  if (/^fur:(palate|mouthBed|mouthBack|tongue)/.test(id)) return 'mouth'
  if (id.startsWith('fur:ear')) return 'ear'
  if (id.startsWith('fur:skirt-')) return 'neck'
  if (id.startsWith('fur:hair-')) return 'hair'
  if (/^(fur|template):(lock-|hairbase-)/.test(id)) return 'lock'
  if (id.startsWith('fur:cheekfluff-')) return 'cheek'
  if (p.group === 'fur') return 'coat'
  return 'other'
}


// ------------------------------------------------------------------ build order

interface Unit {
  id: string
  name: string
  area: number
}

/**
 * The order to join pieces in: start from `start`, then always add the piece with the most seam
 * shared with what is already joined (so each new piece has an edge to line up with). Pieces
 * sharing no seam with the rest come last. Returns groups of pieces, one group per step.
 */
export function joinOrder(units: Unit[], seams: SeamInfo[], start: string, steps: number): string[][] {
  const ids = new Set(units.map((u) => u.id))
  const shared = new Map<string, Map<string, number>>()
  const link = (a: string, b: string, l: number) => {
    if (!shared.has(a)) shared.set(a, new Map())
    shared.get(a)!.set(b, (shared.get(a)!.get(b) ?? 0) + l)
  }
  for (const s of seams) {
    if (!s.ids) continue
    const [a, b] = s.ids
    if (a === b || !ids.has(a) || !ids.has(b)) continue
    link(a, b, s.length)
    link(b, a, s.length)
  }
  const area = new Map(units.map((u) => [u.id, u.area]))
  const order: string[] = []
  const placed = new Set<string>()
  const add = (id: string) => {
    order.push(id)
    placed.add(id)
  }
  add(ids.has(start) ? start : units[0].id)
  while (placed.size < ids.size) {
    let best: string | null = null
    let bestScore = -1
    for (const u of units) {
      if (placed.has(u.id)) continue
      let s = 0
      for (const [o, l] of shared.get(u.id) ?? []) if (placed.has(o)) s += l
      const score = s > 0 ? s + 1e-6 * (area.get(u.id) ?? 0) : -1
      if (score > bestScore) {
        bestScore = score
        best = u.id
      }
    }
    if (best === null || bestScore < 0) {
      // Nothing left touches what is joined: the rest go on as they come, biggest first.
      for (const u of [...units].sort((a, b) => b.area - a.area)) if (!placed.has(u.id)) add(u.id)
      break
    }
    add(best)
  }
  // Split into steps of about equal size; the first step has the start piece and its first neighbour.
  const n = order.length
  const k = Math.max(1, Math.min(steps, n === 1 ? 1 : Math.ceil(n / 1.5)))
  const out: string[][] = []
  for (let i = 0; i < k; i++) {
    const a = Math.round((i * n) / k)
    const b = Math.round(((i + 1) * n) / k)
    if (b > a) out.push(order.slice(a, b))
  }
  return out
}

/** Seams joining `fresh` pieces to each other or to `done` ones. */
function seamsBetween(seams: SeamInfo[], fresh: string[], done: string[], group: SeamInfo['group']): SeamInfo[] {
  const f = new Set(fresh)
  const all = new Set([...fresh, ...done])
  return seams.filter((s) => s.group === group && s.ids && (f.has(s.ids[0]) || f.has(s.ids[1])) && all.has(s.ids[0]) && all.has(s.ids[1]))
}

const letters = (ss: SeamInfo[]) => {
  const l = [...new Set(ss.map((s) => s.label))].sort((a, b) => a.length - b.length || a.localeCompare(b))
  return l.length === 1 ? `seam ${l[0]}` : `seams ${l.slice(0, -1).join(', ')} and ${l[l.length - 1]}`
}

const listNames = (names: string[]) => {
  const u = [...new Set(names)]
  return u.length <= 1 ? (u[0] ?? '') : `${u.slice(0, -1).join(', ')} and ${u[u.length - 1]}`
}

/** The piece's name for instructions: "the Cheek pieces" for a mirror pair. */
const pieceName = (p: PatternPiece) => (p.quantity > 1 ? `${p.name} (×${p.quantity})` : p.name)

/** A point on the piece's shape, to sort front to back (largest z is the front). */
function centroid(shape: PieceShape | undefined): [number, number, number] | null {
  if (!shape) return null
  const P = shape.positions
  let x = 0
  let y = 0
  let z = 0
  const n = P.length / 3
  for (let i = 0; i < P.length; i += 3) {
    x += P[i]
    y += P[i + 1]
    z += P[i + 2]
  }
  return n ? [x / n, y / n, z / n] : null
}

// ------------------------------------------------------------------ materials

/** A length rounded up to 10 cm or 4 inches. */
const fmtLen = (mm: number, units: Units) => (units === 'mm' ? `${Math.ceil(mm / 100) * 10} cm` : `${Math.ceil(mm / 25.4 / 4) * 4}"`)

/** Pieces' total area (mm²), counting each cut and the seam allowance around it. */
function cutArea(ps: PatternPiece[]): number {
  let a = 0
  for (const p of ps) {
    let per = 0
    let perim = 0
    const o = p.outline
    for (let i = 0; i < o.length; i++) {
      const [x0, y0] = o[i]
      const [x1, y1] = o[(i + 1) % o.length]
      per += x0 * y1 - x1 * y0
      perim += Math.hypot(x1 - x0, y1 - y0)
    }
    a += (Math.abs(per) / 2 + perim * p.seamAllowance) * p.quantity
  }
  return a
}

/** Fabric to buy for some pieces: length off a 150 cm (60") wide roll, with room for the nap and waste. */
function fabricAmount(ps: PatternPiece[], units: Units): string {
  const width = units === 'mm' ? 1500 : 60 * 25.4
  // Pieces all point the nap the same way, so they nest poorly: allow 60% more.
  const len = Math.max(250, (cutArea(ps) * 1.6) / width)
  return units === 'mm' ? `about ${fmtLen(len, units)} of 150 cm wide` : `about ${fmtLen(len, units)} of 60" wide`
}

function sheetAmount(ps: PatternPiece[], units: Units): string {
  // Areas are in mm²; allow 40% for the waste between pieces.
  const a = cutArea(ps) * 1.4
  if (units === 'mm') {
    const cm2 = a / 100
    if (cm2 < 400) return `about ${Math.max(10, Math.ceil(cm2 / 10) * 10)} cm²`
    const side = Math.ceil(Math.sqrt(cm2) / 5) * 5
    return `about ${Math.ceil(cm2 / 100) * 100} cm² (a ${side} × ${side} cm sheet)`
  }
  const in2 = a / 645.16
  if (in2 < 64) return `about ${Math.max(2, Math.ceil(in2 / 2) * 2)} sq in`
  const side = Math.ceil(Math.sqrt(in2) / 2) * 2
  return `about ${Math.ceil(in2 / 10) * 10} sq in (a ${side}" × ${side}" sheet)`
}

// ------------------------------------------------------------------ the guide

export interface GuideOptions {
  /** A printed moving jaw: how it is hinged (the 3D print tab's Jaw hinge setting). */
  jawHinge?: 'bolt' | 'pins'
  /** The bolt length the printed hinge needs (mm), when it uses bolts. */
  boltLength?: number
}

export function buildGuide(
  design: Design,
  pattern: Pick<PatternResult, 'pieces' | 'seams' | 'shapes' | 'jawFoam' | 'darts' | 'locks'>,
  title: string,
  units: Units = 'mm',
  opts: GuideOptions = {},
): Guide {
  const { pieces, seams } = pattern
  const byId = new Map(pieces.map((p) => [p.id, p]))
  const shapeOf = new Map((pattern.shapes ?? []).map((s) => [s.id, s]))
  const kind = (k: PieceKind) => pieces.filter((p) => pieceKind(p) === k)
  const ids = (ps: PatternPiece[]) => ps.map((p) => p.id)
  const f = design.features
  const printed = f.baseType === 'printed'
  const steps: GuideStep[] = []
  const unit = (p: PatternPiece): Unit => ({ id: p.id, name: p.name, area: p.stats.area * p.quantity })

  const foam = kind('foam')
  const coat = kind('coat')
  const hair = kind('hair')
  const cheek = kind('cheek')
  const ears = kind('ear')
  const neck = kind('neck')
  const mouth = kind('mouth')
  const teeth = kind('teeth')
  const eyeT = kind('eye')
  const earInsert = kind('earInsert')
  const flatEyes = f.eyeStyle === 'flat'
  const followMe = f.eyeStyle === 'followMe'

  // ---------------- the base
  const foamDone: string[] = []
  if (printed) {
    steps.push({
      stage: 'base',
      title: 'Print and join the base',
      text: [
        'Print the head parts from the 3D print tab. Each part is laid flat for the print bed; the file names match the part names.',
        'Glue neighbouring parts edge to edge (superglue or two-part epoxy), then reinforce the seams on the inside with a strip of fibreglass, mesh tape or more glue.',
        'Sand the outside smooth where the fur will be glued, so no edge shows through it.',
      ],
      parts: [],
      scene: { done: [], fresh: [], base: true, freshBase: true, eyes: false, nose: false },
    })
    if (f.movingJaw) {
      steps.push({
        stage: 'base',
        title: 'Fit the moving jaw',
        text: [
          `The lower jaw prints as its own part, with an arm on each side that reaches back inside the cheek to the hinge, ${Math.round(design.params.jawHingeBack)} mm behind the mouth corner. Do not glue it to the head.`,
          opts.jawHinge === 'pins'
            ? 'On each side, push a printed hinge pin in from outside through the hole in the cheek, the boss inside it and the jaw arm, then press a pin cap onto the end. Pins are good for test fits; for a head you will wear, rebuild the parts with bolts (3D print tab, Jaw hinge) and use those.'
            : `On each side, push an M5${opts.boltLength ? ` × ${opts.boltLength} mm` : ''} button-head bolt in from outside through the hole in the cheek and the boss inside it, then put on a washer, the jaw arm, another washer and a nyloc nut. Tighten until the jaw swings freely without wobbling.`,
          'Check it opens and closes freely before you go on. A strap or elastic under your chin keeps the jaw following yours.',
        ],
        parts: [],
        scene: { done: [], fresh: [], base: true, freshJaw: true, eyes: false, nose: false },
      })
    }
  } else if (foam.length) {
    // The foam pieces of a moving jaw (by area, whatever the foam seams on it), built as their own part.
    const onJaw = new Set(f.movingJaw ? (pattern.jawFoam ?? []) : [])
    const head = foam.filter((p) => !onJaw.has(p.id))
    const jaw = foam.filter((p) => onJaw.has(p.id))
    // Start at the top of the head: the biggest piece on the centre line.
    const centre = head.filter((p) => !p.mirrored).sort((a, b) => b.stats.area - a.stats.area)
    const start = (centre.find((p) => /topStrip/.test(p.id)) ?? centre[0] ?? head[0])?.id
    const groups = start ? joinOrder(head.map(unit), seams, start, 6) : []
    // Darts close before any piece is joined: a piece takes its curve from them.
    const darted = (pattern.darts ?? []).filter((d) => byId.has(d.pieceId))
    if (darted.length) {
      const each = darted.map((d) => `${listNames(d.darts.map((x) => x.name))} of the ${d.piece}${d.quantity > 1 ? ' (both pieces)' : ''}`)
      steps.push({
        stage: 'base',
        title: 'Close the darts',
        text: [
          `Before joining any pieces, glue the darts closed: ${listNames(each)}. A dart is the V cut into the edge of a piece, labelled "glue closed" on both sides.`,
          'Brush contact cement thinly on both sides of the V, let it go tacky, then press them together from the edge to the tip, matching the marks. The piece curves as the dart closes.',
        ],
        parts: darted.map((d) => d.pieceId),
        scene: { done: [], fresh: darted.map((d) => d.pieceId), base: false, eyes: false, nose: false },
      })
    }
    groups.forEach((g, i) => {
      const fresh = g
      const ss = seamsBetween(seams, fresh, foamDone, 'foam')
      const names = listNames(fresh.map((id) => pieceName(byId.get(id)!)))
      const text: string[] = []
      if (i === 0) {
        text.push(
          (/topStrip/.test(start) ? `Start at the top of the head with the ${names}. ` : `Start with the ${names}, the biggest piece on the centre line. `) +
            'Trace each piece on the outside face of the foam and cut straight down, with a fresh blade. Where the pattern gives a bevel angle, cut that edge at the angle instead.',
        )
        if (ss.length) text.push(`Glue them together along ${letters(ss)}: brush contact cement thinly on both edges, let it go tacky, then press the edges together, matching the notches.`)
      } else {
        text.push(`Add the ${names}${ss.length ? `, matching ${letters(ss)}` : ''}.`)
        text.push('Contact cement on both edges, wait until it is tacky, then press together from one end of the seam to the other. The foam curves into shape as the seams close.')
      }
      const bev = ss.filter((s) => s.bevel && s.bevel.max >= 10)
      if (bev.length) text.push(`Bevel ${letters(bev)} as marked on the pattern before gluing, so those seams close without a gap.`)
      steps.push({ stage: 'base', title: i === 0 ? 'Start the foam base' : 'Build up the foam base', text, parts: fresh, scene: { done: [...foamDone], fresh, base: false, eyes: false, nose: false } })
      foamDone.push(...fresh)
    })
    if (jaw.length) {
      const ss = seamsBetween(seams, ids(jaw), [], 'foam')
      steps.push({
        stage: 'base',
        title: 'Build the moving jaw',
        text: [
          `Glue the ${listNames(jaw.map(pieceName))} together${ss.length ? ` along ${letters(ss)}` : ''}. The lower jaw is a separate part.`,
          `Fix it to the head at the hinge points marked on the pattern (${Math.round(design.params.jawHingeBack)} mm behind the mouth corners) with bolts, rivets or a strip of elastic, so it opens with your own jaw.`,
        ],
        parts: ids(jaw),
        scene: { done: [...foamDone], fresh: ids(jaw), base: false, eyes: false, nose: false },
      })
      foamDone.push(...ids(jaw))
    }
    steps.push({
      stage: 'base',
      title: 'Clean up the base',
      text: [
        'Trim any foam that sticks out at the seams and sand or cut the outside smooth with scissors, so no ridge shows through the fur.',
        'Try the base on and check that you can see out of it; enlarge the vision holes if you need to.',
      ],
      parts: [],
      scene: { done: [...foamDone], fresh: [], base: false, eyes: false, nose: false },
    })
  }

  // The base as later pictures show it.
  const baseScene = printed ? { done: [] as string[], base: true } : { done: [...foamDone], base: false }

  // ---------------- eyes
  if (eyeT.length || followMe) {
    const text = flatEyes
      ? [
          'Flat eyes: cut two eyes from rigid plastic sheet with the Eye opening template (one of them flipped), and print or paint the eye artwork on the front. The head is flat around each opening, so the sheet sits flush.',
          'Glue a piece of buckram or eye mesh behind the openings so you can see out, then glue the eyes into the openings from behind.',
        ]
      : followMe
        ? [
            'Follow-me eyes: glue the printed eye artwork onto the flat eye plates and glue each plate over the back of its printed socket.',
            'Push the sockets into the eye openings from the outside and glue their flanges to the inside of the head.',
          ]
        : [
            'Domed eyes: shape the eye lenses over a dome or buy cabochons the size of the Eye opening template, and paint the iris and pupil to its guide lines.',
            'Glue buckram or eye mesh behind the openings, then glue the eyes in from behind.',
          ]
    steps.push({
      stage: 'base',
      title: 'Put in the eyes',
      text,
      parts: ids(eyeT),
      scene: { ...baseScene, fresh: [], eyes: true, freshEyes: true, nose: false },
    })
  }

  // ---------------- the fur coat
  const coatDone: string[] = []
  if (coat.length) {
    // Start at the muzzle: the piece furthest forward.
    const front = [...coat].sort((a, b) => (centroid(shapeOf.get(b.id))?.[2] ?? 0) - (centroid(shapeOf.get(a.id))?.[2] ?? 0))
    const start = (front.find((p) => /muzzle/i.test(p.id)) ?? front[0]).id
    const groups = joinOrder(coat.map(unit), seams, start, 6)
    groups.forEach((g, i) => {
      const ss = seamsBetween(seams, g, coatDone, 'fur')
      const names = listNames(g.map((id) => pieceName(byId.get(id)!)))
      const text: string[] = []
      if (i === 0) {
        text.push(
          'The fur is sewn into one coat before any of it goes on the head. Cut the fur from the back, through the backing only, with small snips or a craft knife, so the pile is not cut short. Every piece has an arrow: lay it in the direction the fur lies.',
          `Start at the muzzle with the ${names}.${ss.length ? ` Sew ${letters(ss)} with the fur sides together, matching the notches, and push the fur into the piece as you sew so little is caught in the seam.` : ''}`,
        )
      } else {
        text.push(`Sew on the ${names}${ss.length ? ` along ${letters(ss)}` : ''}, fur sides together.`)
        if (i === groups.length - 1) text.push('Turn the coat right side out and brush the seams with a pet brush to free the trapped fur.')
      }
      steps.push({ stage: 'coat', title: i === 0 ? 'Start the fur coat' : 'Sew the fur coat', text, parts: g, scene: { done: [...coatDone], fresh: g, base: false, eyes: false, nose: false } })
      coatDone.push(...g)
    })
  }
  if (hair.length) {
    const ss = seamsBetween(seams, ids(hair), [], 'fur')
    steps.push({
      stage: 'coat',
      title: 'Add the hair',
      text: [
        `${ss.length ? `Sew the hair pieces together along ${letters(ss)}. ` : ''}Pin the hair to the coat along the hair line marked on the head top pieces and sew it on by hand, fur sides together, so it can be brushed up over the seam.`,
      ],
      parts: ids(hair),
      scene: { done: [...coatDone], fresh: ids(hair), base: false, eyes: false, nose: false },
    })
    coatDone.push(...ids(hair))
  }
  steps.push(...lockSteps(pieces, pattern.locks ?? [], coatDone))
  if (cheek.length) {
    const ss = seamsBetween(seams, ids(cheek), [], 'fur')
    steps.push({
      stage: 'coat',
      title: 'Add the cheek fluff',
      text: [
        `${ss.length ? `Sew the pieces of each cheek patch together along ${letters(ss)}. ` : ''}Pin a patch to each cheek of the coat along the cheek fluff line marked on the cheek pieces (the mirrored piece goes on the right cheek) and sew it on by hand, fur sides together, so the fluff can be brushed out over the seam.`,
      ],
      parts: ids(cheek),
      scene: { done: [...coatDone], fresh: ids(cheek), base: false, eyes: false, nose: false },
    })
    coatDone.push(...ids(cheek))
  }

  // ---------------- putting it together
  if (coatDone.length) {
    steps.push({
      stage: 'finish',
      title: 'Glue the coat onto the base',
      text: [
        'Pull the coat over the base like a mask. Start at the muzzle and the eyes: line the eye openings up, then glue the fur down around them with fabric glue or hot glue, a little at a time.',
        'Work outward from the face to the back of the head, smoothing the coat as you go so it doesn\'t wrinkle. Glue the edges at the neck opening last, folding them over to the inside.',
        ...(f.movingJaw
          ? [
              'Moving jaw: glue the fur below the lip line to the lower jaw only, and leave it unglued for a finger\'s width around each hinge so the fur can stretch when the mouth opens. Open and close the jaw a few times while the glue sets.',
              ...(printed ? ['Leave the fur over the hinge heads loose too, so you can get to them later.'] : []),
            ]
          : []),
      ],
      parts: [],
      scene: { done: [...baseScene.done], fresh: [...coatDone], base: baseScene.base, eyes: true, nose: false },
    })
  }
  const shown = [...baseScene.done, ...coatDone]
  if (ears.length) {
    const ss = seamsBetween(seams, ids(ears), [], 'fur')
    // With the wrap band the front is cut from the back fur and the smaller inner ear goes on it.
    const of = (prefix: string) => ears.filter((p) => p.id.startsWith(`fur:${prefix}`))
    const fronts = of('earFront')
    const fluffs = of('earFluff')
    // With the wrap band the inner ear (and its tip part with Inner too) are patches glued inside the line, so
    // only the back and front tip pieces are sewn on as tip pieces.
    const tipPieces = ears.filter((p) => /^fur:ear(Outer|Front)Tip/.test(p.id))
    const innerTip = ears.find((p) => /^fur:earInnerTip/.test(p.id))
    const patches = innerTip ? `the Inner ear and the ${innerTip.name.replace(/ \((left|right)\)$/, '')} inside the line, edges butted` : 'the Inner ear inside the line'
    // Tip seams join pieces of one layer (back, front or inner ear); side seams join the back and the front.
    const layer = (id: string) => (/^fur:earOuter/.test(id) ? 'back' : /^fur:earFront/.test(id) ? 'front' : /^fur:earInner/.test(id) ? 'inner' : '')
    const tips = ss.filter((sm) => sm.ids && ['back', 'front'].includes(layer(sm.ids[0])) && layer(sm.ids[0]) === layer(sm.ids[1]))
    const sides = ss.filter((sm) => sm.ids && [layer(sm.ids[0]), layer(sm.ids[1])].sort().join() === 'back,front')
    const wrapped = fronts.length
      ? [
          ...(tipPieces.length
            ? [`Sew each tip piece to the piece below it first (${listNames(tipPieces.map((p) => p.name.replace(/ \((left|right)\)$/, '')))})${tips.length ? `, along ${letters(tips)}` : ''}.`]
            : []),
          `On each Ear front, shave the fur inside the inner ear line. Glue or zigzag ${patches}, then pull the front’s fur over its edge.`,
          `Sew each Ear front to its Ear back${sides.length ? ` along ${letters(sides)}` : ''}, fur sides together, leaving the base open. Turn them right side out.`,
        ]
      : [`Sew each Ear back to its Inner ear${ss.length ? ` along ${letters(ss)}` : ''}, fur sides together, leaving the base open. Turn them right side out.`]
    // With an Ear front or Ear fluff the work is on the ears' fronts: the picture shows them from the front, and the
    // list beside it (which shows only the first few pieces) starts with one Ear front, Inner ear and Ear fluff.
    const onFront = fronts.length > 0 || fluffs.length > 0
    const kindOf = (id: string) => (/^fur:ear[A-Za-z]+Tip/.test(id) ? -1 : ['fur:earFront', 'fur:earInner', 'fur:earFluff', 'fur:earOuter'].findIndex((k) => id.startsWith(k)))
    const firsts = onFront ? [0, 1, 2, 3].map((k) => ears.find((p) => kindOf(p.id) === k)).filter((p): p is PatternPiece => !!p) : []
    const earParts = [...ids(firsts), ...ids(ears.filter((p) => !firsts.includes(p)))]
    steps.push({
      stage: 'finish',
      title: 'Make and attach the ears',
      text: [
        ...wrapped,
        ...(earInsert.length > 1
          ? ['The left and right ears have different shapes: keep each piece with its own ear (the pieces are marked left and right).']
          : []),
        earInsert.length > 1
          ? 'Cut the left and right Ear inserts from craft foam or plastic canvas and slide each into its own ear so it holds its shape.'
          : earInsert.length
          ? 'Cut two Ear inserts from craft foam or plastic canvas (one flipped) and slide one into each ear so it holds its shape.'
          : printed
            ? 'Slide the fur ears over the printed ears and glue them in place.'
            : 'Stuff or stiffen the ears so they hold their shape.',
        'Glue or sew the ears onto the head where the pattern marks them, then brush the fur over the join.',
        ...(fluffs.length
          ? ['Add the ear fluff last: sew or glue each Ear fluff onto its Inner ear along the ear fluff line, its base at the base of the ear, and brush it up and forward over the inner ear.']
          : []),
      ],
      parts: [...earParts, ...ids(earInsert)],
      scene: { done: [...shown], fresh: ids(ears), base: baseScene.base, eyes: true, nose: false, ...(onFront ? { frontView: true } : {}) },
    })
    shown.push(...ids(ears))
  }
  if (neck.length) {
    const ss = seamsBetween(seams, ids(neck), [], 'fur')
    steps.push({
      stage: 'finish',
      title: 'Sew on the neck',
      text: [
        `Sew the neck pieces together${ss.length ? ` along ${letters(ss)}` : ''}, fur sides together.`,
        'Sew the top edge of the neck to the edge of the coat at the neck opening (by hand, from the inside), and hem the bottom edge.',
      ],
      parts: ids(neck),
      scene: { done: [...shown], fresh: ids(neck), base: baseScene.base, eyes: true, nose: false },
    })
    shown.push(...ids(neck))
  }
  if (mouth.length || teeth.length) {
    const text: string[] = []
    if (mouth.length) text.push(`Sew the mouth lining (${listNames(mouth.map((p) => p.name))}) along the edges marked on each piece and glue it inside the mouth, the palate to the upper lip edge and the mouth bed to the lower one.`)
    if (teeth.length) text.push('Cut the teeth from craft foam or thermoplastic with their templates, seal and paint them, and glue them along the lip edges.')
    steps.push({ stage: 'finish', title: 'Finish the mouth', text, parts: [...ids(mouth), ...ids(teeth)], scene: { done: [...shown], fresh: [], base: baseScene.base, eyes: true, nose: false } })
  }
  steps.push({
    stage: 'finish',
    title: 'Nose and finishing',
    text: [
      'Glue the nose on (a sculpted foam nose sealed with fabric paint or plasti-dip, or a resin one).',
      'Trim the fur short around the eyes, the muzzle and the lips with scissors or clippers so the face reads clearly, then brush the whole head.',
    ],
    parts: [],
    scene: { done: [...shown], fresh: [], base: baseScene.base, eyes: true, nose: true },
  })

  // ---------------- materials and cutting
  const furPieces = pieces.filter((p) => p.group === 'fur' && p.material === 'Fur')
  const byColor = new Map<string, PatternPiece[]>()
  for (const p of furPieces) {
    const k = p.colorName || p.color
    byColor.set(k, [...(byColor.get(k) ?? []), p])
  }
  const materials: MaterialLine[] = []
  for (const [name, ps] of byColor) materials.push({ what: `Fur: ${name}`, amount: fabricAmount(ps, units), note: `${ps.length} piece${ps.length > 1 ? 's' : ''}` })
  const otherFabric = pieces.filter((p) => p.group === 'fur' && p.material !== 'Fur')
  const byMaterial = new Map<string, PatternPiece[]>()
  for (const p of otherFabric) byMaterial.set(p.material, [...(byMaterial.get(p.material) ?? []), p])
  for (const [m, ps] of byMaterial) materials.push({ what: m, amount: fabricAmount(ps, units), note: listNames(ps.map((p) => p.name)) })
  if (foam.length) materials.push({ what: `Upholstery foam ${foamThicknessText(design.params.foamThickness)}`, amount: sheetAmount(foam, units), note: 'L200 or similar' })
  if (printed) materials.push({ what: '3D printed base', amount: 'see the 3D print tab', note: 'PLA or PETG' })
  if (eyeT.length && flatEyes) materials.push({ what: 'Rigid plastic sheet (eyes)', amount: sheetAmount(eyeT, units), note: 'PETG, styrene or acrylic, about 1 mm' })
  const templateMaterials = new Map<string, PatternPiece[]>()
  for (const p of pieces.filter((x) => x.group === 'template')) templateMaterials.set(p.material, [...(templateMaterials.get(p.material) ?? []), p])
  for (const [m, ps] of templateMaterials) materials.push({ what: m, amount: sheetAmount(ps, units), note: listNames(ps.map((p) => p.name)) })

  const tools = [
    ...(foam.length ? ['Contact cement and a brush', 'A sharp craft knife and spare blades'] : []),
    ...(printed ? ['Superglue or epoxy, sandpaper'] : []),
    'Fabric scissors or snips for cutting fur from the back',
    'Sewing machine or needle and strong thread',
    'Hot glue or fabric glue',
    'A pet slicker brush',
    'Marker and pins or clips',
  ]

  const cut: CutGroup[] = []
  const add = (t: string, ps: PatternPiece[], note?: string) => ps.length && cut.push({ title: t, pieces: ps, note })
  const dartList = (pattern.darts ?? []).filter((d) => foam.some((p) => p.id === d.pieceId)).map((d) => `${d.piece}: ${listNames(d.darts.map((x) => x.name))}`)
  const dartNote = dartList.length ? ` Darts: ${dartList.join('; ')}. Cut each V out on its lines; it is glued closed before the pieces are joined.` : ''
  add('Foam', foam, `Trace on the outside face of the foam. No seam allowance: cut on the line.${dartNote}`)
  for (const [name, ps] of byColor) add(`Fur: ${name}`, ps, 'Cut from the back, nap arrows all pointing the same way. Seam allowance is included.')
  for (const [m, ps] of byMaterial) add(m, ps)
  add('Templates', pieces.filter((p) => p.group === 'template'))

  return { title, baseType: f.baseType, materials, tools, cut, steps }
}

// ------------------------------------------------------------------ hair built from locks

/** "A1-A4, B2, C1-C3": lock labels by piece letter, runs of numbers joined. */
export function lockRanges(labels: string[]): string {
  const byLetter = new Map<string, number[]>()
  for (const l of labels) {
    const m = /^([A-Z]+)(\d+)$/.exec(l)
    if (!m) continue
    byLetter.set(m[1], [...(byLetter.get(m[1]) ?? []), Number(m[2])])
  }
  const out: string[] = []
  for (const [letter, ns] of [...byLetter].sort((a, b) => a[0].localeCompare(b[0]))) {
    const sorted = [...new Set(ns)].sort((a, b) => a - b)
    for (let i = 0; i < sorted.length; ) {
      let j = i
      while (j + 1 < sorted.length && sorted[j + 1] === sorted[j] + 1) j++
      out.push(j > i ? `${letter}${sorted[i]}-${letter}${sorted[j]}` : `${letter}${sorted[i]}`)
      i = j + 1
    }
  }
  return out.join(', ')
}

/** Where a layer's tips point, in words ("back", "forward and to the sides"). */
function tipWords(ls: LockPlace[]): string {
  const count = new Map<string, number>()
  for (const l of ls) {
    const d = Math.abs(((((l.direction + 180) % 360) + 360) % 360) - 180)
    const w = d <= 50 ? 'back' : d >= 130 ? 'forward' : 'to the side'
    count.set(w, (count.get(w) ?? 0) + 1)
  }
  const sides = ls.filter((l) => {
    const d = Math.abs(((((l.direction + 180) % 360) + 360) % 360) - 180)
    return d > 50 && d < 130
  })
  const both = sides.some((l) => l.direction > 0) && sides.some((l) => l.direction < 0)
  const words = [...count].sort((a, b) => b[1] - a[1]).map(([w]) => (w === 'to the side' && both ? 'to the sides' : w))
  return words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}` : words[0]
}

const listWords = (ws: string[]) => (ws.length > 1 ? `${ws.slice(0, -1).join(', ')} and ${ws[ws.length - 1]}` : ws[0] ?? '')

/**
 * The steps for hair built from locks: the base patch (when cut), making the locks by build, one step per layer in
 * sewing order (lower layers first) and styling. Each lock is drawn in the step pictures as `lock:<label>`.
 */
function lockSteps(pieces: PatternPiece[], places: LockPlace[], coatDone: string[]): GuideStep[] {
  const steps: GuideStep[] = []
  const have = new Set(pieces.map((p) => p.id))
  const base = pieces.filter((p) => p.id.startsWith('fur:hairbase-')).map((p) => p.id)
  if (base.length) {
    steps.push({
      stage: 'coat',
      title: 'Add the hair base',
      text: [
        `${base.length > 1 ? 'Sew the hair base pieces together, fur sides in. ' : ''}Pin the hair base to the coat along the base line marked on the head top pieces and sew it on by hand, fur sides together. Copy the lock marks from its pattern piece onto its backing with a pin through each end: the locks are sewn on over it along them.`,
      ],
      parts: base,
      scene: { done: [...coatDone], fresh: base, base: false, eyes: false, nose: false, fromAbove: true },
    })
    coatDone.push(...base)
  }
  if (!places.length) return steps
  const lockIds = (ls: LockPlace[]) => ls.map((l) => `lock:${l.label}`)
  const partsOf = (ls: LockPlace[]) => [...new Set(ls.flatMap((l) => l.pieces))].filter((id) => have.has(id))
  // A group's pieces are cut in proportion to its locks (one or a pair per lock, a base and a stiffener per spike), so a
  // layer that sews k of a group's n locks uses k/n of each of its pieces.
  const quantity = new Map(pieces.map((p) => [p.id, p.quantity]))
  const groupSize = new Map<string, number>()
  for (const l of places) groupSize.set(l.letter, (groupSize.get(l.letter) ?? 0) + 1)
  const countsOf = (ls: LockPlace[]) => {
    const out: Record<string, number> = {}
    for (const l of ls)
      for (const id of l.pieces)
        if (have.has(id)) out[id] = (out[id] ?? 0) + (quantity.get(id) ?? 1) / (groupSize.get(l.letter) ?? 1)
    for (const id of Object.keys(out)) out[id] = Math.round(out[id])
    return out
  }
  const letters = (b: LockPlace['build']) =>
    [...new Set(places.filter((l) => l.build === b).map((l) => l.letter))].sort((x, y) => x.length - y.length || x.localeCompare(y))
  const flat = letters('flat')
  const two = letters('double')
  const spike = letters('stuffed')
  const make: string[] = []
  if (flat.length || two.length)
    make.push(
      `The backing of a loose lock is cut shorter than the lock by about ${PILE_OVERHANG} x the pile (at least ${MIN_BACKING} mm), because the fur hangs past its end; each is cut a little long and trimmed once it is on.`,
    )
  if (flat.length)
    make.push(`Flat locks (${listWords(flat)}): each is one piece of fur, cut a little long. Shave the fur off the seam allowance along the root edge so the root seam lies flat.`)
  if (two.length)
    make.push(`Two-sided locks (${listWords(two)}): sew each mirror pair together round its edge, fur sides in, leaving the root edge open. Turn it right side out, push the tip out with a chopstick and brush the fur out of the seam.`)
  if (spike.length)
    make.push(`Stuffed spikes (${listWords(spike)}): sew the two halves of each spike together, fur sides in, leaving the root open, and turn it. Slide in its stiffener if you cut one, stuff it firmly with fiberfill, then sew the teardrop base over the root.`)
  make.push('Pin a scrap of tape with its mark (A1, A2, ...) to each lock as you finish it: the marks on the head say where each one goes.')
  // The locks are made off the head: the picture shows them alone (as they will lie), not on the head, where each one is
  // drawn new again in the step that sews it on.
  steps.push({ stage: 'coat', title: 'Make the hair locks', text: make, parts: partsOf(places), scene: { done: [], fresh: lockIds(places), base: false, eyes: false, nose: false, fromAbove: true } })

  // one step per layer, lower layers first, in the order the locks are sewn
  const layers: LockPlace[][] = []
  for (const l of places) {
    const same = layers.find((g) => g[0].layer === l.layer)
    if (same) same.push(l)
    else layers.push([l])
  }
  layers.forEach((ls, i) => {
    const which = ls.length > 1 ? `locks ${lockRanges(ls.map((l) => l.label))}` : `lock ${ls[0].label}`
    const loose = ls.filter((l) => l.build !== 'stuffed')
    const spikes = ls.filter((l) => l.build === 'stuffed')
    const text = [`Sew ${which} along ${ls.length > 1 ? 'their marks, tips' : 'its mark, its tip'} pointing ${tipWords(ls)}.`]
    if (loose.length)
      text.push(
        `Lay each lock on its mark fur side down, upside down (its tip pointing the other way), with its root edge along the mark. Sew along the root by hand through the coat, then fold the lock over so it covers its seam.`,
      )
    if (spikes.length) text.push('Stand each spike on its mark and ladder-stitch the edge of its base to the coat all the way round.')
    if (i === 0 && layers.length > 1) text.push('Each later layer is sewn in front of or over this one and hides its roots.')
    steps.push({
      stage: 'coat',
      title: `Sew layer ${i + 1}`,
      text,
      parts: partsOf(ls),
      counts: countsOf(ls),
      scene: { done: [...coatDone], fresh: lockIds(ls), base: false, eyes: false, nose: false, fromAbove: true },
    })
    coatDone.push(...lockIds(ls))
  })
  steps.push({
    stage: 'coat',
    title: 'Style the hair',
    text: [
      'Brush the fur over the roots so the seams disappear. Trim each loose lock to the length shown in the 3D view (they are cut a little long) and thin the tips with the scissors held along the fur.',
      ...(spike.length ? ['Shape the spikes with your fingers; a little fabric stiffener keeps them standing.'] : []),
    ],
    parts: [],
    scene: { done: [...coatDone], fresh: [], base: false, eyes: false, nose: false, fromAbove: true },
  })
  return steps
}
