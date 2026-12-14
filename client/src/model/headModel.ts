import type { HeadParams } from './params'
import {
  type Vec3,
  DEG,
  add,
  addScaled,
  clamp,
  cross,
  dot,
  lerp,
  normalize,
  scale,
  smax,
  smin,
  smoothstep,
  sub,
} from '../geometry/vec'

/**
 * Parametric head surface.
 *
 * The head is a loft of cross-sections taken perpendicular to the forward (+Z)
 * axis. Every slice is a superellipse whose top, bottom and half-width come
 * from smoothly blended cranium and muzzle profiles, so the surface is always
 * a single closed shell with a pole at the nose tip (front) and one at the
 * back of the skull. Local features (cheeks, brow, eye sockets, whisker pads,
 * nose, forehead dome) are compact bumps added along the surface normal.
 *
 * Surface coordinates:
 *   z      : world Z of the slice (mm), zBack..zFront
 *   theta  : angle around the slice; 0 = top, +PI/2 = character's left (+X),
 *            +-PI = bottom centre line.
 *   v      : normalised arc-length coordinate along Z, 0 = nose tip, 1 = back.
 *
 * Parameter space (u = theta, v) is what seams, markings and pattern pieces are
 * drawn in. A counter-clockwise triangle in (u, v) maps to an outward facing
 * triangle on the surface.
 *
 * World axes: +Y up, +Z forward (out of the face), +X the character's left.
 */

export interface Slice {
  z: number
  top: number
  bot: number
  hw: number
  n: number
  uw: number
  lw: number
}

interface Bump {
  c: Vec3
  r: Vec3
  a: number
  min: Vec3
  max: Vec3
}

export interface SurfaceParam {
  z: number
  theta: number
}

export interface EyeFrame {
  center: Vec3
  normal: Vec3
  /** Along the eye's long axis, pointing to the outer corner (tilt applied). */
  e1: Vec3
  /** Along the eye's short axis, pointing up (tilt applied). */
  e2: Vec3
  a: number
  b: number
  param: SurfaceParam
}

export interface EarAnchor {
  point: Vec3
  normal: Vec3
  param: SurfaceParam
}

const absPow = (x: number, p: number) => Math.pow(Math.abs(x), p)
const cap = (d: number) => (d >= 1 ? 1 : d <= 0 ? 0 : Math.sqrt(1 - (1 - d) * (1 - d)))

export class HeadModel {
  readonly p: HeadParams
  // Cranium
  readonly A: number
  readonly B: number
  readonly C: number
  private readonly m: number
  private readonly nCran: number
  // Muzzle
  private readonly wm0: number
  private readonly hm0: number
  private readonly ycm: number
  private readonly slope: number
  private readonly taper: number
  readonly zFace: number
  readonly zFront: number
  readonly zBack: number
  readonly noseY: number
  private readonly zM0: number
  private readonly capBackLen: number
  private readonly capT: number
  private readonly capB: number
  private readonly capW: number
  private readonly nMuz: number
  private readonly blendK: number

  private bumps: Bump[] = []

  // v <-> z tables
  private readonly zTable: Float64Array
  private readonly vTable: Float64Array
  /** Approximate length of the longest meridian (mm). */
  readonly meridianLength: number

  // Located features
  readonly eye: EyeFrame
  readonly ear: EarAnchor
  readonly cheekCenter: Vec3
  readonly cheekParam: SurfaceParam
  readonly zStop: number
  readonly zMouthCorner: number

