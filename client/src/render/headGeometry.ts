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
 * (u, v) grid over the whole head: columns evenly spaced around it, rows from the front pole to
 * the back, closer together over the front of the snout (see `HeadModel.meshRows`). Column nu
 * duplicates column 0 so the texture can wrap; normals are shared across that seam and at the poles.
 */
/** A cell is cut along its other diagonal when that one is shorter than this times the usual one (squared lengths). */
const SKEW = 0.6

function dist2(p: Float32Array, i: number, j: number): number {
  const x = p[i * 3] - p[j * 3]
  const y = p[i * 3 + 1] - p[j * 3 + 1]
  const z = p[i * 3 + 2] - p[j * 3 + 2]
  return x * x + y * y + z * z
}

export function buildHeadMesh(model: HeadModel, nu = 200, nv = 170): MeshArrays {
  const cols = nu + 1
  const rows = nv + 1
  const positions = new Float32Array(cols * rows * 3)
  const uvs = new Float32Array(cols * rows * 2)
  const thetas = new Float64Array(cols)
  for (let i = 0; i < cols; i++) thetas[i] = -Math.PI + (2 * Math.PI * i) / nu
  const vs = model.meshRows(nv)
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
      // CCW in (u, v) faces outward. A cell is cut along its shorter diagonal: where the rows
      // run askew to the columns (a short snout meeting the face) the long one would leave two
      // slivers, which do not lie flat on a curved surface.
      if (dist2(positions, b, c) < SKEW * dist2(positions, a, d)) {
        indices[k++] = a
        indices[k++] = b
        indices[k++] = c
        indices[k++] = b
        indices[k++] = d
        indices[k++] = c
      } else {
        indices[k++] = a
        indices[k++] = b
        indices[k++] = d
        indices[k++] = a
        indices[k++] = d
        indices[k++] = c
      }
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
