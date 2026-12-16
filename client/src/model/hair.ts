import type { Vec3 } from '../geometry/vec'
import type { HeadModel } from './headModel'

/**
 * A hair puff: a patch of long fur sewn on top of the head fur (a tuft, a fringe, a mohawk...).
 *
 * The hair is laid out in a "scalp" frame on the head: s runs back along the top centre line
 * from the hairline (mm along the surface, + toward the back of the head) and w runs across it
 * (mm along the surface, + toward the character's left). Each style is an outline in that frame
 * plus a comb direction and how much the fur stands up. With a puff height the middle is raised
 * into a stuffed dome, so its pattern piece comes out larger than the patch it covers.
 */
export type HairStyle = 'tuft' | 'fringe' | 'mohawk' | 'pompadour' | 'swept'

export interface Hair {
  enabled: boolean
  style: HairStyle
  /** Overall scale of the style's outline (1 = as designed). */
  size: number
  /** Extra scale across the head. */
  width: number
  /** Moves the hair forward (−) or back (+) along the top of the head (mm). */
  offset: number
  /** Pile length of the hair fur (mm); may be longer than the head fur allows. */
  pile: number
  /** Height of the stuffed dome under the fur (mm); 0 = sewn flat. */
  puff: number
  /** How much the fur stands up instead of lying along its comb (0..1). */
  lift: number
  /** Fur colour; null = the head's base colour. */
  color: string | null
  /** Which way a swept style goes. */
  side: 'left' | 'right'
}

export const HAIR_LIMITS = {
  size: { min: 0.5, max: 1.6, step: 0.05 },
  width: { min: 0.5, max: 1.8, step: 0.05 },
  offset: { min: -60, max: 80, step: 1 },
  pile: { min: 10, max: 150, step: 1 },
  puff: { min: 0, max: 60, step: 1 },
  lift: { min: 0, max: 1, step: 0.05 },
} as const

export interface HairStyleDef {
  id: HairStyle
  name: string
  description: string
  /** Outline centre along the top line (mm behind the hairline) and across it. */
  center: number
  /** Half-length along the top line and half-width across it (mm). */
  halfLength: number
  halfWidth: number
  /** Superellipse exponent: 2 = oval, higher = squarer. */
  squareness: number
  /** Widens the back (+) or the front (−) of the outline. */
  taper: number
  /** Turns the outline toward the swept side (degrees). */
  turn: number
  /** Comb direction in the scalp frame (back, across toward the swept side), plus a share pointing away from the centre. */
  comb: [number, number]
  radial: number
  /** The style's suggested fur settings. */
  pile: number
  puff: number
  lift: number
}

export const HAIR_STYLES: readonly HairStyleDef[] = [
  {
    id: 'tuft',
    name: 'Tuft',
    description: 'A small fluffy tuft standing up at the front of the head',
    center: 32,
    halfLength: 30,
    halfWidth: 26,
    squareness: 2,
    taper: -0.15,
    turn: 0,
    comb: [-0.5, 0],
    radial: 0.9,
    pile: 70,
    puff: 10,
    lift: 0.8,
  },
  {
    id: 'fringe',
    name: 'Fringe',
    description: 'A wide band of bangs at the hairline, combed forward over the forehead',
    center: 24,
    halfLength: 26,
    halfWidth: 62,
    squareness: 3.5,
    taper: 0.1,
    turn: 0,
    comb: [-1, 0],
    radial: 0.2,
    pile: 55,
    puff: 0,
    lift: 0.15,
  },
  {
    id: 'mohawk',
    name: 'Mohawk',
    description: 'A narrow crest from the forehead to the back of the head, standing up',
    center: 105,
    halfLength: 125,
    halfWidth: 17,
    squareness: 2.6,
    taper: -0.35,
    turn: 0,
    comb: [0.6, 0],
    radial: 0,
    pile: 75,
    puff: 12,
    lift: 0.9,
  },
  {
    id: 'pompadour',
    name: 'Pompadour',
    description: 'A big swept-back quiff, stuffed so it rises off the head',
    center: 55,
    halfLength: 62,
    halfWidth: 48,
    squareness: 2.2,
    taper: -0.12,
    turn: 0,
    comb: [1, 0],
    radial: 0.25,
    pile: 60,
    puff: 35,
    lift: 0.55,
  },
  {
    id: 'swept',
    name: 'Swept',
    description: 'A side-swept fringe that falls forward to one side',
    center: 40,
    halfLength: 52,
    halfWidth: 40,
    squareness: 2.2,
    taper: 0.15,
    turn: 25,
    comb: [-0.5, 0.85],
    radial: 0.15,
    pile: 90,
    puff: 8,
    lift: 0.3,
  },
]

