/**
 * A paw worn on the back of the hand: from the back it looks like a paw, but the palm side is the wearer's own hand.
 * The paw lies on a lining over the back of the hand and the tops of the fingers: the full paw's body, cut off at the
 * knuckles and the sides of the hand, and a toe over each finger (two fingers share one), apart from each other past
 * the knuckles so each follows its own finger(s) when they bend. It is held on by little elastic loops round the
 * fingers and straps across the palm and round the wrist (`loops`), or sewn to a fingerless glove with a cap over each
 * fingertip (`glove`).
 *
 * Same frame as the full paw: the right hand seen from the back, x across (thumb side −x), y along the hand from the
 * wrist crease, z out of the back.
 */
import { isBackPaw, toeFingers, type HandpawDesign, type ToeId } from './design'
import { clawPlacements, ellipsoid, evalPaw, pawShape, type PawShape, type V2, type V3 } from './shape'
import { wearerHand, type FingerName } from './hand'
import { meshField, mergeMeshes, REGION, type PawMesh } from './mesh'

export type BackStyle = 'loops' | 'glove'

// ------------------------------------------------------------------------------------------------ small maths

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a: V3): V3 => mul(a, 1 / (Math.hypot(...a) || 1))
const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
function smin(a: number, b: number, k: number) {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}
const smax = (a: number, b: number, k: number) => -smin(-a, -b, k)
/** Catmull-Rom between b and c (t from 0 to 1), with their neighbours a and d. */
const catmull = (a: number, b: number, c: number, d: number, t: number) =>
  b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
/** p turned about the line through c along the unit axis by angle (Rodrigues). */
function rotate(p: V3, c: V3, axis: V3, angle: number): V3 {
  if (angle === 0) return p
  const v = sub(p, c)
  const cs = Math.cos(angle)
  const sn = Math.sin(angle)
  return add(c, add(add(mul(v, cs), mul(cross(axis, v), sn)), mul(axis, dot(axis, v) * (1 - cs))))
}
/** Distance to a capsule whose radius goes from ra at a to rb at b. */
function capsule(p: V3, a: V3, b: V3, ra: number, rb: number): number {
  const ab = sub(b, a)
  const t = Math.max(0, Math.min(1, dot(sub(p, a), ab) / dot(ab, ab)))
  return Math.hypot(...sub(p, add(a, mul(ab, t)))) - (ra + (rb - ra) * t)
}
/** Signed distance to a polygon in the plane (negative inside). */
function polyDist(poly: V2[], x: number, y: number): number {
  let d = Infinity
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j]
    const [bx, by] = poly[i]
    const ex = bx - ax
    const ey = by - ay
    const t = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / (ex * ex + ey * ey)))
    d = Math.min(d, Math.hypot(x - ax - ex * t, y - ay - ey * t))
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
  }
  return inside ? -d : d
}

// ------------------------------------------------------------------------------------------------ the hand

/** A finger (or the thumb) as a chain of bones bending at three joints about one axis. */
export interface Chain {
  name: FingerName
  toe: ToeId
  base: V3
  dir: V3
  /** What it bends about (toward the palm for a positive angle). */
  axis: V3
  len: number
  /** Along the finger from the base: the three joints, and how widely each bend is spread (mm). */
  joints: number[]
  blend: number[]
  /** Radius at the base, at each joint and at the tip. */
  radii: number[]
}

/** Along a chain from its base, and how far off its axis (across, in the plane of the hand). */
function onChain(c: Chain, p: V3) {
  const v = sub(p, c.base)
  const u = dot(v, c.dir)
  return { u, lat: Math.hypot(v[0] - c.dir[0] * u, v[1] - c.dir[1] * u) }
}
/** The point u along a chain's axis. */
export const chainAt = (c: Chain, u: number): V3 => add(c.base, mul(c.dir, u))
/** The finger's radius u along it. */
export function radiusAt(c: Chain, u: number): number {
  const s = [c.name === 'thumb' ? 0 : -1, ...c.joints, c.len]
  for (let i = 0; i < s.length - 1; i++) if (u <= s[i + 1]) return c.radii[i] + ((c.radii[i + 1] - c.radii[i]) * (u - s[i])) / (s[i + 1] - s[i] || 1)
  return c.radii[c.radii.length - 1]
}
/** Its bones as capsules from the base (knuckle) through the joints to the tip, up to `upTo` along it. */
function chainSdf(c: Chain, p: V3, upTo = Infinity): number {
  const s = [0, c.joints[1], c.joints[2], c.len]
  const rs = [c.radii[0], c.radii[2], c.radii[3], c.radii[4]]
  let d = Infinity
  for (let i = 0; i < 3; i++) {
    if (s[i] >= upTo) break
    const end = Math.min(s[i + 1], upTo)
    const re = rs[i] + ((rs[i + 1] - rs[i]) * (end - s[i])) / (s[i + 1] - s[i])
    d = Math.min(d, capsule(p, chainAt(c, s[i]), chainAt(c, end), rs[i], re))
  }
  return d
}

const DEG = Math.PI / 180
/** A relaxed grip: the knuckle, middle and last joints of each finger (degrees). */
const GRIP: Record<FingerName, number[]> = { thumb: [18, 18, 25], index: [36, 50, 30], middle: [36, 50, 30], ring: [36, 50, 30], little: [42, 55, 32] }

