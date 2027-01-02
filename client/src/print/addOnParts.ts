import type { Vec3 } from '../geometry/vec'
import type { AddOn } from '../model/addOns'
import type { HeadBase } from '../model/headBase'
import { meshPolygon } from '../pattern/meshPiece'
import { orientOutward, type Solid } from './solid'

// Printable add-ons: each detail added on top of the base as a solid of its own, between the
// base's surface (its underside, curved to sit on the base) and the surface under the fur.

const TAU = 2 * Math.PI
const wrap = (u: number) => ((((u + Math.PI) % TAU) + TAU) % TAU) - Math.PI

export interface AddOnSolid {
  /** In place on the head (the left one of a mirrored pair). */
  world: Solid
  /** Lying with its underside down, for printing. */
  print: Solid
}

/**
 * The solid of one add-on: `base` is the head without what is added on top, `top` the head with
 * it. Null when its outline cannot be meshed.
 */
export function addOnSolid(base: HeadBase, top: HeadBase, addOn: AddOn, edge = 2.2): AddOnSolid | null {
  let pm
  try {
    pm = meshPolygon({ eval: (u, v) => base.evalUV(wrap(u), v), orientation: 1 }, addOn.outline, { boundary: edge, interior: edge * 1.4 })
  } catch {
    return null
  }
  const n = pm.param.length
  if (n < 3 || !pm.mesh.triangles.length) return null
  const positions: number[] = []
  for (const [u, v] of pm.param) positions.push(...top.evalUV(wrap(u), v))
  for (const [u, v] of pm.param) positions.push(...base.evalUV(wrap(u), v))
  const indices: number[] = []
  const directed = new Set<number>()
  for (const [i, j, k] of pm.mesh.triangles) {
    indices.push(i, j, k, n + i, n + k, n + j)
    directed.add(i * n + j).add(j * n + k).add(k * n + i)
  }
  // A wall round every edge of the outline, joining the top to the underside.
  for (const ring of pm.rings) {
    for (let r = 0; r < ring.length; r++) {
      let a = ring[r]
      let b = ring[(r + 1) % ring.length]
      if (a === b) continue
      if (!directed.has(a * n + b)) [a, b] = [b, a]
      indices.push(a, n + a, n + b, a, n + b, b)
    }
  }
  const world = orientOutward({ positions, indices })
  // Lying down: the mean direction from the underside to the top points up.
  const up: Vec3 = [0, 0, 0]
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) up[c] += positions[3 * i + c] - positions[3 * (n + i) + c]
  const len = Math.hypot(up[0], up[1], up[2]) || 1
  const z: Vec3 = [up[0] / len, up[1] / len, up[2] / len]
  const ref: Vec3 = Math.abs(z[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]
  const x: Vec3 = [ref[1] * z[2] - ref[2] * z[1], ref[2] * z[0] - ref[0] * z[2], ref[0] * z[1] - ref[1] * z[0]]
  const xl = Math.hypot(x[0], x[1], x[2])
  for (let c = 0; c < 3; c++) x[c] /= xl
  const y: Vec3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]]
  const flat: number[] = []
  for (let i = 0; i < world.positions.length; i += 3) {
    const p: Vec3 = [world.positions[i], world.positions[i + 1], world.positions[i + 2]]
    flat.push(p[0] * x[0] + p[1] * x[1] + p[2] * x[2], p[0] * y[0] + p[1] * y[1] + p[2] * y[2], p[0] * z[0] + p[1] * z[1] + p[2] * z[2])
  }
  return { world, print: { positions: flat, indices: world.indices } }
}