export const hairStyle = (id: HairStyle): HairStyleDef => HAIR_STYLES.find((s) => s.id === id) ?? HAIR_STYLES[0]

export function defaultHair(): Hair {
  const s = hairStyle('tuft')
  return { enabled: false, style: s.id, size: 1, width: 1, offset: 0, pile: s.pile, puff: s.puff, lift: s.lift, color: null, side: 'left' }
}

/** The fur settings a style suggests, applied when it is chosen. */
export function hairStyleSettings(id: HairStyle): Pick<Hair, 'style' | 'pile' | 'puff' | 'lift'> {
  const s = hairStyle(id)
  return { style: s.id, pile: s.pile, puff: s.puff, lift: s.lift }
}

const HAIR_HEX = /^#[0-9a-fA-F]{6}$/

export function sanitizeHair(input: unknown): Hair {
  const d = defaultHair()
  if (!input || typeof input !== 'object') return d
  const o = input as Record<string, unknown>
  const num = (v: unknown, lim: { min: number; max: number }, f: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(lim.max, Math.max(lim.min, v)) : f
  const style = HAIR_STYLES.find((s) => s.id === o.style)?.id ?? d.style
  return {
    enabled: o.enabled === true,
    style,
    size: num(o.size, HAIR_LIMITS.size, d.size),
    width: num(o.width, HAIR_LIMITS.width, d.width),
    offset: num(o.offset, HAIR_LIMITS.offset, d.offset),
    pile: num(o.pile, HAIR_LIMITS.pile, hairStyle(style).pile),
    puff: num(o.puff, HAIR_LIMITS.puff, hairStyle(style).puff),
    lift: num(o.lift, HAIR_LIMITS.lift, hairStyle(style).lift),
    color: typeof o.color === 'string' && HAIR_HEX.test(o.color) ? o.color.toLowerCase() : null,
    side: o.side === 'right' ? 'right' : 'left',
  }
}

// ---------------------------------------------------------------------------

/** Lift of the fur off the base, so the hair sits on the head fur's backing (mm). */
export const HAIR_BASE_OFFSET = 1.5

const OUTLINE_POINTS = 96
const POLAR_BINS = 360
const NS = 72
const NT = 181

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const sp = (c: number, n: number) => Math.sign(c) * Math.pow(Math.abs(c), 2 / n)

/** Index i with table[i] <= x < table[i + 1] in an increasing table, and the fraction. */
function locate(table: ArrayLike<number>, x: number): [number, number] {
  const n = table.length
  if (x <= table[0]) return [0, 0]
  if (x >= table[n - 1]) return [n - 2, 1]
  let lo = 0
  let hi = n - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (table[mid] <= x) lo = mid
    else hi = mid
  }
  const span = table[hi] - table[lo]
  return [lo, span > 1e-12 ? (x - table[lo]) / span : 0]
}