// ------------------------------------------------------------------------------------------------ the paw on the back

export interface BackPaw {
  style: BackStyle
  shape: PawShape
  /** The middle of the hand's thickness. */
  z0: number
  chains: Chain[]
  /** The height (z) of the paw's underside at (x, y), where it lies on the hand. With `caps` it comes down over the fingertips. */
  underside: (x: number, y: number, caps?: boolean) => number
  /** The paw's distance field. */
  shell: (p: V3) => number
  /** The paw's shape before it is cut off at the lining: the body and the toes. */
  paw: (p: V3) => number
  /** The paw with no slits between the toes (the lining's flattening spans them). */
  joined: (p: V3) => number
  /** The two toes nearest a point of the hand's plane, and how much nearer the first is (mm): the slit between them is where that is 0. */
  toePair: (x: number, y: number) => [number, number, number]
  /** The toes: which toe of the full paw each is, and the fingers (chains) under it. */
  toes: { id: ToeId; chains: number[] }[]
  /** Which toe a point of the hand's plane belongs to (the one over the nearest finger). */
  toeAt: (x: number, y: number) => number
  /** The toe fur's line on toe `k` (negative toward its tip); with no `k`, on the toe the point belongs to. */
  toeLine: (x: number, y: number, k?: number) => number
  /** How much each finger moves a point of the paw (`paw`) or of the hand, the straps, the glove and the caps. */
  weights: (p: V3, paw: boolean) => Weights
  /** The fingers under a toe, each moving it equally. */
  toeWeights: (toe: ToeId) => Weights
  /** What covers a point of the paw's surface (with its normal): fur, toe fur or the lining. */
  region: (p: V3, n: V3) => number
  hand: (p: V3) => number
  /** The palm and wrist straps (the loops paw). */
  straps: (p: V3) => number
  /** The fingerless glove (the glove paw). */
  glove: (p: V3) => number
  /** The pocket over each fingertip that holds the toe on (the glove paw). */
  caps: (p: V3) => number
  /** The elastic loops round the fingers: which chain, and how far along it. */
  loops: { chain: number; u: number }[]
  claws: { toe: ToeId; base: V3; dir: V3 }[]
  /** Where the paw ends toward the wrist, and the arm drawn below it. */
  wristEnd: number
  armEnd: number
  /** Where the straps cross the palm and the wrist (y), and how wide they are. */
  strapAt: { y: number; width: number }[]
  /** Where each finger leaves the glove (along its chain). */
  gloveEnd: (c: Chain) => number
  /** Box round everything drawn. */
  lo: V3
  hi: V3
}

/** Which fingers (indices into the chains) move a point, and by how much (the weights add up to 1). */
export type Weights = { chain: number; w: number }[]

/** How far a fingertip cap reaches back from the end of the finger (mm). */
export const CAP_DEPTH = 16
/** The caps' fabric, drawn as a layer round the fingertip (mm). */
const CAP_LAYER = 1.8
/** The slit between two toes (mm). */
const TOE_GAP = 2.5
/** How much the slit between two toes widens for each mm it rises from the lining. */
const SLIT_BEVEL = 0.6
/** The body's least thickness over the hand (mm). */
const MIN_COVER = 7
/** How far the paw's body runs past the back of the hand's outline at its sides and knuckles (mm). */
const BODY_MARGIN = 12

/** The underside never comes below the paw's widest line (its middle), so the paw's top is one height over each point. */
const FLOOR = 0.4

const cache = new Map<string, BackPaw>()

/** The parts of the design that shape a back-of-hand paw. */
function backKey(d: HandpawDesign): string {
  const { style, hand, pairing, plump, cuffLength, toeSize, toeLength, sideToes } = d
  return JSON.stringify({ style, hand, pairing, plump, cuffLength, toeSize, toeLength, sideToes })
}

/** The back-of-hand paw for a design (its style must be loops or glove). */
export function backPaw(design: HandpawDesign): BackPaw {
  const key = backKey(design)
  const hit = cache.get(key)
  if (hit) return hit
  const bp = makeBackPaw(design)
  if (cache.size > 8) cache.clear()
  cache.set(key, bp)
  return bp
}

