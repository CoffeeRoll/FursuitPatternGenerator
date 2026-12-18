import type { Vec3 } from '../geometry/vec'
import type { HeadModel } from './headModel'

/**
 * A patch of fur sewn on top of the head fur (the hair puff, the cheek fluff).
 *
 * A patch is laid out in a frame on the head's surface: s runs back along a line of constant θ
 * (mm along the surface, + toward the back of the head) and w runs around the head at constant z
 * (mm along the surface, + toward larger θ: toward the character's left on top of the head,
 * downward on the left side). The outline is drawn in that frame; with a puff height its middle is
 * raised into a stuffed dome, so its pattern piece comes out larger than the patch it covers.
 */

/** Lift of a patch's fur off the base, so it sits on the head fur's backing (mm). */
export const PATCH_BASE_OFFSET = 1.5

const POLAR_BINS = 360
const NS = 72
/** Samples around half the head (each side of the frame's line). */
const NT = 181

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** Index i with table[i] <= x < table[i + 1] in an increasing table, and the fraction. */
export function locate(table: ArrayLike<number>, x: number): [number, number] {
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

/** θ wrapped into (−π, π]. */
const wrap = (a: number) => {
  let t = a % (2 * Math.PI)
  if (t > Math.PI) t -= 2 * Math.PI
  if (t <= -Math.PI) t += 2 * Math.PI
  return t
}

/** How a patch sits on the head: the frame's line and where its s is zero. */
export interface PatchAnchor {
  /** θ of the line s runs along. */
  theta0: number
  /** v (head parameter) where s = 0 on that line. */
  v0: number
}

/** The outline and dome of a patch, in its own frame. */
export interface PatchShape {
  /** Centre of the outline in the (s, w) frame (mm). */
  center: [number, number]
  /** Turn of the outline's own axes from the frame's (radians, + turns s toward w). */
  turn: number
  /** The outline around its centre in its own axes (mm), counter-clockwise, star-shaped about the centre. */
  local: [number, number][]
  /** Height of the stuffed dome (mm). */
  puff: number
  /** Comb direction in the (s, w) frame at a frame point (need not be unit). */
  comb: (s: number, w: number) => [number, number]
}

/** The outline of a shape in the (s, w) frame. */
export function shapeOutline(shape: Pick<PatchShape, 'center' | 'turn' | 'local'>): [number, number][] {
  const c = Math.cos(shape.turn)
  const s = Math.sin(shape.turn)
  return shape.local.map(([x, y]) => [shape.center[0] + x * c - y * s, shape.center[1] + x * s + y * c])
}

export class FurPatch {
  readonly model: HeadModel
  readonly anchor: PatchAnchor
  readonly shape: PatchShape
  /** Outline in the (s, w) frame (mm), counter-clockwise in (s, w). */
  readonly outlineSW: [number, number][]
  /** Outline in the head's (u, v) parameter space, counter-clockwise. */
  readonly outlineUV: [number, number][]
  /** Centre of the outline in the (s, w) frame (mm). */
  readonly center: [number, number]
  /** Area of the patch on the head (mm²). */
  readonly footprintArea: number
  private readonly cosT: number
  private readonly sinT: number
  private readonly polar: Float64Array
  // s ↔ v along the frame's line
  private readonly sTable: Float64Array
  private readonly vTable: Float64Array
  // around the head: rows at s0 + i·ds, arc length w at θ0 − π + j·dθ (w = 0 at θ0)
  private readonly s0: number
  private readonly ds: number
  private readonly wRows: Float64Array[]

  constructor(model: HeadModel, anchor: PatchAnchor, shape: PatchShape) {
    this.model = model
    this.anchor = anchor
    this.shape = shape
    const { theta0 } = anchor

    // ---- the frame's line: arc length from s = 0
    const NV = 600
    const vs = new Float64Array(NV + 1)
    const len = new Float64Array(NV + 1)
    let prev = model.evalUV(theta0, 0)
    for (let i = 0; i <= NV; i++) {
      const v = i / NV
      const p = model.evalUV(theta0, v)
      vs[i] = v
      len[i] = i ? len[i - 1] + Math.hypot(p[0] - prev[0], p[1] - prev[1], p[2] - prev[2]) : 0
      prev = p
    }
    const [ia, fa] = locate(vs, anchor.v0)
    const sAt0 = lerp(len[ia], len[ia + 1], fa)
    this.sTable = len.map((x) => x - sAt0)
    this.vTable = vs

    // ---- the outline
    this.cosT = Math.cos(shape.turn)
    this.sinT = Math.sin(shape.turn)
    this.center = shape.center
    this.polar = polarTable(shape.local)
    this.outlineSW = shapeOutline(shape)
    let area = 0
    for (let i = 0; i < this.outlineSW.length; i++) {
      const [x1, y1] = this.outlineSW[i]
      const [x2, y2] = this.outlineSW[(i + 1) % this.outlineSW.length]
      area += x1 * y2 - x2 * y1
    }
    this.footprintArea = Math.abs(area) / 2

    // ---- around the head: rows covering the outline's s range
    let sMin = Infinity
    let sMax = -Infinity
    for (const [s] of this.outlineSW) {
      sMin = Math.min(sMin, s)
      sMax = Math.max(sMax, s)
    }
    this.s0 = sMin - 8
    this.ds = (sMax - sMin + 16) / (NS - 1)
    this.wRows = []
    const M = 2 * NT - 1
    for (let i = 0; i < NS; i++) {
      const z = model.zOfV(this.vOfS(this.s0 + i * this.ds))
      const row = new Float64Array(M)
      let q = model.point(z, theta0 - Math.PI)
      for (let j = 1; j < M; j++) {
        const p = model.point(z, theta0 - Math.PI + (Math.PI * j) / (NT - 1))
        row[j] = row[j - 1] + Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])
        q = p
      }
      const mid = row[NT - 1]
      for (let j = 0; j < M; j++) row[j] -= mid
      this.wRows.push(row)
    }

    const uv = this.outlineSW.map(([s, w]) => this.toParam(s, w))
    // (s back, w toward larger θ) maps to (v up, u up) with the same handedness, but check numerically.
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

  /** Arc length w on row i at an offset dθ ∈ [−π, π] from θ0. */
  private wOn(i: number, dTheta: number): number {
    const row = this.wRows[i]
    const fj = Math.min(row.length - 1, Math.max(0, ((dTheta + Math.PI) / Math.PI) * (NT - 1)))
    const j = Math.min(row.length - 2, Math.floor(fj))
    return lerp(row[j], row[j + 1], fj - j)
  }

  private dThetaOn(i: number, w: number): number {
    const [j, f] = locate(this.wRows[i], w)
    return ((j + f) / (NT - 1)) * Math.PI - Math.PI
  }

  /** Head parameters (u = θ, v) of a frame point. */
  toParam(s: number, w: number): [number, number] {
    const fi = Math.min(NS - 1, Math.max(0, (s - this.s0) / this.ds))
    const i = Math.min(NS - 2, Math.floor(fi))
    const t = fi - i
    const d = lerp(this.dThetaOn(i, w), this.dThetaOn(i + 1, w), t)
    return [wrap(this.anchor.theta0 + d), this.vOfS(s)]
  }

  /** Frame point of head parameters (u = θ, v). */
  fromParam(u: number, v: number): [number, number] {
    const s = this.sOfV(v)
    const fi = Math.min(NS - 1, Math.max(0, (s - this.s0) / this.ds))
    const i = Math.min(NS - 2, Math.floor(fi))
    const t = fi - i
    const d = wrap(u - this.anchor.theta0)
    return [s, lerp(this.wOn(i, d), this.wOn(i + 1, d), t)]
  }

  /** How far a frame point is from the centre toward the outline: 0 at the centre, 1 on it. */
  radius(s: number, w: number): number {
    const [x, y] = this.toLocal(s, w)
    const r = Math.hypot(x, y)
    if (r < 1e-9) return 0
    const f = ((Math.atan2(y, x) + Math.PI) / (2 * Math.PI)) * POLAR_BINS
    const j = Math.floor(f) % POLAR_BINS
    const R = lerp(this.polar[j], this.polar[(j + 1) % POLAR_BINS], f - Math.floor(f))
    return R > 1e-9 ? r / R : 1
  }

  /** Dome height of the stuffed patch above the head at head parameters (u, v) (mm). */
  height(u: number, v: number): number {
    const [s, w] = this.fromParam(u, v)
    const r = Math.min(1, this.radius(s, w))
    return PATCH_BASE_OFFSET + this.shape.puff * (1 - Math.pow(r, 2.5))
  }

  /** The patch's base surface over the head's parameter space: the head raised by the dome. */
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
    let [cs, cw] = this.shape.comb(s, w)
    const l0 = Math.hypot(cs, cw)
    if (l0 < 1e-9) [cs, cw] = [1, 0]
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

  /** Comb direction at a point on (or near) the patch. */
  combAt(p: Vec3): Vec3 {
    const q = this.model.paramOf(p)
    return this.comb(q.theta, this.model.vOfZ(q.z))
  }

  /** Whether head parameters (u, v) lie under the patch. */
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
