import type { HeadBase } from './headBase'
import { buildEyeRing } from './regions'

/**
 * Can a head be built as it is? Random variation keeps to heads that pass: a slider set to an
 * extreme, or several at once, can fold the surface through itself (a muzzle pushed back into
 * the face, a jaw up through the muzzle) or run the two eye openings into each other.
 */
export type ShapeProblem = 'folds' | 'eyes'

export interface ShapeCheck {
  ok: boolean
  problems: ShapeProblem[]
  /** Pairs of triangles of the outside surface that cross each other (counted up to a limit). */
  crossings: number
  /** Narrowest the foam between the two eye openings gets, seen from the front (mm). */
  bridge: number
}

/** The two eye openings must leave at least this much foam between them (mm, front view): lining up the eyes keeps to it too. */
export const MIN_EYE_BRIDGE = 20

/** Mesh used for the check: fine enough to catch a fold a few millimetres deep, coarse enough to be quick. */
const NU = 96
const NV = 80
/** Counting stops here: one crossing already fails the check. */
const CROSSING_LIMIT = 64

/**
 * Crossings of a closed grid surface (rows from pole to pole, `nu` points round each row, the
 * first and last rows each one point): pairs of triangles that share no corner and pass through
 * each other. Counting stops at `limit`.
 */
export function gridCrossings(rows: Float64Array[], nu: number, limit = CROSSING_LIMIT): number {
  const nv = rows.length - 1
  // Corners: the poles once each, then nu per inner row.
  const nVert = 2 + (nv - 1) * nu
  const P = new Float64Array(nVert * 3)
  const id = (j: number, i: number) => (j === 0 ? 0 : j === nv ? nVert - 1 : 1 + (j - 1) * nu + (i % nu))
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i < (j === 0 || j === nv ? 1 : nu); i++) {
      const k = id(j, i) * 3
      P[k] = rows[j][i * 3]
      P[k + 1] = rows[j][i * 3 + 1]
      P[k + 2] = rows[j][i * 3 + 2]
    }
  // Triangles: two per quad, less the ones that collapse at the poles.
  const tri: number[] = []
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = id(j, i)
      const b = id(j, i + 1)
      const c = id(j + 1, i)
      const d = id(j + 1, i + 1)
      if (a !== b) tri.push(a, b, d)
      if (c !== d) tri.push(a, d, c)
    }
  const nTri = tri.length / 3
  const box = new Float64Array(nTri * 6)
  for (let t = 0; t < nTri; t++) {
    for (let ax = 0; ax < 3; ax++) {
      const a = P[tri[t * 3] * 3 + ax]
      const b = P[tri[t * 3 + 1] * 3 + ax]
      const c = P[tri[t * 3 + 2] * 3 + ax]
      box[t * 6 + ax] = Math.min(a, b, c)
      box[t * 6 + 3 + ax] = Math.max(a, b, c)
    }
  }
  // Broad phase: a uniform grid of cells.
  const CELL = 12
  const key = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512)
  const grid = new Map<number, number[]>()
  for (let t = 0; t < nTri; t++) {
    const x0 = Math.floor(box[t * 6] / CELL)
    const x1 = Math.floor(box[t * 6 + 3] / CELL)
    const y0 = Math.floor(box[t * 6 + 1] / CELL)
    const y1 = Math.floor(box[t * 6 + 4] / CELL)
    const z0 = Math.floor(box[t * 6 + 2] / CELL)
    const z1 = Math.floor(box[t * 6 + 5] / CELL)
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const k = key(x, y, z)
          const cell = grid.get(k)
          if (cell) cell.push(t)
          else grid.set(k, [t])
        }
  }
  const stamp = new Int32Array(nTri).fill(-1)
  let count = 0
  for (let t = 0; t < nTri && count < limit; t++) {
    const x0 = Math.floor(box[t * 6] / CELL)
    const x1 = Math.floor(box[t * 6 + 3] / CELL)
    const y0 = Math.floor(box[t * 6 + 1] / CELL)
    const y1 = Math.floor(box[t * 6 + 4] / CELL)
    const z0 = Math.floor(box[t * 6 + 2] / CELL)
    const z1 = Math.floor(box[t * 6 + 5] / CELL)
    const ta = tri[t * 3]
    const tb = tri[t * 3 + 1]
    const tc = tri[t * 3 + 2]
    for (let x = x0; x <= x1; x++)
      for (let y = y0; y <= y1; y++)
        for (let z = z0; z <= z1; z++) {
          const cell = grid.get(key(x, y, z))
          if (!cell) continue
          for (const u of cell) {
            if (u <= t || stamp[u] === t) continue
            stamp[u] = t
            const ua = tri[u * 3]
            const ub = tri[u * 3 + 1]
            const uc = tri[u * 3 + 2]
            // Neighbours (a shared corner) meet by construction.
            if (ua === ta || ua === tb || ua === tc || ub === ta || ub === tb || ub === tc || uc === ta || uc === tb || uc === tc) continue
            if (
              box[t * 6] > box[u * 6 + 3] ||
              box[u * 6] > box[t * 6 + 3] ||
              box[t * 6 + 1] > box[u * 6 + 4] ||
              box[u * 6 + 1] > box[t * 6 + 4] ||
              box[t * 6 + 2] > box[u * 6 + 5] ||
              box[u * 6 + 2] > box[t * 6 + 5]
            )
              continue
            if (trianglesCross(P, ta, tb, tc, ua, ub, uc)) count++
          }
        }
  }
  return count
}