function makeBackPaw(design: HandpawDesign): BackPaw {
  if (!isBackPaw(design)) throw new Error('not a back-of-hand paw')
  const style = design.style as BackStyle
  const shape = pawShape(design)
  const hand = wearerHand(design, shape)
  const L = design.hand.length
  const B = design.hand.width
  const Z0 = hand.fingers[1].bones[0].a[2]
  const HALF_T = 0.15 * B
  const WRIST_HALF = 0.21 * B
  const Z: V3 = [0, 0, 1]

  const chains: Chain[] = hand.fingers.map((f) => {
    if (f.name === 'thumb') {
      const [m, free] = f.bones
      const dir = norm(sub(free.b, m.a))
      const lm = Math.hypot(...sub(m.b, m.a))
      const lf = Math.hypot(...sub(free.b, free.a))
      const flex = norm(cross(Z, dir))
      return {
        name: f.name,
        toe: f.toe,
        base: m.a,
        dir,
        axis: norm(add(mul(flex, 0.55), [0, -0.85, 0])),
        len: lm + lf,
        joints: [lm * 0.45, lm, lm + lf * 0.55],
        blend: [16, 6, 5],
        radii: [m.r, m.r * 0.92, free.r, free.r * 0.92, free.r * 0.82],
      }
    }
    const bone = f.bones[0]
    const dir = norm(sub(bone.b, bone.a))
    const len = Math.hypot(...sub(bone.b, bone.a))
    const r = bone.r
    return { name: f.name, toe: f.toe, base: bone.a, dir, axis: norm(cross(Z, dir)), len, joints: [0, len * 0.48, len * 0.78], blend: [7, 5, 4], radii: [r, r, r * 0.92, r * 0.85, r * 0.8] }
  })
  const thumb = chains.find((c) => c.name === 'thumb')!

  /** The palm's outline in the plane of the hand, wrist first, anticlockwise. */
  const PALM: V2[] = [
    [-0.3 * B, 0.03 * L],
    [0.32 * B, 0.03 * L],
    [0.4 * B, 0.3 * L],
    [0.36 * B, 0.4 * L],
    [0.12 * B, 0.455 * L],
    [-0.12 * B, 0.47 * L],
    [-0.36 * B, 0.455 * L],
    [-0.42 * B, 0.3 * L],
    [-0.43 * B, 0.15 * L],
  ]
  const armEnd = shape.lo[1] + 2
  /** The palm with the wrist below it, for the underside. */
  const CUT_OUTLINE: V2[] = [[-0.34 * B, armEnd - 20], [0.34 * B, armEnd - 20], [0.34 * B, 0.03 * L], ...PALM.slice(2), [-0.34 * B, 0.03 * L]]

  const palmSdf = (p: V3): number => {
    // a pillow: the outline, rounded all round the edge, the back a little flatter than the palm
    const d2 = polyDist(PALM, p[0], p[1])
    const dz = p[2] - Z0
    const q0 = d2 + HALF_T
    const q1 = Math.abs(dz) * (dz > 0 ? 1.05 : 0.95)
    return Math.hypot(Math.max(q0, 0), Math.max(q1, 0)) + Math.min(Math.max(q0, q1), 0) - HALF_T
  }
  const wristSdf = (p: V3): number => {
    const aw = 0.34 * B
    const az = WRIST_HALF
    const d = (Math.hypot(p[0] / aw, (p[2] - Z0) / az) - 1) * Math.min(aw, az)
    return Math.max(d, p[1] - 0.12 * L, armEnd - p[1])
  }
  const handSdf = (p: V3): number => {
    let d = smin(palmSdf(p), wristSdf(p), 14)
    for (const c of chains) d = smin(d, chainSdf(c, p), c.name === 'thumb' ? 9 : 5)
    return d
  }
  const fingersSdf = (p: V3): number => {
    let d = Infinity
    for (const c of chains) d = Math.min(d, chainSdf(c, p))
    return d
  }

  /** The line along the knuckles, across the hand. */
  const index = chains.find((c) => c.name === 'index')!.base
  const little = chains.find((c) => c.name === 'little')!.base
  const knuckleY = (x: number) => {
    const t = Math.max(-0.3, Math.min(1.3, (x - index[0]) / (little[0] - index[0])))
    return index[1] + (little[1] - index[1]) * t
  }
  /** The underside over one finger: on its rounded top, then a little way down its sides. */
  const overFinger = (c: Chain, x: number, y: number): number => {
    const o = onChain(c, [x, y, Z0])
    const r = radiusAt(c, Math.max(0, Math.min(c.len, o.u)))
    if (o.u < -10) return -0.55 * r
    const k = o.lat < r ? Math.sqrt(r * r - o.lat * o.lat) * 0.97 : -(o.lat - r) * 0.8
    return Math.max(k, -0.55 * r)
  }
  // the hand's top on a grid: the underside never comes below it (where the fingers and the thumb join the palm,
  // the model below runs under the hand's real top)
  const G = 1.5
  const gx0 = shape.lo[0] - 4
  const gy0 = armEnd - 20
  const gw = Math.ceil((shape.hi[0] + 4 - gx0) / G) + 1
  const gh = Math.ceil((shape.hi[1] + 4 - gy0) / G) + 1
  const handTop = new Float32Array(gw * gh).fill(-Infinity)
  for (let j = 0; j < gh; j++)
    for (let i = 0; i < gw; i++) {
      const x = gx0 + i * G
      const y = gy0 + j * G
      // nothing of the hand in this column: it is never thicker than the wrist
      if (handSdf([x, y, Z0]) > WRIST_HALF + 6) continue
      // trace down from above the hand to its surface
      let z = Z0 + WRIST_HALF + 10
      while (z > Z0 - 30) {
        const d = handSdf([x, y, z])
        if (d < 0.05) {
          handTop[j * gw + i] = z
          break
        }
        z -= Math.max(d, 0.3)
      }
    }
  const handTopAt = (x: number, y: number): number => {
    const fx = (x - gx0) / G
    const fy = (y - gy0) / G
    const i = Math.max(0, Math.min(gw - 2, Math.floor(fx)))
    const j = Math.max(0, Math.min(gh - 2, Math.floor(fy)))
    const u = Math.max(0, Math.min(1, fx - i))
    const v = Math.max(0, Math.min(1, fy - j))
    // the corners over the hand, weighted (a column off the hand has no top)
    let sum = 0
    let wsum = 0
    const corner = (k: number, w: number) => {
      const t = handTop[k]
      if (t > -Infinity && w > 0) {
        sum += t * w
        wsum += w
      }
    }
    // smooth (Catmull-Rom) where the 4 × 4 columns round the point are all over the hand, so its top shows no facets
    if (i > 0 && j > 0 && i < gw - 2 && j < gh - 2) {
      let ok = true
      const row = (jj: number): number => {
        const a = handTop[jj * gw + i - 1]
        const b = handTop[jj * gw + i]
        const c = handTop[jj * gw + i + 1]
        const d = handTop[jj * gw + i + 2]
        if (a === -Infinity || b === -Infinity || c === -Infinity || d === -Infinity) ok = false
        return catmull(a, b, c, d, u)
      }
      const r0 = row(j - 1)
      const r1 = row(j)
      const r2 = row(j + 1)
      const r3 = row(j + 2)
      if (ok) return catmull(r0, r1, r2, r3, v)
    }
    corner(j * gw + i, (1 - u) * (1 - v))
    corner(j * gw + i + 1, u * (1 - v))
    corner((j + 1) * gw + i, (1 - u) * v)
    corner((j + 1) * gw + i + 1, u * v)
    return wsum > 0.25 ? sum / wsum : -Infinity
  }
  const underside = (x: number, y: number, caps = false): number => {
    // the back of the palm and the wrist: a pillow, thicker at the wrist
    const d2 = polyDist(CUT_OUTLINE, x, y)
    const ht = HALF_T + (WRIST_HALF - HALF_T) * (1 - smoothstep(-12, 22, y))
    const palm = d2 < -ht ? ht : d2 < 0 ? Math.sqrt(ht ** 2 - (d2 + ht) ** 2) : Math.max(-0.8 * d2, -0.5 * ht)
    let fingers = -0.5 * HALF_T
    for (const c of chains) if (c !== thumb) fingers = smax(fingers, overFinger(c, x, y), 3)
    const ky = knuckleY(x)
    const s = smoothstep(ky - 0.05 * L, ky + 0.035 * L, y)
    let h = palm * (1 - s) + fingers * s
    const t = onChain(thumb, [x, y, Z0])
    const tw = Math.exp(-((t.lat / 24) ** 2)) * smoothstep(thumb.joints[0], thumb.joints[1], t.u) * (1 - smoothstep(thumb.len, thumb.len + 12, t.u))
    h = Z0 + h * (1 - tw) + overFinger(thumb, x, y) * tw
    const top = handTopAt(x, y)
    if (top > -Infinity) h = smax(h, top, 2)
    h = Math.max(h, FLOOR)
    if (caps)
      for (const c of chains) {
        // a cap over the fingertip: the underside comes down over the end of the finger
        const o = onChain(c, [x, y, Z0])
        const rt = radiusAt(c, c.len)
        const cw = smoothstep(c.len - 17, c.len - 7, o.u) * Math.exp(-((o.lat / (rt + 7)) ** 2))
        h = h * (1 - cw) + (Z0 - 0.45 * rt) * cw
      }
    return h
  }
  const caps = style === 'glove'
  const wristEnd = -0.115 * L

  // ---- the lining's surface smoothed (a blur of it on a grid), for the slits' sides to rise from without its creases
  const SG = 2
  const sx0 = shape.lo[0] - 10
  const sy0 = wristEnd - 10
  const sw = Math.ceil((shape.hi[0] + 10 - sx0) / SG) + 1
  const sh = Math.ceil((shape.hi[1] + 10 - sy0) / SG) + 1
  let lin = new Float32Array(sw * sh)
  for (let j = 0; j < sh; j++) for (let i = 0; i < sw; i++) lin[j * sw + i] = underside(sx0 + i * SG, sy0 + j * SG, caps)
  for (let pass = 0; pass < 2; pass++)
    for (const [di, dj] of [
      [1, 0],
      [0, 1],
    ]) {
      const out = new Float32Array(sw * sh)
      for (let j = 0; j < sh; j++)
        for (let i = 0; i < sw; i++) {
          const at = (a: number, b: number) => lin[Math.max(0, Math.min(sh - 1, b)) * sw + Math.max(0, Math.min(sw - 1, a))]
          out[j * sw + i] = 0.25 * at(i - di, j - dj) + 0.5 * at(i, j) + 0.25 * at(i + di, j + dj)
        }
      lin = out
    }
  const smoothUnder = (x: number, y: number): number => {
    const fx = Math.max(1, Math.min(sw - 3, (x - sx0) / SG))
    const fy = Math.max(1, Math.min(sh - 3, (y - sy0) / SG))
    const i = Math.floor(fx)
    const j = Math.floor(fy)
    const row = (jj: number) => catmull(lin[jj * sw + i - 1], lin[jj * sw + i], lin[jj * sw + i + 1], lin[jj * sw + i + 2], fx - i)
    return catmull(row(j - 1), row(j), row(j + 1), row(j + 2), fy - j)
  }

  // ---- the paw: the full paw's body, cut off past the back of the hand's outline, and a toe over each finger (pair)
  const bodyShape: PawShape = { ...shape, toes: [] }
  // its sides lean in as they rise from the lining (about the middle of the hand), like a pillow's, rather than standing straight up
  const BEVEL = 0.85
  const body = (p: V3): number =>
    smax(evalPaw(bodyShape, p[0], p[1], p[2], true).d, (polyDist(CUT_OUTLINE, p[0], p[1]) - BODY_MARGIN + (p[2] - Z0 - 4) * BEVEL) / Math.hypot(1, BEVEL), 8)
  const fingersOf = toeFingers(design.pairing)
  const toes = shape.toes.map((t) => {
    const cs = fingersOf[t.id].map((name) => chains.findIndex((c) => c.name === name))
    // the toe runs down its finger(s) to the knuckles (the thumb's to the end of its first bone) as a stem
    const bases = cs.map((i) => chainAt(chains[i], chains[i] === thumb ? thumb.joints[0] : 0))
    const base: V2 = [bases.reduce((a, b) => a + b[0], 0) / bases.length, bases.reduce((a, b) => a + b[1], 0) / bases.length]
    const spread = Math.max(...bases.map((b) => Math.hypot(b[0] - base[0], b[1] - base[1])))
    const rf = Math.max(...cs.map((i) => chains[i].radii[0]))
    return { id: t.id, toe: t, chains: cs, base, rb: spread + rf + 4, rt: t.r * 0.8, hb: rf + 6, ht: t.thick * 0.42 }
  })
  /** One toe: its tip (the full paw's toe) and the stem down its finger(s), rounder at the knuckle. */
  const toeSdf = (k: number, p: V3): number => {
    const T = toes[k]
    const t = T.toe
    const zs = p[2] < 0 ? p[2] * 1.1 : p[2]
    const u = (p[0] - t.x) * t.dir[0] + (p[1] - t.y) * t.dir[1]
    const v = -(p[0] - t.x) * t.dir[1] + (p[1] - t.y) * t.dir[0]
    const tip = ellipsoid(v, u, zs, t.r, t.len, t.thick / 2)
    // the stem: a cone from the knuckle to the toe's middle, its cross-section an ellipse that thins toward the toe
    const ax = t.x - T.base[0]
    const ay = t.y - T.base[1]
    const l2 = ax * ax + ay * ay
    const f = Math.max(0, Math.min(1, ((p[0] - T.base[0]) * ax + (p[1] - T.base[1]) * ay) / l2))
    const cx = T.base[0] + ax * f
    const cy = T.base[1] + ay * f
    const r = T.rb + (T.rt - T.rb) * f
    const h = T.hb + (T.ht - T.hb) * f
    const zc = Z0 * (1 - f)
    const stem = (Math.hypot(Math.hypot(p[0] - cx, p[1] - cy) / r, (p[2] - zc) / h) - 1) * Math.min(r, h)
    return smin(tip, stem, 10)
  }
  /** Each toe's nearest finger distance in the hand's plane, and the two nearest toes. */
  const segDist = (c: Chain, x: number, y: number): number => {
    const vx = x - c.base[0]
    const vy = y - c.base[1]
    const u = Math.max(0, Math.min(c.len, vx * c.dir[0] + vy * c.dir[1]))
    return Math.hypot(vx - c.dir[0] * u, vy - c.dir[1] * u)
  }
  const nearestToes = (x: number, y: number): [number, number, number, number] => {
    let k1 = 0
    let k2 = 0
    let d1 = Infinity
    let d2 = Infinity
    for (let k = 0; k < toes.length; k++) {
      let d = Infinity
      for (const i of toes[k].chains) d = Math.min(d, segDist(chains[i], x, y))
      if (d < d1) {
        k2 = k1
        d2 = d1
        k1 = k
        d1 = d
      } else if (d < d2) {
        k2 = k
        d2 = d
      }
    }
    return [k1, d1, k2, d2]
  }
  const toeAt = (x: number, y: number) => nearestToes(x, y)[0]
  /** The toes, each its own shape, with a slit halfway between neighbouring fingers. */
  const toesSdf = (p: V3): number => {
    const [k1, d1, , d2] = nearestToes(p[0], p[1])
    // the slit widens as it rises from the lining (smoothed), so each toe's side slopes all the way, not a cliff
    const rise = Math.max(0, p[2] - smoothUnder(p[0], p[1]))
    return smax(toeSdf(k1, p), (TOE_GAP / 2 + rise * SLIT_BEVEL - (d2 - d1) / 2) / Math.hypot(1, SLIT_BEVEL), 4)
  }
  /** The body and the toes; the body at least a little thick over the hand everywhere (the full paw's is thin at the wrist). */
  const slab = (p: V3): number => Math.max(p[2] - underside(p[0], p[1], caps) - MIN_COVER, body([p[0], p[1], Z0]))
  const paw = (p: V3): number => smin(smin(body(p), toesSdf(p), 8), slab(p), 3)
  /** The same with no slits between the toes. */
  const joined = (p: V3): number => smin(smin(body(p), toeSdf(toeAt(p[0], p[1]), p), 8), slab(p), 3)
  /** Toe fur covers each toe from a little below its middle to the tip. */
  const toeLine = (x: number, y: number, k?: number): number => {
    const t = toes[k ?? toeAt(x, y)].toe
    return -0.35 * t.len - ((x - t.x) * t.dir[0] + (y - t.y) * t.dir[1])
  }

  const shell = (p: V3): number => {
    let d = paw(p)
    d = smax(d, underside(p[0], p[1], caps) - p[2], 1.5)
    d = smax(d, wristEnd - p[1], 3)
    if (caps) d = smax(d, -(fingersSdf(p) - 1.2), 1)
    return d
  }
  const region = (p: V3, n: V3): number => {
    const under = p[2] - underside(p[0], p[1], caps)
    if ((under < 1.4 && n[2] < 0.2) || (caps && fingersSdf(p) < 2.2)) return REGION.lining
    return toeLine(p[0], p[1]) < 0 ? REGION.toes : REGION.fur
  }

  // ---- how the fingers move each point when they bend
  /** The hand's own: each finger by how close the point is to its axis, the nearest most (however far it is). */
  const handWeights = (p: V3): Weights => {
    const near = chains.map((c) => {
      const { u, lat } = onChain(c, p)
      return c === thumb && u < -6 ? Infinity : (lat / 11) ** 2
    })
    const best = Math.min(...near)
    const out: Weights = []
    let sum = 0
    near.forEach((q, i) => {
      const w = Math.exp(best - q)
      if (w > 1e-6) {
        out.push({ chain: i, w })
        sum += w
      }
    })
    for (const o of out) o.w /= sum
    return out
  }
  const toeWeights = (id: ToeId): Weights => {
    const cs = toes.find((t) => t.id === id)!.chains
    return cs.map((chain) => ({ chain, w: 1 / cs.length }))
  }
  /** The paw's: a toe moves wholly with its finger(s); the body with the hand, blending into the toes at the knuckles. */
  const pawWeights = (p: V3): Weights => {
    const k = toeAt(p[0], p[1])
    const s = smoothstep(-6, 6, body(p) - toeSdf(k, p))
    const toe = toeWeights(toes[k].id)
    if (s >= 1) return toe
    const out = handWeights(p).map((o) => ({ chain: o.chain, w: o.w * (1 - s) }))
    for (const t of toe) {
      const o = out.find((q) => q.chain === t.chain)
      if (o) o.w += t.w * s
      else out.push({ chain: t.chain, w: t.w * s })
    }
    return out
  }
  const weights = (p: V3, onPaw: boolean): Weights => (onPaw ? pawWeights(p) : handWeights(p))
  const strapAt = style === 'loops' ? [{ y: 0.3 * L, width: 19 }, { y: wristEnd + 12, width: 25 }] : []
  const straps = (p: V3): number => {
    if (!strapAt.length) return Infinity
    // a layer over the hand (solid: the hand under it is hidden anyway)
    const band = handSdf(p) - 2.6
    let across = Infinity
    for (const s of strapAt) across = Math.min(across, Math.abs(p[1] - s.y) - s.width / 2)
    return Math.max(band, across, p[2] - (underside(p[0], p[1]) + 1.5))
  }
  const gloveEnd = (c: Chain) => (c === thumb ? c.joints[1] + 0.4 * (c.len - c.joints[1]) : c.joints[1] * 0.62)
  const glove = (p: V3): number => {
    if (style !== 'glove') return Infinity
    let h = smin(palmSdf(p), wristSdf(p), 14)
    for (const c of chains) h = smin(h, chainSdf(c, p, gloveEnd(c) + 8), c === thumb ? 9 : 5)
    // a layer over the hand, solid as the straps; the fingers come out at the ends
    let d = h - 1.6
    d = Math.max(d, wristEnd - 40 - p[1])
    for (const c of chains) {
      const o = onChain(c, p)
      d = Math.max(d, Math.min(o.u - gloveEnd(c), radiusAt(c, o.u) + 5 - o.lat))
    }
    return d
  }
  const capsSdf = (p: V3): number => {
    if (style !== 'glove') return Infinity
    let d = Infinity
    for (const t of toes) {
      // a layer round the end of the toe's finger(s), over the tips: one pocket for two fingers that share a toe
      let f = Infinity
      let cut = Infinity
      for (const i of t.chains) {
        const c = chains[i]
        f = smin(f, chainSdf(c, p), 8)
        cut = Math.min(cut, c.len - CAP_DEPTH - onChain(c, p).u)
      }
      d = Math.min(d, Math.max(f - CAP_LAYER, cut))
    }
    return d
  }
  const loops: BackPaw['loops'] = []
  if (style === 'loops')
    chains.forEach((c, i) => {
      // one round the first bone of each finger, one round the middle bone; one round the thumb
      loops.push({ chain: i, u: c === thumb ? c.joints[1] + 0.27 * (c.len - c.joints[1]) : c.joints[1] * 0.5 })
      if (c !== thumb) loops.push({ chain: i, u: (c.joints[1] + c.joints[2]) / 2 })
    })
  const claws = clawPlacements(shape).map((c) => ({ toe: c.toe, base: [c.base[0], c.base[1], Math.max(c.base[2], underside(c.base[0], c.base[1], caps) + 4)] as V3, dir: c.dir }))
  const tipY = Math.max(...chains.map((c) => chainAt(c, c.len)[1] + radiusAt(c, c.len)))
  const tipX = Math.max(...chains.map((c) => Math.abs(chainAt(c, c.len)[0]) + radiusAt(c, c.len)))
  return {
    style,
    shape,
    z0: Z0,
    chains,
    underside,
    shell,
    paw,
    joined,
    toes: toes.map((t) => ({ id: t.id, chains: t.chains })),
    toeAt,
    toePair: (x: number, y: number): [number, number, number] => {
      const [k1, d1, k2, d2] = nearestToes(x, y)
      return [k1, k2, d2 - d1]
    },
    toeLine,
    weights,
    toeWeights,
    region,
    hand: handSdf,
    straps,
    glove,
    caps: capsSdf,
    loops,
    claws,
    wristEnd,
    armEnd,
    strapAt,
    gloveEnd,
    lo: [Math.min(shape.lo[0], -tipX) - 4, armEnd - 1, Z0 - 0.3 * B],
    hi: [Math.max(shape.hi[0], tipX) + 4, Math.max(shape.hi[1], tipY) + 4, shape.hi[2] + 3],
  }
}