  constructor(params: HeadParams) {
    const p = params
    this.p = p
    this.A = p.headWidth / 2
    this.B = p.headHeight / 2
    this.C = p.headLength / 2
    this.m = 2 + (1 - p.craniumRoundness) * 1.6
    this.nCran = 2 + (1 - p.craniumRoundness) * 1.4

    this.wm0 = p.muzzleWidth / 2
    this.hm0 = p.muzzleHeight / 2
    this.ycm = clamp(p.muzzleVertical, -0.68 * this.B, 0.35 * this.B)
    this.slope = Math.tan(p.muzzleSlope * DEG)
    this.taper = p.muzzleTaper
    this.nMuz = 2 + p.muzzleBoxiness * 2.2
    this.blendK = lerp(95, 12, p.stopSharpness)

    this.zFace = this.C * this.cranInv(Math.abs(this.ycm) / this.B)
    const tipCenter = this.ycm + this.slope * p.muzzleLength
    const tipHalf = this.hm0 * this.taper
    this.noseY = tipCenter + tipHalf * 0.3
    const minTip = this.C * this.cranInv(Math.abs(this.noseY) / this.B) + 14 + p.noseProtrusion * 0.3
    this.zFront = Math.max(this.zFace + p.muzzleLength, minTip)
    this.zBack = -this.C
    this.zM0 = this.zFace - 0.55 * this.C
    this.capBackLen = 0.35 * this.C
    const effLen = this.zFront - this.zFace
    this.capT = clamp(lerp(8, 48, p.muzzleTipRound), 5, 0.85 * effLen + 12)
    this.capB = this.capT + p.chinRecede * this.hm0 * 1.15
    this.capW = this.capT * 1.05

    // ----- Features located on the base surface -----
    const eyeParam = this.frontLocate(p.eyeSpacing / 2, p.eyeHeight)
    const eyeBase = this.basePoint(eyeParam.z, eyeParam.theta)
    const zCheek = lerp(this.zFace - 0.6 * this.C, this.zFace + 0.05 * this.C, p.cheekForward)
    const cheekTheta = this.sideLocate(zCheek, p.cheekHeight)
    this.cheekCenter = this.basePoint(zCheek, cheekTheta)
    this.cheekParam = { z: zCheek, theta: cheekTheta }

    this.buildBumps(eyeBase)

    // ----- Arc length table -----
    const N = 900
    this.zTable = new Float64Array(N + 1)
    this.vTable = new Float64Array(N + 1)
    const thetas: number[] = []
    for (let k = 0; k <= 24; k++) thetas.push(-Math.PI + (2 * Math.PI * k) / 24)
    let prev = thetas.map((t) => this.point(this.zFront, t))
    let acc = 0
    this.zTable[0] = this.zFront
    for (let i = 1; i <= N; i++) {
      // Concentrate samples close to the poles where slices change fastest.
      const s = i / N
      const w = 0.5 - 0.5 * Math.cos(Math.PI * s)
      const z = lerp(this.zFront, this.zBack, lerp(s, w, 0.6))
      const cur = thetas.map((t) => this.point(z, t))
      let dmax = 0
      for (let k = 0; k < cur.length; k++) {
        const a = cur[k]
        const b = prev[k]
        const dd = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
        if (dd > dmax) dmax = dd
      }
      acc += dmax
      this.zTable[i] = z
      this.vTable[i] = acc
      prev = cur
    }
    this.meridianLength = acc
    for (let i = 0; i <= N; i++) this.vTable[i] /= acc

    // ----- Final feature frames -----
    this.eye = this.computeEyeFrame(eyeParam)
    const zEar = p.earPosition * 0.6 * this.C
    const earTheta = this.topLocate(p.earSpread, zEar)
    const earPoint = this.point(zEar, earTheta)
    this.ear = { point: earPoint, normal: this.normal(zEar, earTheta), param: { z: zEar, theta: earTheta } }

    this.zStop = this.findStop()
    const zm = this.eye.param.z + 0.04 * this.C + p.mouthCornerOffset
    this.zMouthCorner = clamp(zm, this.zBack + 0.35 * (this.zFront - this.zBack), this.zStop - 12)
  }

  // ---------------------------------------------------------------- profiles
  private cranG(z: number): number {
    const t = Math.abs(z / this.C)
    if (t >= 1) return 0
    return Math.pow(1 - Math.pow(t, this.m), 1 / this.m)
  }

  private cranInv(y: number): number {
    if (y >= 1) return 0
    return Math.pow(1 - Math.pow(y, this.m), 1 / this.m)
  }

  /** Muzzle profile at z or null when z is outside the muzzle. */
  private muzzle(z: number): { top: number; bot: number; hw: number } | null {
    if (z <= this.zM0 || z >= this.zFront) return null
    const p = this.p
    const tau = clamp((z - this.zFace) / Math.max(1, this.zFront - this.zFace), 0, 1)
    let hw = this.wm0 * lerp(1, this.taper, tau)
    const hh = this.hm0 * lerp(1, this.taper, tau)
    const yc = this.ycm + this.slope * Math.max(0, z - this.zFace)
    const topRaw = yc + hh
    const botRaw = yc - hh - p.jawDrop * (1 - tau)
    const dz = this.zFront - z
    let top = this.noseY + (topRaw - this.noseY) * cap(dz / this.capT)
    let bot = this.noseY - (this.noseY - botRaw) * cap(dz / this.capB)
    hw *= cap(dz / this.capW)
    const fb = cap((z - this.zM0) / this.capBackLen)
    top = yc + (top - yc) * fb
    bot = yc - (yc - bot) * fb
    hw *= fb
    return { top, bot, hw }
  }

