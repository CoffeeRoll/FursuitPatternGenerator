import type { HeadParams } from './params'
import type { HeadModel } from './headModel'
import { type Vec3, DEG, add, clamp, lerp, normalize, rotateAround, scale } from '../geometry/vec'

/**
 * A cupped ear shell in its own local frame (left ear):
 *   X across the ear, Y up from the base (0) to the tip (height), Z forward.
 * Parameters: w in [-1, 1] across, s in [0, 1] base to tip.
 * The inner (front) surface is the cup, the outer (back) surface bulges
 * backwards; they meet along the rim (w = +-1) and at the tip.
 */
/** Base-fit table resolution across the ear, and how far up the ear (fraction of height) it fades out. */
const FIT_N = 48
const FIT_FADE = 0.45

/** Every parameter an EarModel reads: an ear's whole shape and angles (each ear has its own set). */
export const EAR_MODEL_KEYS = [
  'earHeight',
  'earWidth',
  'earPointiness',
  'earCup',
  'earTipLean',
  'earInnerCurve',
  'earOuterCurve',
  'earInnerPeak',
  'earOuterPeak',
  'earNotch',
  'earNotchAt',
  'earTiltOut',
  'earTiltBack',
  'earRotation',
] as const satisfies readonly (keyof HeadParams)[]

/** Outline values the ear editor's handles set (with the height), listed under its "Exact values". */
export const EAR_HANDLE_KEYS = ['earTipLean', 'earInnerCurve', 'earOuterCurve', 'earInnerPeak', 'earOuterPeak', 'earNotch', 'earNotchAt'] as const

/** How much an edge's curve applies at height s: 0 at the base and the tip, 1 at `peak`. */
export function edgeBow(s: number, peak: number): number {
  const t = s < peak ? s / peak : (1 - s) / (1 - peak)
  return Math.sin((Math.PI / 2) * clamp(t, 0, 1)) ** 2
}

/** Half the height of a notch (mm along the ear). */
export const NOTCH_HALF = 11

/** How deep a notch cuts at height s (1 at its centre, a V-shaped nick 2 × NOTCH_HALF mm tall). */
export function notchDip(s: number, at: number, height: number): number {
  const half = clamp(NOTCH_HALF / height, 0.04, 0.14)
  const d = Math.abs(s - at) / half
  return d >= 1 ? 0 : (1 - d) ** 1.6
}

export class EarModel {
  readonly H: number
  readonly W: number
  private readonly point: number
  private readonly cup: number
  private readonly thick: number

  readonly p: HeadParams

  /**
   * Base fit: for each of FIT_N + 1 positions across the ear, how far (mm, along the ear's
   * up axis) the bottom of the inner and outer surfaces moves to land on the head.
   */
  private fitInner: Float64Array | null = null
  private fitOuter: Float64Array | null = null

  constructor(p: HeadParams) {
    this.p = p
    this.H = p.earHeight
    this.W = p.earWidth
    this.point = p.earPointiness
    this.cup = p.earCup
    this.thick = 6 + 0.13 * p.earWidth
  }

  /** Half-width of the plain (symmetric) outline at height s, before the edge curves, lean and notch. */
  halfWidth(s: number): number {
    const t = clamp(s, 0, 1)
    const round = Math.sqrt(Math.max(0, 1 - t * t)) * (1 + 0.12 * Math.sin(Math.PI * t))
    const pointy = (1 - t) * (1 + 0.75 * t * (1 - t))
    return (this.W / 2) * lerp(round, pointy, this.point)
  }

  /**
   * The outline at height s: the centre line's sideways offset `x0` and the distance from it to
   * the inner edge (`inner`, toward the middle of the head, local −x) and the outer edge
   * (`outer`, local +x). The base (s = 0) is the plain outline, so the ear still sits on the
   * head the same way whatever the edges do.
   */
  edges(s: number): { x0: number; inner: number; outer: number } {
    const t = clamp(s, 0, 1)
    const p = this.p
    const base = this.halfWidth(t)
    let inner = base * (1 + p.earInnerCurve * edgeBow(t, p.earInnerPeak))
    let outer = base * (1 + p.earOuterCurve * edgeBow(t, p.earOuterPeak))
    if (p.earNotch !== 0) {
      const cut = 1 - Math.abs(p.earNotch) * notchDip(t, p.earNotchAt, this.H)
      if (p.earNotch > 0) outer *= cut
      else inner *= cut
    }
    return { x0: p.earTipLean * (this.W / 2) * t * t, inner, outer }
  }

  /**
   * The ear's outline seen from the front, flat (mm, local frame: base at y = 0, tip up, +x the
   * outer edge): up the outer edge from the base to the tip, then down the inner edge. Closed.
   */
  outline(n = 64): [number, number][] {
    const outer: [number, number][] = []
    const inner: [number, number][] = []
    for (let i = 0; i <= n; i++) {
      const s = i / n
      const e = this.edges(s)
      outer.push([e.x0 + e.outer, this.H * s])
      inner.push([e.x0 - e.inner, this.H * s])
    }
    return [...outer, ...inner.reverse().slice(1)]
  }