// ------------------------------------------------------------------------------------------------ bending

/** How far along each joint's bend a point is, on one finger (0 before the joint, 1 past it, blended over a few mm). */
function jointShares(c: Chain, p: V3): [number, number, number] {
  const { u } = onChain(c, p)
  return [0, 1, 2].map((k) => smoothstep(c.joints[k] - c.blend[k], c.joints[k] + c.blend[k], u)) as [number, number, number]
}

/** A point (and, turned the same way, direction vectors) carried by one finger bending `amount` of the grip. */
function turnBy(c: Chain, p: V3, shares: number[], amount: number, stiffTip: boolean, vecs: V3[] = []): { p: V3; vecs: V3[] } {
  const angles = GRIP[c.name]
  let q = p
  let vs = vecs
  for (let k = 2; k >= 0; k--) {
    if (k === 2 && stiffTip) continue
    const a = angles[k] * DEG * amount * shares[k]
    if (a === 0) continue
    q = rotate(q, chainAt(c, c.joints[k]), c.axis, a)
    vs = vs.map((v) => rotate(v, [0, 0, 0], c.axis, a))
  }
  return { p: q, vecs: vs }
}

/** Where a point goes when the fingers move it with these weights, bending `amount` (0 to 1) of a relaxed grip. */
export function bendBy(bp: BackPaw, p: V3, amount: number, weights: Weights, stiffTip = false): V3 {
  if (amount === 0) return p
  let out: V3 = [0, 0, 0]
  for (const { chain, w } of weights) out = add(out, mul(turnBy(bp.chains[chain], p, jointShares(bp.chains[chain], p), amount, stiffTip).p, w))
  return out
}

