import type { Vec3 } from '../geometry/vec'
import { shapeOutline, type DetailShape } from './details'
import type { HeadBase } from './headBase'
import { pointInRing } from './paramPath'

// Where a new detail shape starts on the head: on the base, clear of the eye opening, of a mask's
// hood and of the shapes already there.

type Form = Pick<DetailShape, 'length' | 'width' | 'height' | 'sharp' | 'angle'>
type Ring = [number, number][]

const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Room (mm) a new shape keeps from the edge of a mask's shell. */
const EDGE_ROOM = 6

/**
 * The place for a new shape, as (u, v) on the left half of the head: the free place nearest to
 * where the `nth` shape is wanted (the brow, the cheek, the forehead, the jowl, in turn). Null
 * when the head has no plain surface to measure on, or no free place.
 */
export function newShapeSpot(model: HeadBase, eye: Ring, form: Form, others: readonly DetailShape[], nth = others.length): [number, number] | null {
  if (!model.plainAt) return null
  const at = (u: number, v: number) => model.plainAt!(u, v)
  const surface = { at }
  let u0 = Infinity
  let u1 = -Infinity
  let v0 = Infinity
  let v1 = -Infinity
  for (const [u, v] of eye) {
    u0 = Math.min(u0, u)
    u1 = Math.max(u1, u)
    v0 = Math.min(v0, v)
    v1 = Math.max(v1, v)
  }
  if (!(u1 > u0)) return null
  const uc = (u0 + u1) / 2
  const vc = (v0 + v1) / 2
  const wanted: [number, number][] = [
    [uc, v1 + 0.09],
    [u1 + 0.5, vc + 0.06],
    [0.3, v1 + 0.17],
    [u1 + 0.65, v0 + 0.03],
  ]
  const [wu, wv] = wanted[nth % wanted.length]
  const want = at(wu, wv)
  const taken = others.map((s) => ({ x: at(Math.abs(s.u), s.v), r: Math.max(s.length, s.width) }))
  const size = Math.max(form.length, form.width)
  const spots: { u: number; v: number; d: number }[] = []
  for (let u = 0.2; u <= 2.6; u += 0.1) for (let v = 0.1; v <= 0.7; v += 0.03) spots.push({ u, v, d: dist(at(u, v), want) })
  spots.sort((a, b) => a.d - b.d)
  for (const { u, v } of spots) {
    const x = at(u, v)
    if (taken.some((t) => dist(t.x, x) < 0.7 * (t.r + size))) continue
    const ring = [[u, v] as [number, number], ...shapeOutline(surface, { id: '', name: '', layer: 'base', u, v, mirror: true, ...form }, 16, 1.1)]
    const free = ring.every(([a, b]) => {
      // Within the left half, off the eye and (on a mask) on the shell.
      if (a < 0.05 || a > Math.PI - 0.05 || b < 0.04 || b > 0.96) return false
      if (pointInRing(a, b, eye)) return false
      return !model.shellEdge || model.shellEdge.behind(at(a, b)) < -EDGE_ROOM
    })
    if (free) return [Math.round(u * 1000) / 1000, Math.round(v * 1000) / 1000]
  }
  return null
}
