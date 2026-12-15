import type { HeadModel } from './headModel'
import { type Vec3, add, dot, scale } from '../geometry/vec'

/**
 * Follow-me eyes as they are usually built: a 3D printed socket (a short tube) sits in the eye
 * opening, and a flat eye (printed artwork on a thin plate) is glued to the back of it. The eye
 * sits `followMeDepth` mm behind the opening; the rim of the tube hides more or less of it as the
 * viewer moves, which makes the pupil seem to follow them. The deeper, the stronger the effect.
 *
 * Distances across the eye ("rho") are measured from the edge of the eye opening, outward
 * positive. Heights ("z") are along the eye's normal from the eye's centre point.
 */
export const SOCKET = {
  /** Air between the tube and the edge of the eye opening. */
  clearance: 0.6,
  /** Tube wall. */
  tube: 1.6,
  /** How far the end wall reaches in past the tube: the eye plate is glued to it. */
  ledge: 1.5,
  /** End wall thickness. */
  endWall: 1.2,
  /** Flat eye plate thickness. */
  plate: 1.2,
  /** Flange that is glued to the inside of the head, thickness and reach. */
  flange: 2,
  flangeReach: 6,
} as const

/** Outer face of the tube (it passes through the eye opening). */
export const RHO_TUBE = -SOCKET.clearance
/** Inner face of the tube: the wall seen around the eye. */
export const RHO_WALL = RHO_TUBE - SOCKET.tube
/** Edge of the hole in the end wall: how much of the flat eye shows. */
export const RHO_HOLE = RHO_WALL - SOCKET.ledge
/** Outline of the flat eye plate, glued over the back of the end wall. */
export const RHO_PLATE = RHO_TUBE - 0.3

/** Number of samples around the eye outline. */
export const SOCKET_SEGMENTS = 96

/**
 * Point of the eye outline offset by rho (mm), in the eye's frame (x along e1, y along e2).
 * The outline is scaled about the centre, which is close to a true offset for these shapes.
 */
export function eyeOutlineXY(model: HeadModel, t: number, rho: number): [number, number] {
  const e = model.eye
  const s = 1 + rho / Math.min(e.a, e.b)
  const [X, Y] = model.eyeShape(t)
  return [e.a * s * X, e.b * s * Y]
}

/** Eye-frame point to world space. */
export function eyeFrameToWorld(model: HeadModel, x: number, y: number, z: number): Vec3 {
  const e = model.eye
  return add(add(add(e.center, scale(e.e1, x)), scale(e.e2, y)), scale(e.normal, z))
}

/**
 * Height above the eye plane where a line along the eye's axis meets the head surface coming
 * from inside the head, and how steeply the surface meets that line (cosine). With big eyes
 * under a heavy brow the surface can overhang the eye plane, so this is a ray cast, not a
 * projection.
 */
export function eyeSurfaceHeight(model: HeadModel, x: number, y: number): { h: number; cos: number } {
  const e = model.eye
  const at = (t: number) => eyeFrameToWorld(model, x, y, t)
  let t0 = -40
  let f0 = model.radialOffset(at(t0))
  let t1 = t0
  for (let step = 0.75; t1 < 60; ) {
    t1 = t0 + step
    const f1 = model.radialOffset(at(t1))
    if (f0 < 0 && f1 >= 0) break
    t0 = t1
    f0 = f1
  }
  for (let it = 0; it < 24; it++) {
    const tm = (t0 + t1) / 2
    if (model.radialOffset(at(tm)) < 0) t0 = tm
    else t1 = tm
  }
  const h = (t0 + t1) / 2
  const hit = model.paramOf(at(h))
  const n = model.normal(hit.z, hit.theta)
  return { h, cos: Math.max(0.5, Math.abs(dot(n, e.normal))) }
}

export interface FollowMeEye {
  /** Height of the flat eye's face (eye frame z): `depth` below the shallowest point of the rim. */
  zEye: number
  /** Surface height where the tube's inner wall meets the head, per outline sample. */
  rim: Float64Array
}

/** Where the flat eye of a follow-me eye sits for this head. */
export function followMeEye(model: HeadModel, depth = model.p.followMeDepth): FollowMeEye {
  const rim = new Float64Array(SOCKET_SEGMENTS)
  let top = Infinity
  for (let i = 0; i < SOCKET_SEGMENTS; i++) {
    const [x, y] = eyeOutlineXY(model, (2 * Math.PI * i) / SOCKET_SEGMENTS, RHO_WALL)
    rim[i] = eyeSurfaceHeight(model, x, y).h
    top = Math.min(top, rim[i])
  }
  return { zEye: top - depth, rim }
}