/**
 * Where a point of the straight hand goes when the fingers bend into a relaxed grip (`amount` 0 to 1): each finger
 * it belongs to (by how close it is to the finger's axis) turns it about its joints, the outermost first, each bend
 * spread over a few millimetres. `stiffTip` leaves out the last joint (a toe that rides on the first two bones);
 * `only` follows one finger alone (an elastic loop round it).
 */
export function bend(bp: BackPaw, p: V3, amount: number, stiffTip = false, only?: Chain): V3 {
  if (amount === 0) return p
  const weights = only ? [{ chain: bp.chains.indexOf(only), w: 1 }] : bp.weights(p, false)
  return bendBy(bp, p, amount, weights, stiffTip)
}

/** Does a vertex of this region belong to the paw itself (the body and the toes, which bend with their fingers)? */
const onPaw = (r: number) => r === REGION.fur || r === REGION.toes || r === REGION.lining

/** Each vertex's two strongest fingers, their weights and how far along each joint it is: worked out once per mesh. */
interface Skin {
  bp: BackPaw
  chain: Int8Array
  w: Float32Array
  share: Float32Array
  stiff: Uint8Array
}
const skins = new WeakMap<PawMesh, Skin>()

function skinOf(mesh: PawMesh, bp: BackPaw): Skin {
  const hit = skins.get(mesh)
  if (hit && hit.bp === bp) return hit
  const n = mesh.region.length
  const skin: Skin = { bp, chain: new Int8Array(n * 2).fill(-1), w: new Float32Array(n * 2), share: new Float32Array(n * 6), stiff: new Uint8Array(n) }
  for (let v = 0; v < n; v++) {
    const p: V3 = [mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]]
    const paw = onPaw(mesh.region[v])
    skin.stiff[v] = bp.style === 'loops' && paw ? 1 : 0
    const ws = bp.weights(p, paw).sort((a, b) => b.w - a.w).slice(0, 2)
    const sum = ws.reduce((a, b) => a + b.w, 0)
    ws.forEach((o, i) => {
      skin.chain[v * 2 + i] = o.chain
      skin.w[v * 2 + i] = o.w / sum
      skin.share.set(jointShares(bp.chains[o.chain], p), v * 6 + i * 3)
    })
  }
  skins.set(mesh, skin)
  return skin
}

