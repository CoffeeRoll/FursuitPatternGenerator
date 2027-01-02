import type { Vec3 } from '../geometry/vec'
import type { AddOn } from '../model/addOns'
import type { HeadBase } from '../model/headBase'
import { meshPolygon, type PieceMesh } from '../pattern/meshPiece'
import { orientOutward, type Solid } from './solid'

// Printable add-ons: each detail added on top of the base as a solid of its own, between the
// base's surface (its underside, curved to sit on the base) and the surface under the fur.

const TAU = 2 * Math.PI
const wrap = (u: number) => ((((u + Math.PI) % TAU) + TAU) % TAU) - Math.PI

/** Whether a mesh's open edges are exactly its rings' edges. */
function endsOnRings(m: PieceMesh): boolean {
  const n = m.param.length
  const uses = new Map<number, number>()
  const key = (a: number, b: number) => (a < b ? a * n + b : b * n + a)
  for (const [i, j, k] of m.mesh.triangles) for (const e of [key(i, j), key(j, k), key(k, i)]) uses.set(e, (uses.get(e) ?? 0) + 1)
  let open = 0
  for (const c of uses.values()) {
    if (c > 2) return false
    if (c === 1) open++
  }
  let onRings = 0
  for (const ring of m.rings) {
    for (let r = 0; r < ring.length; r++) {
      if (uses.get(key(ring[r], ring[(r + 1) % ring.length])) !== 1) return false
      onRings++
    }
  }
  return onRings === open
}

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
  // The outline meshed: at another edge length when the mesh does not end on the outline (its
  // walls would then leave gaps).
  let pm: PieceMesh | null = null
  for (const scale of [1, 1.3, 0.8, 1.7]) {
    try {
      const m = meshPolygon({ eval: (u, v) => base.evalUV(wrap(u), v), orientation: 1 }, addOn.outline, { boundary: edge * scale, interior: edge * scale * 1.4 })
      if (m.param.length >= 3 && m.mesh.triangles.length && endsOnRings(m)) {
        pm = m
        break
      }
    } catch {
      // try the next size
    }
  }
  if (!pm) return null
  const n = pm.param.length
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
