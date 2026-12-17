import type { Polygon, Ring } from 'polygon-clipping'
import type { HeadModel } from './headModel'
import { DEG, lerp, smoothstep } from '../geometry/vec'

/**
 * Paths and small polygon helpers in the head's parameter space
 * (u = theta, v = arc length along the head), shared by the panel layout and
 * the fur seams.
 */

export class PathBuilder {
  pts: [number, number][] = []
  private model: HeadModel
  constructor(model: HeadModel) {
    this.model = model
  }

  private push(theta: number, z: number) {
    const v = this.model.vOfZ(z)
    const last = this.pts[this.pts.length - 1]
    if (last && Math.abs(last[0] - theta) < 1e-9 && Math.abs(last[1] - v) < 1e-9) return
    this.pts.push([theta, v])
  }

  /** Follow theta = f(z) from z0 to z1, evenly in arc length. */
  alongZ(f: (z: number) => number, z0: number, z1: number, spacing = 3): this {
    const m = this.model
    const v0 = m.vOfZ(z0)
    const v1 = m.vOfZ(z1)
    const n = Math.max(2, Math.ceil((Math.abs(v1 - v0) * m.meridianLength) / spacing))
    for (let i = 0; i <= n; i++) {
      const z = m.zOfV(lerp(v0, v1, i / n))
      this.push(f(z), z)
    }
    return this
  }

  /** Follow z = const from theta0 to theta1. */
  alongTheta(z: number, t0: number, t1: number, step = 0.025): this {
    const n = Math.max(2, Math.ceil(Math.abs(t1 - t0) / step))
    for (let i = 0; i <= n; i++) this.push(lerp(t0, t1, i / n), z)
    return this
  }

  /** Straight line in (theta, z). */
  line(t0: number, z0: number, t1: number, z1: number, n = 40): this {
    for (let i = 0; i <= n; i++) this.push(lerp(t0, t1, i / n), lerp(z0, z1, i / n))
    return this
  }

  curve(f: (t: number) => [number, number], n = 40): this {
    for (let i = 0; i <= n; i++) {
      const [th, z] = f(i / n)
      this.push(th, z)
    }
    return this
  }

  /** Through surface parameters, in order. */
  through(params: readonly { theta: number; z: number }[]): this {
    for (const q of params) this.push(q.theta, q.z)
    return this
  }

  ring(): Ring {
    const r = this.pts.slice()
    const a = r[0]
    const b = r[r.length - 1]
    if (Math.abs(a[0] - b[0]) > 1e-9 || Math.abs(a[1] - b[1]) > 1e-9) r.push([a[0], a[1]])
    return r
  }
}

export function mirrorRing(r: Ring): Ring {
  return r.map(([u, v]) => [-u, v] as [number, number]).reverse()
}

export function mirrorPoly(p: Polygon): Polygon {
  return p.map(mirrorRing)
}

export function ringArea(r: Ring): number {
  let a = 0
  for (let i = 0; i < r.length - 1; i++) a += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]
  return a / 2
}

export function pointInRing(x: number, y: number, r: Ring): boolean {
  let inside = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const xi = r[i][0]
    const yi = r[i][1]
    const xj = r[j][0]
    const yj = r[j][1]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export function pointInPoly(x: number, y: number, poly: Polygon): boolean {
  if (!pointInRing(x, y, poly[0])) return false
  for (let i = 1; i < poly.length; i++) if (pointInRing(x, y, poly[i])) return false
  return true
}

/** The seam key's measurements turned into the curves the built-in panels use. */
export interface SeamKeyLike {
  thetaMuzzleTop: number
  thetaMouth: number
  thetaEyeLine: number
  zSide: number
  zStopSeam: number
  thetaTopAtStop: number
}

export function panelGeometry(model: HeadModel, key: SeamKeyLike) {
  const zS = key.zStopSeam
  const zMC = model.zSeamCorner
  const { thetaMuzzleTop: tMT, thetaMouth: tMo, thetaEyeLine: tEL } = key
  const tTS = Math.min(22 * DEG, key.thetaTopAtStop)
  /** Half-width of the head top strip at depth z. */
  const tts = (z: number) => tTS + (key.thetaTopAtStop - tTS) * smoothstep(zS - 0.45 * model.C, zS, z)
  /** The seam behind the muzzle, from the stop (t = 0) down to the mouth line (t = 1), as (theta, z). */
  const seam = (t: number): [number, number] => [lerp(tMT, tMo, t), lerp(zS, zMC, Math.pow(t, 0.9))]
  const tELs = (tEL - tMT) / (tMo - tMT)
  const zSeamEL = seam(tELs)[1]
  return { tts, seam, tELs, zSeamEL }
}