/** The mesh with the fingers bent (`amount` 0 to 1): positions, normals and which way the fur lies. */
export function bendMesh(mesh: PawMesh, bp: BackPaw, amount: number): PawMesh {
  if (amount === 0) return mesh
  const skin = skinOf(mesh, bp)
  const n = mesh.region.length
  const positions = new Float32Array(n * 3)
  const normals = new Float32Array(n * 3)
  const flow = new Float32Array(n * 3)
  for (let v = 0; v < n; v++) {
    const p: V3 = [mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]]
    const nn: V3 = [mesh.normals[v * 3], mesh.normals[v * 3 + 1], mesh.normals[v * 3 + 2]]
    let q: V3 = [0, 0, 0]
    let qn: V3 = [0, 0, 0]
    let qf: V3 = [0, 0, 0]
    for (let i = 0; i < 2; i++) {
      const ci = skin.chain[v * 2 + i]
      if (ci < 0) continue
      const w = skin.w[v * 2 + i]
      const sh = skin.share.subarray(v * 6 + i * 3, v * 6 + i * 3 + 3)
      const t = turnBy(bp.chains[ci], p, sh as unknown as number[], amount, skin.stiff[v] === 1, [nn, [0, 1, 0]])
      q = add(q, mul(t.p, w))
      qn = add(qn, mul(t.vecs[0], w))
      qf = add(qf, mul(t.vecs[1], w))
    }
    positions.set(q, v * 3)
    normals.set(norm(qn), v * 3)
    flow.set(norm(qf), v * 3)
  }
  return { positions, normals, indices: mesh.indices, region: mesh.region, flow }
}