  slice(z: number): Slice {
    const p = this.p
    if (z >= this.zFront) {
      return { z, top: this.noseY, bot: this.noseY, hw: 0, n: this.nMuz, uw: 1, lw: 1 }
    }
    const g = this.cranG(z)
    const cT = g > 0 ? this.B * g : -1e4
    const cB = g > 0 ? -this.B * g : 1e4
    const cW = g > 0 ? this.A * g : -1e4
    const mz = this.muzzle(z)
    if (!mz) {
      return { z, top: g > 0 ? cT : 0, bot: g > 0 ? cB : 0, hw: g > 0 ? cW : 0, n: this.nCran, uw: p.upperHeadWidth, lw: p.lowerHeadWidth }
    }
    const k = this.blendK
    const top = smax(cT, mz.top, k)
    const bot = smin(cB, mz.bot, k * 0.8)
    const hw = smax(cW, mz.hw, k * 0.8)
    const wM = g > 0 ? smoothstep(-25, 25, mz.hw - cW + (mz.top - cT) * 0.3) : 1
    return {
      z,
      top,
      bot,
      hw,
      n: lerp(this.nCran, this.nMuz, wM),
      uw: lerp(p.upperHeadWidth, 1, wM),
      lw: lerp(p.lowerHeadWidth, 1, wM),
    }
  }

  static slicePoint(s: Slice, theta: number): Vec3 {
    const sn = Math.sin(theta)
    const cs = Math.cos(theta)
    const r = Math.pow(absPow(sn, s.n) + absPow(cs, s.n), -1 / s.n)
    const cp = cs > 0 ? cs : 0
    const cm = cs < 0 ? -cs : 0
    const fac = 1 + (s.uw - 1) * cp * cp + (s.lw - 1) * cm * cm
    const cy = (s.top + s.bot) / 2
    const hh = (s.top - s.bot) / 2
    return [s.hw * r * sn * fac, cy + hh * r * cs, s.z]
  }

  basePoint(z: number, theta: number): Vec3 {
    return HeadModel.slicePoint(this.slice(z), theta)
  }

  // ------------------------------------------------------------------ bumps
  private addBump(c: Vec3, r: Vec3, a: number) {
    if (Math.abs(a) < 1e-3) return
    this.bumps.push({ c, r, a, min: sub(c, r), max: add(c, r) })
  }

  private addMirroredBump(c: Vec3, r: Vec3, a: number) {
    this.addBump(c, r, a)
    this.addBump([-c[0], c[1], c[2]], r, a)
  }

  private buildBumps(eyeBase: Vec3) {
    const p = this.p
    // Cheeks (+ optional swept tufts)
    const cr = p.cheekSpread
    this.addMirroredBump(this.cheekCenter, [0.8 * cr, 0.72 * cr, cr], p.cheekSize)
    if (p.cheekTuft > 0.01) {
      const tc = add(this.cheekCenter, [0.12 * cr, -0.3 * cr, -0.85 * cr])
      this.addMirroredBump(tc, [0.45 * cr, 0.4 * cr, 0.55 * cr], p.cheekSize * p.cheekTuft * 1.4 + 18 * p.cheekTuft)
    }
    // Brow ridge and eye socket
    const eh = (p.eyeSize * p.eyeAspect) / 2
    const browC = add(eyeBase, [0, eh + 0.18 * p.eyeSize, -0.1 * p.eyeSize])
    this.addMirroredBump(browC, [0.8 * p.eyeSize, 0.42 * p.eyeSize, 0.6 * p.eyeSize], p.browRidge)
    this.addMirroredBump(eyeBase, [0.85 * p.eyeSize, Math.max(eh * 1.6, 0.3 * p.eyeSize), 0.6 * p.eyeSize], -p.eyeDepth)
    // Whisker pads on the muzzle sides
    if (this.zFront - this.zFace > 20) {
      const zw = lerp(this.zFace, this.zFront, 0.62)
      const tw = this.sideLocate(zw, this.ycm - 0.15 * this.hm0)
      const wc = this.basePoint(zw, tw)
      const len = Math.max(28, 0.38 * (this.zFront - this.zFace))
      this.addMirroredBump(wc, [0.55 * this.wm0, 0.6 * this.hm0, len], p.whiskerPads * 24)
    }
    // Forehead dome
    this.addBump([0, 0.55 * this.B, 0.5 * this.C], [0.62 * this.A, 0.5 * this.B, 0.55 * this.C], p.foreheadBulge)
    // Nose
    const nr = Math.max(p.noseWidth, p.noseHeight) / 2
    this.addBump([0, this.noseY, this.zFront], [p.noseWidth * 0.62, p.noseHeight * 0.62, nr + 10], p.noseProtrusion)
  }

