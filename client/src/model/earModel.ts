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
export class EarModel {
  readonly H: number
  readonly W: number
  private readonly point: number
  private readonly cup: number
  private readonly thick: number

  readonly p: HeadParams

  constructor(p: HeadParams) {
    this.p = p
    this.H = p.earHeight
    this.W = p.earWidth
    this.point = p.earPointiness
    this.cup = p.earCup
    this.thick = 6 + 0.13 * p.earWidth
  }

  halfWidth(s: number): number {
    const t = clamp(s, 0, 1)
    const round = Math.sqrt(Math.max(0, 1 - t * t)) * (1 + 0.12 * Math.sin(Math.PI * t))
    const pointy = (1 - t) * (1 + 0.75 * t * (1 - t))
    return (this.W / 2) * lerp(round, pointy, this.point)
  }

  private depth(s: number): number {
    return this.cup * this.W * 0.34 * Math.pow(Math.max(0, 1 - s), 0.75)
  }

  private thickness(s: number): number {
    return this.thick * Math.pow(Math.max(0, 1 - s), 0.5)
  }

  inner(w: number, s: number): Vec3 {
    const hw = this.halfWidth(s)
    return [hw * w, this.H * s, -this.depth(s) * (1 - w * w) - this.curl(s)]
  }

  outer(w: number, s: number): Vec3 {
    const hw = this.halfWidth(s)
    const r = Math.sqrt(Math.max(0, 1 - w * w))
    return [hw * w, this.H * s, -this.depth(s) * (1 - w * w) - this.thickness(s) * r - this.curl(s)]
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
    const sink = this.thick * 0.6 + 4
    // Push the base slightly into the head along the surface normal so it sits flush.
    const base = add(anchor, scale(normalize(n), -sink * 0.5))
    return (q: Vec3) => {
      let v: Vec3 = q
      v = rotateAround(v, [0, 1, 0], yaw)
      v = rotateAround(v, [1, 0, 0], -back)
      v = rotateAround(v, [0, 0, 1], -out)
      return add(base, v)
    }
  }
}