/** Where a claw goes when the fingers bend: its base, and which way it points. It rides on its toe. */
export function bentClaw(bp: BackPaw, c: { toe: ToeId; base: V3; dir: V3 }, amount: number): { base: V3; dir: V3 } {
  const stiff = bp.style === 'loops'
  const ws = bp.toeWeights(c.toe)
  const base = bendBy(bp, c.base, amount, ws, stiff)
  const tip = bendBy(bp, add(c.base, mul(c.dir, 8)), amount, ws, stiff)
  return { base, dir: norm(sub(tip, base)) }
}

/** An elastic loop's frame when the fingers bend: its centre, the finger's direction and its bending axis there. */
export function bentLoop(bp: BackPaw, l: { chain: number; u: number }, amount: number): { centre: V3; along: V3; axis: V3 } {
  const c = bp.chains[l.chain]
  const p = chainAt(c, l.u)
  const centre = bend(bp, p, amount, false, c)
  const along = norm(sub(bend(bp, add(p, c.dir), amount, false, c), centre))
  const a = sub(bend(bp, add(p, c.axis), amount, false, c), centre)
  // square to the finger (the thumb bends about a slanted axis), so the ring is round
  const axis = norm(sub(a, mul(along, a[0] * along[0] + a[1] * along[1] + a[2] * along[2])))
  return { centre, along, axis }
}

