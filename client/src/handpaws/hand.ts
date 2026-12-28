import { toeFingers, type HandpawDesign, type ToeId } from './design'
import { evalPaw, type PawShape, type V3 } from './shape'

/**
 * The wearer's hand inside the paw, for the fit check and the 3D view's look inside: the palm, four fingers and the
 * thumb as capsules, from the hand's length (wrist crease to the tip of the middle finger) and width (across the
 * knuckles) with average adult proportions. Same frame as the paw: the right hand seen from the back, x across (thumb
 * side −x), y along the hand from the wrist crease, z out of the back.
 *
 * Each finger is straight and aims from its knuckle into its toe (two fingers sharing a toe lie side by side in it),
 * turning sideways no further than a relaxed finger can. The fit is the room left around each finger inside the paw's
 * fabric shell, before batting.
 */

export type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'little'

/** A segment with a radius: a finger bone and its flesh. */
export interface Capsule {
  a: V3
  b: V3
  r: number
}

export interface HandFinger {
  name: FingerName
  toe: ToeId
  /** From the knuckle (or for the thumb, the base of the thumb at the wrist) out to the tip. */
  bones: Capsule[]
}

/** The palm: a flattened rod from the wrist to the knuckles. */
export interface HandPalm {
  a: V3
  b: V3
  /** Half its width and half its thickness. */
  halfWidth: number
  halfThick: number
}

export interface WearerHand {
  palm: HandPalm
  fingers: HandFinger[]
}

interface FingerSpec {
  /** Knuckle across and along the hand (fractions of the width and the length). */
  kx: number
  ky: number
  /** Knuckle to fingertip (fraction of the length). */
  len: number
  /** Radius (fraction of the width). */
  r: number
  /** Which way the finger points when relaxed (degrees from straight up, + toward the little finger), and how far it turns sideways from there. */
  rest: number
  spread: number
}

/** Average adult proportions: fingertips at 92.5 %, 100 %, 94 % and 79 % of the hand's length; knuckles 18-20 mm apart. */
const FINGERS: Record<Exclude<FingerName, 'thumb'>, FingerSpec> = {
  index: { kx: -0.33, ky: 0.46, len: 0.465, r: 0.105, rest: -5, spread: 22 },
  middle: { kx: -0.11, ky: 0.47, len: 0.53, r: 0.105, rest: 0, spread: 18 },
  ring: { kx: 0.11, ky: 0.455, len: 0.485, r: 0.098, rest: 5, spread: 20 },
  little: { kx: 0.32, ky: 0.415, len: 0.375, r: 0.088, rest: 12, spread: 30 },
}

/** The thumb: its base low on the thumb side of the palm, the long bone into the palm, then the free thumb. */
const THUMB = { bx: -0.3, by: 0.1, bone: 0.25, free: 0.32, rBone: 0.14, r: 0.115 }

const DEG = Math.PI / 180

/** The hand inside a paw of this design. */
export function wearerHand(design: HandpawDesign, shape: PawShape): WearerHand {
  const L = design.hand.length
  const B = design.hand.width
  const toeOf = toeFingers(design.pairing)
  const toeFor = (name: FingerName): ToeId => (Object.keys(toeOf) as ToeId[]).find((id) => toeOf[id].includes(name))!
  // the hand lies in the middle of the paw's thickness (the palm side is a little flatter)
  const z = shape.thick * 0.03
  const fingers: HandFinger[] = []

  for (const name of ['index', 'middle', 'ring', 'little'] as const) {
    const s = FINGERS[name]
    const toeId = toeFor(name)
    const toe = shape.toes.find((t) => t.id === toeId)!
    const knuckle: V3 = [s.kx * B, s.ky * L, z]
    // two fingers in one toe lie side by side across it
    const sharers = toeOf[toeId]
    const k = sharers.indexOf(name)
    const offset = sharers.length > 1 ? (k === 0 ? -1 : 1) * (s.r * B + 0.5) : 0
    const target: [number, number] = [toe.x + toe.dir[1] * offset, toe.y - toe.dir[0] * offset]
    const want = Math.atan2(target[0] - knuckle[0], target[1] - knuckle[1]) / DEG
    const turn = Math.max(s.rest - s.spread, Math.min(s.rest + s.spread, want))
    const len = s.len * L
    const tip: V3 = [knuckle[0] + Math.sin(turn * DEG) * len, knuckle[1] + Math.cos(turn * DEG) * len, z]
    fingers.push({ name, toe: toeId, bones: [{ a: knuckle, b: tip, r: s.r * B }] })
  }

  // the thumb swings freely from its base: straight at the thumb toe
  const thumbToe = shape.toes.find((t) => t.id === 'thumb')!
  const base: V3 = [THUMB.bx * B, THUMB.by * L, z]
  const dx = thumbToe.x - base[0]
  const dy = thumbToe.y - base[1]
  const dl = Math.hypot(dx, dy)
  const at = (f: number): V3 => [base[0] + (dx / dl) * f * L, base[1] + (dy / dl) * f * L, z]
  fingers.unshift({
    name: 'thumb',
    toe: 'thumb',
    bones: [
      { a: base, b: at(THUMB.bone), r: THUMB.rBone * B },
      { a: at(THUMB.bone), b: at(THUMB.bone + THUMB.free), r: THUMB.r * B },
    ],
  })

  // the palm, from the wrist to the knuckles: as wide as the hand and about a third as thick
  const palm: HandPalm = { a: [0.02 * B, 0.12 * L, z], b: [0.02 * B, 0.36 * L, z], halfWidth: 0.47 * B, halfThick: 0.16 * B }
  return { palm, fingers }
}