/** Outline frame of a hair: centre and turn in the scalp frame, and the outline in its own axes. */
function outlineFrame(hair: Hair): { cs: number; cos: number; sin: number; local: [number, number][] } {
  const st = hairStyle(hair.style)
  const side = hair.side === 'right' ? -1 : 1
  const L = st.halfLength * hair.size
  const W = st.halfWidth * hair.size * hair.width
  const turn = st.turn * side * (Math.PI / 180)
  const local: [number, number][] = []
  for (let i = 0; i < OUTLINE_POINTS; i++) {
    const t = (2 * Math.PI * i) / OUTLINE_POINTS
    const x = L * sp(Math.cos(t), st.squareness)
    const y = W * sp(Math.sin(t), st.squareness) * (1 + st.taper * (x / L))
    local.push([x, y])
  }
  return { cs: st.center * hair.size + hair.offset, cos: Math.cos(turn), sin: Math.sin(turn), local }
}

/** The hair's outline in the scalp frame (mm; s back from the hairline, w toward the left), counter-clockwise. */
export function hairOutline(hair: Hair): [number, number][] {
  const f = outlineFrame(hair)
  return f.local.map(([x, y]) => [f.cs + x * f.cos - y * f.sin, x * f.sin + y * f.cos])
}

/** Centre of the hair's outline in the scalp frame (mm). */
export function hairCenter(hair: Hair): [number, number] {
  return [outlineFrame(hair).cs, 0]
}

/** Comb direction in the scalp frame (unit; back, left) at a scalp point. */
export function hairComb(hair: Hair, s: number, w: number): [number, number] {
  const st = hairStyle(hair.style)
  const side = hair.side === 'right' ? -1 : 1
  let cs = st.comb[0]
  let cw = st.comb[1] * side
  if (st.radial > 0) {
    const x = s - hairCenter(hair)[0]
    const r = Math.hypot(x, w)
    const fade = Math.min(1, r / 12)
    if (r > 1e-9) {
      cs += (st.radial * fade * x) / r
      cw += (st.radial * fade * w) / r
    }
  }
  const l = Math.hypot(cs, cw)
  return l > 1e-9 ? [cs / l, cw / l] : [1, 0]
}

/**
 * The hair placed on a head: its outline, the dome surface the pattern piece is flattened from,
 * and the comb direction. Parameter space is the head's (u = θ, v), so the outline can also be
 * drawn on the head fur pieces as a placement line.
 */
export class HairModel {
  readonly model: HeadModel
  readonly hair: Hair
  readonly style: HairStyleDef
  /** Outline in the scalp frame (mm), counter-clockwise in (s, w). */
  readonly outlineSW: [number, number][]
  /** Outline in the head's (u, v) parameter space, counter-clockwise. */
  readonly outlineUV: [number, number][]
  /** Centre of the outline in the scalp frame (mm). */
  readonly center: [number, number]
  /** Area of the patch on the head (mm²). */
  readonly footprintArea: number
  private readonly cosT: number
  private readonly sinT: number
  private readonly polar: Float64Array
  // s ↔ v along the top centre line
  private readonly sTable: Float64Array
  private readonly vTable: Float64Array
  // across the head: rows at s0 + i·ds, arc length w at θ_j
  private readonly s0: number
  private readonly ds: number
  private readonly wRows: Float64Array[]

  constructor(model: HeadModel, hair: Hair) {
    this.model = model
    this.hair = hair
    const st = hairStyle(hair.style)
    this.style = st

    // ---- top centre line: arc length from the hairline, which sits a little over halfway from
    // the top of the head to the eyes.
    const NV = 600
    const vs = new Float64Array(NV + 1)
    const len = new Float64Array(NV + 1)
    let prev = model.evalUV(0, 0)
    for (let i = 0; i <= NV; i++) {
      const v = i / NV
      const p = model.evalUV(0, v)
      vs[i] = v
      len[i] = i ? len[i - 1] + Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) : 0
      prev = p
    }
    const vHair = model.vOfZ(0.55 * model.eye.center[2])
    const [ia, fa] = locate(vs, vHair)
    const sAt0 = lerp(len[ia], len[ia + 1], fa)
    this.sTable = len.map((x) => x - sAt0)
    this.vTable = vs