/** Do two triangles (corner indices into P) pass through each other: does an edge of either pierce the other? */
function trianglesCross(P: Float64Array, a: number, b: number, c: number, d: number, e: number, f: number): boolean {
  return (
    segmentHits(P, a, b, d, e, f) ||
    segmentHits(P, b, c, d, e, f) ||
    segmentHits(P, c, a, d, e, f) ||
    segmentHits(P, d, e, a, b, c) ||
    segmentHits(P, e, f, a, b, c) ||
    segmentHits(P, f, d, a, b, c)
  )
}

/** Does the segment p-q pass through the triangle a-b-c (Möller–Trumbore, strictly between p and q)? */
function segmentHits(P: Float64Array, p: number, q: number, a: number, b: number, c: number): boolean {
  const px = P[p * 3]
  const py = P[p * 3 + 1]
  const pz = P[p * 3 + 2]
  const dx = P[q * 3] - px
  const dy = P[q * 3 + 1] - py
  const dz = P[q * 3 + 2] - pz
  const ax = P[a * 3]
  const ay = P[a * 3 + 1]
  const az = P[a * 3 + 2]
  const e1x = P[b * 3] - ax
  const e1y = P[b * 3 + 1] - ay
  const e1z = P[b * 3 + 2] - az
  const e2x = P[c * 3] - ax
  const e2y = P[c * 3 + 1] - ay
  const e2z = P[c * 3 + 2] - az
  const hx = dy * e2z - dz * e2y
  const hy = dz * e2x - dx * e2z
  const hz = dx * e2y - dy * e2x
  const det = e1x * hx + e1y * hy + e1z * hz
  if (Math.abs(det) < 1e-12) return false
  const inv = 1 / det
  const sx = px - ax
  const sy = py - ay
  const sz = pz - az
  const u = inv * (sx * hx + sy * hy + sz * hz)
  if (u < 0 || u > 1) return false
  const qx = sy * e1z - sz * e1y
  const qy = sz * e1x - sx * e1z
  const qz = sx * e1y - sy * e1x
  const v = inv * (dx * qx + dy * qy + dz * qz)
  if (v < 0 || u + v > 1) return false
  const t = inv * (e2x * qx + e2y * qy + e2z * qz)
  return t > 0 && t < 1
}

/** The outside surface on the check's grid, one row of points per ring from the front pole to the back. */
function surfaceRows(model: HeadBase, nu = NU, nv = NV): Float64Array[] {
  const thetas = new Float64Array(nu)
  for (let i = 0; i < nu; i++) thetas[i] = -Math.PI + (2 * Math.PI * i) / nu
  const out = new Float32Array(nu * 3)
  const rows: Float64Array[] = []
  for (let j = 0; j <= nv; j++) {
    model.ring(model.zOfV(j / nv), thetas, out, 0)
    rows.push(Float64Array.from(out))
  }
  return rows
}

/** Narrowest gap between the eye openings, seen from the front (mm): twice the inner corner's distance from the middle. */
export function eyeBridge(model: HeadBase): number {
  let x = Infinity
  for (const [u, v] of buildEyeRing(model)) x = Math.min(x, model.evalUV(u, v)[0])
  return 2 * x
}

/** Checks a built head (see `ShapeCheck`). */
/** Crossings of the head's outside surface (see `gridCrossings`): 0 when it does not fold through itself. */
export function foldCount(model: HeadBase, limit = CROSSING_LIMIT): number {
  return gridCrossings(surfaceRows(model), NU, limit)
}

export function checkShape(model: HeadBase): ShapeCheck {
  const crossings = foldCount(model)
  const bridge = eyeBridge(model)
  const problems: ShapeProblem[] = []
  if (crossings > 0) problems.push('folds')
  if (!(bridge >= MIN_EYE_BRIDGE)) problems.push('eyes')
  return { ok: problems.length === 0, problems, crossings, bridge }
}