  /** Base-surface outward normal via finite differences. */
  private baseNormal(z: number, theta: number, p0?: Vec3): Vec3 {
    const base = p0 ?? this.basePoint(z, theta)
    const dz = z - this.zBack > 1 ? -0.4 : 0.4
    const pz = this.basePoint(z + dz, theta)
    const pt = this.basePoint(z, theta + 0.01)
    let Fz = scale(sub(pz, base), 1 / dz)
    const Ft = scale(sub(pt, base), 100)
    if (Math.hypot(Ft[0], Ft[1], Ft[2]) < 1e-6) {
      return z > 0 ? [0, 0, 1] : [0, 0, -1]
    }
    if (!Number.isFinite(Fz[0])) Fz = [0, 0, 1]
    return normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
  }

  /** Final surface point (with all bumps). */
  point(z: number, theta: number): Vec3 {
    const s0 = this.slice(z)
    const b = HeadModel.slicePoint(s0, theta)
    const disp = this.bumpAt(b)
    if (disp === 0) return b
    const n = this.baseNormal(z, theta, b)
    return addScaled(b, n, disp)
  }

  private bumpAt(b: Vec3): number {
    let disp = 0
    for (const bp of this.bumps) {
      if (b[0] < bp.min[0] || b[0] > bp.max[0] || b[1] < bp.min[1] || b[1] > bp.max[1] || b[2] < bp.min[2] || b[2] > bp.max[2]) continue
      const dx = (b[0] - bp.c[0]) / bp.r[0]
      const dy = (b[1] - bp.c[1]) / bp.r[1]
      const dz = (b[2] - bp.c[2]) / bp.r[2]
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 >= 1) continue
      const f = 1 - d2
      disp += bp.a * f * f * f
    }
    return disp
  }

  /** Fast evaluation of a whole ring of points at one z (used for render meshes). */
  ring(z: number, thetas: ArrayLike<number>, out: Float32Array, offset: number): void {
    const s0 = this.slice(z)
    const dz = z - this.zBack > 1 ? -0.4 : 0.4
    let sdz: Slice | null = null
    for (let i = 0; i < thetas.length; i++) {
      const th = thetas[i]
      const b = HeadModel.slicePoint(s0, th)
      const disp = this.bumpAt(b)
      let q = b
      if (disp !== 0) {
        if (!sdz) sdz = this.slice(z + dz)
        const pz = HeadModel.slicePoint(sdz, th)
        const pt = HeadModel.slicePoint(s0, th + 0.01)
        const Fz = scale(sub(pz, b), 1 / dz)
        const Ft = scale(sub(pt, b), 100)
        const n = Math.hypot(Ft[0], Ft[1], Ft[2]) < 1e-6 ? ([0, 0, z > 0 ? 1 : -1] as Vec3) : normalize(cross(Fz, Ft), [0, 0, z > 0 ? 1 : -1])
        q = addScaled(b, n, disp)
      }
      const o = offset + i * 3
      out[o] = q[0]
      out[o + 1] = q[1]
      out[o + 2] = q[2]
    }
  }

  /** Outward normal of the final surface. */
  normal(z: number, theta: number): Vec3 {
    const p0 = this.point(z, theta)
    const dz = z - this.zBack > 1.5 ? -0.6 : 0.6
    const pz = this.point(z + dz, theta)
    const pt = this.point(z, theta + 0.012)
    const Fz = scale(sub(pz, p0), 1 / dz)
    const Ft = sub(pt, p0)
    if (Math.hypot(Ft[0], Ft[1], Ft[2]) < 1e-7) return z > 0 ? [0, 0, 1] : [0, 0, -1]
    return normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
  }

  // ------------------------------------------------------------ v <-> z maps
  vOfZ(z: number): number {
    const zt = this.zTable
    if (z >= zt[0]) return 0
    if (z <= zt[zt.length - 1]) return 1
    let lo = 0
    let hi = zt.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (zt[mid] > z) lo = mid
      else hi = mid
    }
    const t = (z - zt[lo]) / (zt[hi] - zt[lo])
    return this.vTable[lo] + (this.vTable[hi] - this.vTable[lo]) * t
  }

  zOfV(v: number): number {
    const vt = this.vTable
    if (v <= 0) return this.zFront
    if (v >= 1) return this.zBack
    let lo = 0
    let hi = vt.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (vt[mid] < v) lo = mid
      else hi = mid
    }
    const t = (v - vt[lo]) / Math.max(1e-12, vt[hi] - vt[lo])
    return this.zTable[lo] + (this.zTable[hi] - this.zTable[lo]) * t
  }

  /** Surface point from parameter-space coordinates (u = theta, v). */
  evalUV(u: number, v: number): Vec3 {
    return this.point(this.zOfV(v), u)
  }

  // ----------------------------------------------------------- locators
  /** Theta on the left half (0..PI) of the base slice at z where y equals target. */
  sideLocate(z: number, y: number): number {
    const s = this.slice(z)
    if (y >= s.top) return 0
    if (y <= s.bot) return Math.PI
    let lo = 0
    let hi = Math.PI
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      const py = HeadModel.slicePoint(s, mid)[1]
      if (py > y) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }

  /** Theta on the upper-left quarter (0..PI/2) where x equals target. */
  topLocate(x: number, z: number): number {
    const s = this.slice(z)
    const xmax = HeadModel.slicePoint(s, Math.PI / 2)[0]
    if (x >= xmax) return Math.PI / 2
    let lo = 0
    let hi = Math.PI / 2
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      if (HeadModel.slicePoint(s, mid)[0] < x) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }

  /** Lower-left quarter (PI/2..PI) theta where x equals the target half width. */
  bottomLocate(x: number, z: number): number {
    const s = this.slice(z)
    const xmax = HeadModel.slicePoint(s, Math.PI / 2)[0]
    if (x >= xmax) return Math.PI / 2
    let lo = Math.PI / 2
    let hi = Math.PI
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      if (HeadModel.slicePoint(s, mid)[0] > x) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }

  /** Half width of the base slice at height y (0 when y is outside the slice). */
  private halfWidthAt(z: number, y: number): number {
    const s = this.slice(z)
    if (y >= s.top || y <= s.bot || s.hw <= 0) return 0
    const th = this.sideLocate(z, y)
    return HeadModel.slicePoint(s, th)[0]
  }

  /**
   * Front-most base surface point whose front-view projection is (x, y).
   * Falls back to the closest silhouette point when (x, y) misses the head.
   */
  frontLocate(x: number, y: number): SurfaceParam {
    const ax = Math.abs(x)
    const steps = 260
    let prevZ = this.zFront
    let prevG = -ax
    let best = { z: this.zFront, g: -Infinity }
    for (let i = 1; i <= steps; i++) {
      const z = lerp(this.zFront, this.zBack, i / steps)
      const g = this.halfWidthAt(z, y) - ax
      if (g > best.g) best = { z, g }
      if (g >= 0 && prevG < 0) {
        let lo = prevZ
        let hi = z
        for (let k = 0; k < 40; k++) {
          const mid = (lo + hi) / 2
          if (this.halfWidthAt(mid, y) - ax >= 0) hi = mid
          else lo = mid
        }
        const zz = hi
        return { z: zz, theta: Math.sign(x || 1) * this.sideLocate(zz, y) }
      }
      prevZ = z
      prevG = g
    }
    // Missed: put it on the silhouette at the best z.
    const s = this.slice(best.z)
    const yy = clamp(y, s.bot + 1, s.top - 1)
    return { z: best.z, theta: Math.sign(x || 1) * this.sideLocate(best.z, yy) }
  }

  /**
   * Closest final-surface parameters to a 3D point (Gauss-Newton, warm start).
   */
  project(target: Vec3, guess: SurfaceParam, iterations = 8): SurfaceParam {
    let z = guess.z
    let th = guess.theta
    for (let it = 0; it < iterations; it++) {
      const p0 = this.point(z, th)
      const hz = z - this.zBack > 2 ? -0.5 : 0.5
      const Fz = scale(sub(this.point(z + hz, th), p0), 1 / hz)
      const Ft = scale(sub(this.point(z, th + 0.004), p0), 1 / 0.004)
      const r = sub(target, p0)
      const a = dot(Fz, Fz)
      const b = dot(Fz, Ft)
      const d = dot(Ft, Ft)
      const e = dot(Fz, r)
      const f = dot(Ft, r)
      const det = a * d - b * b
      if (Math.abs(det) < 1e-12) break
      let dzz = (e * d - b * f) / det
      let dth = (a * f - b * e) / det
      // Damp large steps
      const stepLen = Math.hypot(dzz, dth * 100)
      if (stepLen > 40) {
        dzz *= 40 / stepLen
        dth *= 40 / stepLen
      }
      z = clamp(z + dzz, this.zBack + 0.01, this.zFront - 0.01)
      th = th + dth
      if (Math.abs(dzz) < 1e-3 && Math.abs(dth) < 1e-5) break
    }
    return { z, theta: th }
  }

  /** Tangent frame at a surface point: e1 roughly horizontal (toward +X), e2 roughly up. */
  tangentFrame(param: SurfaceParam): { center: Vec3; normal: Vec3; e1: Vec3; e2: Vec3 } {
    const center = this.point(param.z, param.theta)
    const n = this.normal(param.z, param.theta)
    const up: Vec3 = [0, 1, 0]
    const e2 = normalize(sub(up, scale(n, dot(up, n))), [0, 0, -1])
    let e1 = normalize(cross(e2, n), [1, 0, 0])
    if (e1[0] < 0 || (Math.abs(e1[0]) < 1e-6 && e1[2] < 0)) e1 = scale(e1, -1)
    return { center, normal: n, e1, e2 }
  }

  private computeEyeFrame(param: SurfaceParam): EyeFrame {
    const p = this.p
    const fr = this.tangentFrame(param)
    const center = fr.center
    const n = fr.normal
    let e1 = fr.e1
    let e2 = fr.e2
    const t = p.eyeTilt * DEG
    const r1 = add(scale(e1, Math.cos(t)), scale(e2, Math.sin(t)))
    e2 = add(scale(e1, -Math.sin(t)), scale(e2, Math.cos(t)))
    e1 = r1
    return { center, normal: n, e1, e2, a: p.eyeSize / 2, b: (p.eyeSize * p.eyeAspect) / 2, param }
  }

  /** Unit eye-shape outline point for angle t (x along e1, y along e2). */
  eyeShape(t: number): [number, number] {
    const s = Math.sin(t)
    const almond = this.p.eyeAlmond * 0.9
    return [Math.cos(t), s * Math.pow(Math.abs(s), almond)]
  }

  /** Find where the muzzle top line meets the forehead. */
  private findStop(): number {
    const steps = 200
    let lastMuzzleZ = this.zFace
    for (let i = 0; i <= steps; i++) {
      const z = lerp(this.zFront - 5, this.zFace - 0.4 * this.C, i / steps)
      const g = this.cranG(z)
      const mz = this.muzzle(z)
      if (!mz) break
      const cT = g > 0 ? this.B * g : -1e4
      if (cT > mz.top + this.blendK * 0.15) {
        return z
      }
      lastMuzzleZ = z
    }
    return lastMuzzleZ
  }

  // ----------------------------------------------------- derived info
  /** Height/width/length of the finished shell (mm). */
  dimensions(): { width: number; height: number; length: number } {
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (let i = 0; i <= 80; i++) {
      const z = lerp(this.zFront, this.zBack, i / 80)
      for (let k = 0; k < 48; k++) {
        const q = this.point(z, -Math.PI + (2 * Math.PI * k) / 48)
        minX = Math.min(minX, q[0])
        maxX = Math.max(maxX, q[0])
        minY = Math.min(minY, q[1])
        maxY = Math.max(maxY, q[1])
      }
    }
    return { width: maxX - minX, height: maxY - minY, length: this.zFront - this.zBack }
  }

  /** Approximate dimensions of the wearer's head, from circumference. */
  wearerHead(): { center: Vec3; radii: Vec3 } {
    const p = this.p
    const W = p.wearerCircumference / 3.5452
    const L = 1.25 * W
    const H = 1.45 * W
    const clearance = p.foamThickness + 14
    const cy = this.B - clearance - H / 2 + p.wearerOffsetY
    const cz = this.zBack + clearance + L / 2 + p.wearerOffsetZ
    return { center: [0, cy, cz], radii: [W / 2, H / 2, L / 2] }
  }
}
