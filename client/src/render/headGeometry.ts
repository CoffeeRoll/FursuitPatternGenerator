import type { HeadModel } from '../model/headModel'

export interface MeshArrays {
  positions: Float32Array
  normals: Float32Array
  uvs: Float32Array
  indices: Uint32Array
  /** Optional per-vertex fur nap (unit vectors, zero = none), posed with the mesh. */
  flow?: Float32Array
}

/**
 * Where the rows of the head mesh lie along v (0 at the nose .. 1 at the back of the head).
 *
 * The front of the muzzle carries the nose's edge and the lip's curves, which evenly spaced rows
 * (3 to 4 mm apart) turn into steps: there the rows lie twice as close together. Back past the
 * mouth corners they are spaced as evenly spaced rows would be, and over the rest of the head,
 * which is smooth enough not to show it, a little further apart, so the number of rows stays
 * the same.
 */
export function headMeshRows(model: HeadModel, nv: number): Float64Array {
  const mm = 1 / model.meridianLength
  // Twice as close up to 85 mm from the nose, easing to even spacing by 110 mm; even spacing to
  // 180 mm, easing to the wider spacing by 225 mm (all along the surface; less on a tiny head).
  const s = Math.min(1, 0.55 / (225 * mm))
  const v1 = 85 * mm * s
  const v2 = 110 * mm * s
  const v3 = 180 * mm * s
  const v4 = 225 * mm * s
  const back = (1 - (v1 + v2) / 2 - (v3 + v4) / 2) / (1 - (v3 + v4) / 2)
  // How much of v up to `v` lies before an eased step down between a and b.
  const eased = (a: number, b: number, v: number) => {
    if (v <= a) return v
    const x = Math.min(1, (v - a) / (b - a))
    return a + (b - a) * (x - x * x * x + (x * x * x * x) / 2)
  }
  // Rows per unit of v, relative to even rows, are 2, then 1, then `back`; this is how many lie before v.
  const before = (v: number) => back * v + eased(v1, v2, v) + (1 - back) * eased(v3, v4, v)
  const rows = new Float64Array(nv + 1)
  for (let j = 1; j < nv; j++) {
    let lo = 0
    let hi = 1
    for (let k = 0; k < 40; k++) {
      const m = (lo + hi) / 2
      if (before(m) < j / nv) lo = m
      else hi = m
    }
    rows[j] = (lo + hi) / 2
  }
  rows[nv] = 1
  return rows
}

/**
 * (u, v) grid over the whole head: columns evenly around it, rows closer together at the front
 * (see `headMeshRows`). Column nu duplicates column 0 so the texture can wrap; normals are
 * shared across that seam and at the poles.
 */
export function buildHeadMesh(model: HeadModel, nu = 200, nv = 170): MeshArrays {
  const cols = nu + 1
  const rows = nv + 1
  const positions = new Float32Array(cols * rows * 3)
  const uvs = new Float32Array(cols * rows * 2)
  const thetas = new Float64Array(cols)
  for (let i = 0; i < cols; i++) thetas[i] = -Math.PI + (2 * Math.PI * i) / nu
  const vs = headMeshRows(model, nv)
  for (let j = 0; j < rows; j++) {
    const v = vs[j]
    model.ring(model.zOfV(v), thetas, positions, j * cols * 3)
    for (let i = 0; i < cols; i++) {
      uvs[(j * cols + i) * 2] = i / nu
      uvs[(j * cols + i) * 2 + 1] = v
    }
  }
  const indices = new Uint32Array(nu * nv * 6)
  let k = 0
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * cols + i
      const b = a + 1
      const c = a + cols
      const d = c + 1
      // CCW in (u, v) faces outward
      indices[k++] = a
      indices[k++] = b
      indices[k++] = d
      indices[k++] = a
      indices[k++] = d
      indices[k++] = c
    }
  }
  // Normals with wrap-around and pole sharing.
  const acc = new Float64Array(cols * rows * 3)
  const canon = (idx: number) => {
    const j = Math.floor(idx / cols)
    let i = idx % cols
    if (j === 0) return 0
    if (j === rows - 1) return (rows - 1) * cols
    if (i === nu) i = 0
    return j * cols + i
  }
  for (let t = 0; t < indices.length; t += 3) {
    const ia = indices[t] * 3
    const ib = indices[t + 1] * 3
    const ic = indices[t + 2] * 3
    const ux = positions[ib] - positions[ia]
    const uy = positions[ib + 1] - positions[ia + 1]
    const uz = positions[ib + 2] - positions[ia + 2]
    const vx = positions[ic] - positions[ia]
    const vy = positions[ic + 1] - positions[ia + 1]
    const vz = positions[ic + 2] - positions[ia + 2]
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    for (const idx of [indices[t], indices[t + 1], indices[t + 2]]) {
      const c = canon(idx) * 3
      acc[c] += nx
      acc[c + 1] += ny
      acc[c + 2] += nz
    }
  }
  const normals = new Float32Array(cols * rows * 3)
  for (let idx = 0; idx < cols * rows; idx++) {
    const c = canon(idx) * 3
    let x = acc[c]
    let y = acc[c + 1]
    let z = acc[c + 2]
    const l = Math.hypot(x, y, z) || 1
    x /= l
    y /= l
    z /= l
    normals[idx * 3] = x
    normals[idx * 3 + 1] = y
    normals[idx * 3 + 2] = z
  }
  return { positions, normals, uvs, indices }
}

/** Simple (u, v) grid mesh for any parametric surface. */
export function buildParamMesh(
  f: (u: number, v: number) => [number, number, number],
  u0: number,
  u1: number,
  v0: number,
  v1: number,
  nu: number,
  nv: number,
  flip = false,
): MeshArrays {
  const cols = nu + 1
  const rows = nv + 1
  const positions = new Float32Array(cols * rows * 3)
  const uvs = new Float32Array(cols * rows * 2)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const u = u0 + ((u1 - u0) * i) / nu
      const v = v0 + ((v1 - v0) * j) / nv
      const p = f(u, v)
      const o = (j * cols + i) * 3
      positions[o] = p[0]
      positions[o + 1] = p[1]
      positions[o + 2] = p[2]
      uvs[(j * cols + i) * 2] = i / nu
      uvs[(j * cols + i) * 2 + 1] = j / nv
    }
  }
  const indices = new Uint32Array(nu * nv * 6)
  let k = 0
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const a = j * cols + i
      const b = a + 1
      const c = a + cols
      const d = c + 1
      if (!flip) {
        indices.set([a, b, d, a, d, c], k)
      } else {
        indices.set([a, d, b, a, c, d], k)
      }
      k += 6
    }
  }
  return { positions, normals: new Float32Array(0), uvs, indices }
}