    // ---- outline in the scalp frame
    const frame = outlineFrame(hair)
    this.cosT = frame.cos
    this.sinT = frame.sin
    this.center = [frame.cs, 0]
    this.polar = polarTable(frame.local)
    this.outlineSW = hairOutline(hair)
    let area = 0
    for (let i = 0; i < this.outlineSW.length; i++) {
      const [x1, y1] = this.outlineSW[i]
      const [x2, y2] = this.outlineSW[(i + 1) % this.outlineSW.length]
      area += x1 * y2 - x2 * y1
    }
    this.footprintArea = Math.abs(area) / 2

    // ---- across the head: rows covering the outline's s range
    let sMin = Infinity
    let sMax = -Infinity
    for (const [s] of this.outlineSW) {
      sMin = Math.min(sMin, s)
      sMax = Math.max(sMax, s)
    }
    this.s0 = sMin - 8
    this.ds = (sMax - sMin + 16) / (NS - 1)
    this.wRows = []
    for (let i = 0; i < NS; i++) {
      const z = model.zOfV(this.vOfS(this.s0 + i * this.ds))
      const row = new Float64Array(NT)
      let q = model.point(z, 0)
      for (let j = 1; j < NT; j++) {
        const p = model.point(z, (Math.PI * j) / (NT - 1))
        row[j] = row[j - 1] + Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
        q = p
      }
      this.wRows.push(row)
    }