  /** Local x of the point a fraction w (−1 inner edge … 1 outer edge) across the ear at height s. */
  private across(w: number, s: number): number {
    const e = this.edges(s)
    return e.x0 + (w < 0 ? e.inner : e.outer) * w
  }

  private depth(s: number): number {
    return this.cup * this.W * 0.34 * Math.pow(Math.max(0, 1 - s), 0.75)
  }

  private thickness(s: number): number {
    return this.thick * Math.pow(Math.max(0, 1 - s), 0.5)
  }

  private rawInner(w: number, s: number): Vec3 {
    return [this.across(w, s), this.H * s, -this.depth(s) * (1 - w * w) - this.curl(s)]
  }

  private rawOuter(w: number, s: number): Vec3 {
    const r = Math.sqrt(Math.max(0, 1 - w * w))
    return [this.across(w, s), this.H * s, -this.depth(s) * (1 - w * w) - this.thickness(s) * r - this.curl(s)]
  }

  /** Inner (cupped, front) surface; s below 0 continues the base straight down into the head. */
  inner(w: number, s: number): Vec3 {
    const q = this.rawInner(w, Math.max(0, s))
    q[1] += this.H * Math.min(0, s) + this.lift(this.fitInner, w, s)
    return q
  }

  /** Outer (back) surface. */
  outer(w: number, s: number): Vec3 {
    const q = this.rawOuter(w, Math.max(0, s))
    q[1] += this.H * Math.min(0, s) + this.lift(this.fitOuter, w, s)
    return q
  }

  private lift(table: Float64Array | null, w: number, s: number): number {
    if (!table) return 0
    const f = s <= 0 ? 1 : s >= FIT_FADE ? 0 : (1 - s / FIT_FADE) ** 2
    if (f === 0) return 0
    const n = table.length - 1
    const x = ((clamp(w, -1, 1) + 1) / 2) * n
    const i = Math.min(n - 1, Math.floor(x))
    return lerp(table[i], table[i + 1], x - i) * f
  }

  /**
   * Shape the bottom of the ear to the head: each point of the base moves along the ear's
   * up axis until it is `inset` mm inside the head's surface (0 = exactly on it). The change
   * fades out over the lower part of the ear, so the base follows the head's curve with no
   * gap and no part of the ear above it sinking in. `finer`: that many times more positions
   * across the base (for an ear meshed on a finer grid, so that each base vertex is one).
   */
  fitTo(head: HeadModel, inset = 0, finer = 1): this {
    const N = FIT_N * finer
    const T = this.transform(head)
    const o = T([0, 0, 0])
    const u = T([0, 1, 0])
    const up: Vec3 = [u[0] - o[0], u[1] - o[1], u[2] - o[2]]
    const solve = (base: Vec3): number => {
      const g = (t: number) => head.radialOffset([base[0] + up[0] * t, base[1] + up[1] * t, base[2] + up[2] * t]) + inset
      let lo = -0.6 * this.H
      let hi = 0.4 * this.H
      if (g(lo) > 0) return lo
      if (g(hi) < 0) return hi
      for (let k = 0; k < 40; k++) {
        const mid = (lo + hi) / 2
        if (g(mid) < 0) lo = mid
        else hi = mid
      }
      return (lo + hi) / 2
    }
    const fit = (raw: (w: number, s: number) => Vec3) => {
      const t = new Float64Array(N + 1)
      for (let i = 0; i <= N; i++) t[i] = solve(T(raw(-1 + (2 * i) / N, 0)))
      return t
    }
    this.fitInner = fit((w, s) => this.rawInner(w, s))
    this.fitOuter = fit((w, s) => this.rawOuter(w, s))
    // Inner and outer meet at the rim; keep them meeting.
    for (const i of [0, N]) {
      const m = (this.fitInner[i] + this.fitOuter[i]) / 2
      this.fitInner[i] = m
      this.fitOuter[i] = m
    }
    return this
  }

  /** Slight backward curl of the upper ear. */
  private curl(s: number): number {
    return 0.06 * this.H * s * s
  }

  /** World transform for the left (+X) ear; mirror X for the right ear. */
  transform(head: HeadModel): (p: Vec3) => Vec3 {
    const p = this.p
    const anchor = head.ear.point
    const n = head.ear.normal
    // Rotate local axes: yaw (turn outward), tilt back, tilt outward.
    const yaw = p.earRotation * DEG
    const back = p.earTiltBack * DEG
    const out = p.earTiltOut * DEG
    // The ear stands on the head's surface; fitTo shapes its base to the head's curve.
    const base = add(anchor, scale(normalize(n), -1))
    return (q: Vec3) => {
      let v: Vec3 = q
      v = rotateAround(v, [0, 1, 0], yaw)
      v = rotateAround(v, [1, 0, 0], -back)
      v = rotateAround(v, [0, 0, 1], -out)
      return add(base, v)
    }
  }
}