// ------------------------------------------------------------------------------------------------ meshing

/**
 * The back-of-hand paw as one mesh: the paw (fur, toe fur and its lining underneath), the wearer's hand, and the
 * straps or the glove, each in its own region.
 */
export function buildBackPawMesh(design: HandpawDesign, h = 1.6): PawMesh {
  const bp = backPaw(design)
  const f3 = (fn: (p: V3) => number) => (x: number, y: number, z: number) => fn([x, y, z])
  const { lo, hi, shape } = bp
  const parts: PawMesh[] = [
    meshField(f3(bp.shell), [shape.lo[0] - 3, bp.wristEnd - 4, bp.z0 - 16], [shape.hi[0] + 3, shape.hi[1] + 3, shape.hi[2] + 3], h, (x, y, z, n) => bp.region([x, y, z], n)),
    // the hand is smooth: a coarser grid does
    meshField(f3(bp.hand), lo, hi, Math.max(h, 1.8), () => REGION.skin),
  ]
  if (bp.style === 'loops') {
    const ys = bp.strapAt.map((s) => s.y)
    parts.push(meshField(f3(bp.straps), [lo[0], Math.min(...ys) - 16, lo[2]], [hi[0], Math.max(...ys) + 16, hi[2]], Math.min(h, 1.6), () => REGION.strap))
  } else {
    parts.push(meshField(f3(bp.glove), [lo[0], bp.wristEnd - 44, lo[2]], hi, Math.max(h, 1.8), () => REGION.glove))
    // the caps over the fingertips, round the ends of the fingers
    const tips = bp.chains.map((c) => chainAt(c, c.len))
    const m = CAP_DEPTH + 14
    const capLo: V3 = [Math.min(...tips.map((t) => t[0])) - m, Math.min(...tips.map((t) => t[1])) - m, lo[2]]
    const capHi: V3 = [Math.max(...tips.map((t) => t[0])) + m, Math.max(...tips.map((t) => t[1])) + m, hi[2]]
    parts.push(meshField(f3(bp.caps), capLo, capHi, Math.min(h, 1.2), () => REGION.cap))
  }
  return mergeMeshes(parts)
}