    const uv = this.outlineSW.map(([s, w]) => this.toParam(s, w))
    // (s back, w left) maps to (v up, u up) with the same handedness, but check numerically.
    let a2 = 0
    for (let i = 0; i < uv.length; i++) {
      const [x1, y1] = uv[i]
      const [x2, y2] = uv[(i + 1) % uv.length]
      a2 += x1 * y2 - x2 * y1
    }
    this.outlineUV = a2 < 0 ? uv.reverse() : uv
  }

  private toLocal(s: number, w: number): [number, number] {
    const x = s - this.center[0]
    const y = w - this.center[1]
    return [x * this.cosT + y * this.sinT, -x * this.sinT + y * this.cosT]
  }

  private vOfS(s: number): number {
    const [i, f] = locate(this.sTable, s)
    return lerp(this.vTable[i], this.vTable[i + 1], f)
  }

  private sOfV(v: number): number {
    const [i, f] = locate(this.vTable, v)
    return lerp(this.sTable[i], this.sTable[i + 1], f)
  }

  /** Arc length across the head at θ on row i (θ ≥ 0). */
  private wOn(i: number, theta: number): number {
    const row = this.wRows[i]
    const fj = Math.min(NT - 1, (theta / Math.PI) * (NT - 1))
    const j = Math.min(NT - 2, Math.floor(fj))
    return lerp(row[j], row[j + 1], fj - j)
  }

  private thetaOn(i: number, w: number): number {
    const [j, f] = locate(this.wRows[i], w)
    return ((j + f) / (NT - 1)) * Math.PI
  }

  /** Head parameters (u = θ, v) of a scalp-frame point. */
  toParam(s: number, w: number): [number, number] {
    const fi = Math.min(NS - 1, Math.max(0, (s - this.s0) / this.ds))
    const i = Math.min(NS - 2, Math.floor(fi))
    const t = fi - i
    const a = Math.abs(w)
    const th = lerp(this.thetaOn(i, a), this.thetaOn(i + 1, a), t)
    return [Math.sign(w) * th, this.vOfS(s)]
  }

  /** Scalp-frame point of head parameters (u = θ, v). */
  fromParam(u: number, v: number): [number, number] {
    const s = this.sOfV(v)
    const fi = Math.min(NS - 1, Math.max(0, (s - this.s0) / this.ds))
    const i = Math.min(NS - 2, Math.floor(fi))
    const t = fi - i
    const a = Math.min(Math.PI, Math.abs(u))
    return [s, Math.sign(u) * lerp(this.wOn(i, a), this.wOn(i + 1, a), t)]
  }

  /** How far a scalp point is from the centre toward the outline: 0 at the centre, 1 on it. */
  radius(s: number, w: number): number {
    const [x, y] = this.toLocal(s, w)
    const r = Math.hypot(x, y)
    if (r < 1e-9) return 0
    const f = ((Math.atan2(y, x) + Math.PI) / (2 * Math.PI)) * POLAR_BINS
    const j = Math.floor(f) % POLAR_BINS
    const R = lerp(this.polar[j], this.polar[(j + 1) % POLAR_BINS], f - Math.floor(f))
    return R > 1e-9 ? r / R : 1
  }

  /** Dome height of the stuffed puff above the head at head parameters (u, v) (mm). */
  height(u: number, v: number): number {
    const [s, w] = this.fromParam(u, v)
    const r = Math.min(1, this.radius(s, w))
    return HAIR_BASE_OFFSET + this.hair.puff * (1 - Math.pow(r, 2.5))
  }

  /** The hair's base surface over the head's parameter space: the head raised by the dome. */
  surface(): { eval(u: number, v: number): Vec3; orientation: 1 } {
    const m = this.model
    return {
      eval: (u, v) => {
        const z = m.zOfV(v)
        const p = m.point(z, u)
        const n = m.normal(z, u)
        const h = this.height(u, v)
        return [p[0] + n[0] * h, p[1] + n[1] * h, p[2] + n[2] * h]
      },
      orientation: 1,
    }
  }

  /** Comb direction on the head at parameters (u, v): a unit tangent. */
  comb(u: number, v: number): Vec3 {
    const [s, w] = this.fromParam(u, v)
    const [cs, cw] = hairComb(this.hair, s, w)
    const h = 1
    const P = (ss: number, ww: number) => {
      const [uu, vv] = this.toParam(ss, ww)
      return this.model.evalUV(uu, vv)
    }
    const ps0 = P(s - h, w)
    const ps1 = P(s + h, w)
    const pw0 = P(s, w - h)
    const pw1 = P(s, w + h)
    const d: Vec3 = [0, 0, 0]
    for (let k = 0; k < 3; k++) d[k] = (cs * (ps1[k] - ps0[k]) + cw * (pw1[k] - pw0[k])) / (2 * h)
    const l = Math.hypot(d[0], d[1], d[2])
    return l > 1e-9 ? [d[0] / l, d[1] / l, d[2] / l] : [0, 0, -1]
  }

  /** Comb direction at a point on (or near) the hair. */
  combAt(p: Vec3): Vec3 {
    const q = this.model.paramOf(p)
    return this.comb(q.theta, this.model.vOfZ(q.z))
  }

  /** Whether head parameters (u, v) lie under the hair. */
  covers(u: number, v: number): boolean {
    const [s, w] = this.fromParam(u, v)
    return this.radius(s, w) < 1
  }
}

/** Distance from the origin to a star-shaped closed outline, per angle bin from −π. */
function polarTable(pts: [number, number][]): Float64Array {
  const out = new Float64Array(POLAR_BINS)
  for (let b = 0; b < POLAR_BINS; b++) {
    const a = -Math.PI + (2 * Math.PI * b) / POLAR_BINS
    const dx = Math.cos(a)
    const dy = Math.sin(a)
    let best = 0
    for (let i = 0; i < pts.length; i++) {
      const [x1, y1] = pts[i]
      const [x2, y2] = pts[(i + 1) % pts.length]
      // ray t·(dx, dy) against segment (x1, y1) + q·(x2 − x1, y2 − y1)
      const ex = x2 - x1
      const ey = y2 - y1
      const den = dx * ey - dy * ex
      if (Math.abs(den) < 1e-12) continue
      const t = (x1 * ey - y1 * ex) / den
      const q = (x1 * dy - y1 * dx) / den
      if (t > 0 && q >= 0 && q <= 1) best = Math.max(best, t)
    }
    out[b] = best
  }
  return out
}
