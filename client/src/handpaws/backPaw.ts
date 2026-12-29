/**
 * A paw worn on the back of the hand: from the back it is the full paw, but the palm side is the wearer's own hand.
 * The paw is the full paw's shape above a lining that lies on the hand: over the back of the palm and on the tops of
 * the fingers, each toe riding on its finger(s). It is held on by little elastic loops round the fingers and straps
 * across the palm and round the wrist (`loops`), or sewn to a fingerless glove with a cap over each fingertip
 * (`glove`), so the toes follow the fingers when they bend.
 *
 * Same frame as the full paw: the right hand seen from the back, x across (thumb side −x), y along the hand from the
 * wrist crease, z out of the back.
 */
import { isBackPaw, toeFingers, type HandpawDesign, type ToeId } from './design'
import { clawPlacements, evalPaw, pawShape, toeField, type PawShape, type V2, type V3 } from './shape'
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
  /** What covers a point of the paw's surface (with its normal): fur, toe fur or the lining. */
  region: (p: V3, n: V3) => number
  hand: (p: V3) => number
  /** The palm and wrist straps (the loops paw). */
  straps: (p: V3) => number
  /** The fingerless glove (the glove paw). */
  glove: (p: V3) => number
  /** The glove paw's fingertip caps: a lining pocket round the end of each toe's finger(s), holding the toe on. */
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

/** How far back from the fingertip a half glove's cap reaches (mm), and how thick it is drawn. */
export const CAP_DEPTH = 16
const CAP_LAYER = 1.8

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
  const shell = (p: V3): number => {
    let d = evalPaw(shape, p[0], p[1], p[2], true).d
    d = smax(d, underside(p[0], p[1], caps) - p[2], 1.5)
    d = smax(d, wristEnd - p[1], 3)
    if (caps) d = smax(d, -(fingersSdf(p) - 1.2), 1)
    return d
  }
  const region = (p: V3, n: V3): number => {
    const under = p[2] - underside(p[0], p[1], caps)
    if ((under < 1.4 && n[2] < 0.2) || (caps && fingersSdf(p) < 2.2)) return REGION.lining
    return toeField(shape, p[0], p[1], false) < 0 ? REGION.toes : REGION.fur
  }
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
  // which fingers each toe holds, as chains
  const toeChains = (Object.entries(toeFingers(design.pairing)) as [ToeId, FingerName[]][]).map(([, names]) => chains.filter((c) => names.includes(c.name)))
  const capsSdf = (p: V3): number => {
    if (style !== 'glove') return Infinity
    let d = Infinity
    for (const cs of toeChains) {
      // a layer round the end of the toe's finger(s), over the tips: one pocket for two fingers that share a toe
      let f = Infinity
      let cut = Infinity
      for (const c of cs) {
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

/**
 * Where a point of the straight hand goes when the fingers bend into a relaxed grip (`amount` 0 to 1): each finger
 * it belongs to (by how close it is to the finger's axis) turns it about its joints, the outermost first, each bend
 * spread over a few millimetres. `stiffTip` leaves out the last joint (a toe that rides on the first two bones);
 * `only` follows one finger alone (an elastic loop round it).
 */
export function bend(bp: BackPaw, p: V3, amount: number, stiffTip = false, only?: Chain): V3 {
  if (amount === 0) return p
  const chains = only ? [only] : bp.chains
  let wsum = 0
  const ws: number[] = []
  let moves = false
  for (const c of chains) {
    const { u, lat } = onChain(c, p)
    const w = only ? 1 : c.name === 'thumb' && u < -6 ? 0 : Math.exp(-((lat / 11) ** 2))
    ws.push(w)
    wsum += w
    if (w > 1e-6 && u > c.joints[0] - c.blend[0]) moves = true
  }
  if (wsum < 1e-9 || !moves) return p
  // fingers with a negligible share leave the point where the others take it (and save the work)
  let kept = 0
  for (let i = 0; i < ws.length; i++) {
    if (ws[i] < wsum * 1e-4) ws[i] = 0
    kept += ws[i]
  }
  wsum = kept
  let out: V3 = [0, 0, 0]
  chains.forEach((c, i) => {
    if (ws[i] === 0) return
    const angles = GRIP[c.name]
    const { u } = onChain(c, p)
    let q = p
    for (let k = 2; k >= 0; k--) {
      if (k === 2 && stiffTip) continue
      const f = smoothstep(c.joints[k] - c.blend[k], c.joints[k] + c.blend[k], u)
      q = rotate(q, chainAt(c, c.joints[k]), c.axis, angles[k] * DEG * amount * f)
    }
    out = add(out, mul(q, ws[i] / wsum))
  })
  return out
}

/** Does a vertex of this region belong to the paw itself (which rides stiff-tipped on a loops paw's fingers)? */
const onPaw = (r: number) => r === REGION.fur || r === REGION.toes || r === REGION.lining

/** The mesh with the fingers bent (`amount` 0 to 1): positions, normals and which way the fur lies. */
export function bendMesh(mesh: PawMesh, bp: BackPaw, amount: number): PawMesh {
  if (amount === 0) return mesh
  const n = mesh.region.length
  const positions = new Float32Array(n * 3)
  const normals = new Float32Array(n * 3)
  const flow = new Float32Array(n * 3)
  for (let v = 0; v < n; v++) {
    const p: V3 = [mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]]
    const nn: V3 = [mesh.normals[v * 3], mesh.normals[v * 3 + 1], mesh.normals[v * 3 + 2]]
    const stiff = bp.style === 'loops' && onPaw(mesh.region[v])
    const q = bend(bp, p, amount, stiff)
    positions.set(q, v * 3)
    if (q === p) {
      normals.set(nn, v * 3)
      flow.set([0, 1, 0], v * 3)
      continue
    }
    const e = 0.5
    normals.set(norm(sub(bend(bp, add(p, mul(nn, e)), amount, stiff), q)), v * 3)
    flow.set(norm(sub(bend(bp, [p[0], p[1] + e, p[2]], amount, stiff), q)), v * 3)
  }
  return { positions, normals, indices: mesh.indices, region: mesh.region, flow }
}

/** Where a claw goes when the fingers bend: its base, and which way it points. */
export function bentClaw(bp: BackPaw, c: { base: V3; dir: V3 }, amount: number): { base: V3; dir: V3 } {
  const stiff = bp.style === 'loops'
  const base = bend(bp, c.base, amount, stiff)
  const tip = bend(bp, add(c.base, mul(c.dir, 8)), amount, stiff)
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
    // the fingertip caps, round the ends of the fingers
    const tips = bp.chains.map((c) => chainAt(c, c.len))
    const m = CAP_DEPTH + 14
    const capLo: V3 = [Math.min(...tips.map((t) => t[0])) - m, Math.min(...tips.map((t) => t[1])) - m, lo[2]]
    const capHi: V3 = [Math.max(...tips.map((t) => t[0])) + m, Math.max(...tips.map((t) => t[1])) + m, hi[2]]
    parts.push(meshField(f3(bp.caps), capLo, capHi, Math.min(h, 1.2), () => REGION.cap))
  }
  return mergeMeshes(parts)
}