export interface FingerFit {
  name: FingerName
  toe: ToeId
  /** The least room between the finger and the inside of the paw (mm; below 0 it pokes out). */
  room: number
  /** Whether the fingertip reaches into its toe (past the toe's centre line across the paw). */
  inToe: boolean
}

/** Less room than this (mm) around a finger is tight once the fur's backing and a glove are in. */
export const TIGHT_ROOM = 3

/** How much room each finger has inside the paw. */
export function fingerFit(design: HandpawDesign, shape: PawShape, hand = wearerHand(design, shape)): FingerFit[] {
  return hand.fingers.map((f) => {
    let room = Infinity
    // the thumb's long bone lies inside the palm: only its outer half can meet the paw's side
    const bones = f.name === 'thumb' ? [{ ...f.bones[0], a: mid(f.bones[0].a, f.bones[0].b) }, f.bones[1]] : f.bones
    for (const c of bones) {
      const n = Math.max(2, Math.ceil(dist(c.a, c.b) / 6))
      for (let i = 0; i <= n; i++) room = Math.min(room, surfaceDistance(shape, lerp(c.a, c.b, i / n), c.r + 30) - c.r)
    }
    const tip = f.bones[f.bones.length - 1].b
    const toe = shape.toes.find((t) => t.id === f.toe)!
    const along = (tip[0] - toe.x) * toe.dir[0] + (tip[1] - toe.y) * toe.dir[1]
    return { name: f.name, toe: f.toe, room, inToe: along > -toe.len * 0.5 }
  })
}

/** Directions to look for the paw's surface in: along the axes and the diagonals. */
const RAYS: V3[] = (() => {
  const out: V3[] = []
  for (const x of [-1, 0, 1])
    for (const y of [-1, 0, 1])
      for (const z of [-1, 0, 1]) {
        const l = Math.hypot(x, y, z)
        // the six axes and the eight corners
        if (l === 1 || l > 1.7) out.push([x / l, y / l, z / l])
      }
  return out
})()

/**
 * How far it is from a point inside the paw to its surface (mm, up to `max`). The paw's field is a blend of shapes and
 * understates the distance where the toes join the body, so this finds where the surface actually is, along rays.
 */
export function surfaceDistance(shape: PawShape, q: V3, max: number): number {
  const inside = (t: number, d: V3) => evalPaw(shape, q[0] + d[0] * t, q[1] + d[1] * t, q[2] + d[2] * t, true).d < 0
  if (!inside(0, RAYS[0])) return 0
  let best = max
  for (const d of RAYS) {
    let lo = 0
    let hi = 0
    for (let t = 1.5; t <= best; t += 1.5) {
      if (!inside(t, d)) {
        hi = t
        break
      }
      lo = t
    }
    if (!hi) continue
    for (let it = 0; it < 5; it++) {
      const m = (lo + hi) / 2
      if (inside(m, d)) lo = m
      else hi = m
    }
    best = Math.min(best, (lo + hi) / 2)
  }
  return best
}

const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
const mid = (a: V3, b: V3) => lerp(a, b, 0.5)
