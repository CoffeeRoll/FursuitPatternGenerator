import { evalPaw, nearestPad, toeField, type PawShape } from './shape'

/**
 * What covers each part of the paw: body fur, toe fur, a bare pad, or the cuff's ribbing band; and a buttonhole's slit
 * (the finger escapes add those, see `openPaw`). A paw worn on the back of the hand (see backPaw) adds its lining,
 * and the wearer's hand, the elastic straps and the glove drawn with it.
 */
export const REGION = { fur: 0, toes: 1, pad: 2, band: 3, slit: 4, lining: 5, skin: 6, strap: 7, glove: 8, cap: 9 } as const

export interface PawMesh {
  positions: Float32Array
  normals: Float32Array
  indices: Uint32Array
  /** REGION per vertex. */
  region: Uint8Array
  /** Which way the fur lies at each vertex, where it isn't toward the toes (the folded-back toes of an open flip-top). */
  flow?: Float32Array
}

const CORNERS = [
  [0, 0, 0],
  [1, 0, 0],
  [0, 1, 0],
  [1, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
]
const EDGES = [
  [0, 1],
  [2, 3],
  [4, 5],
  [6, 7],
  [0, 2],
  [1, 3],
  [4, 6],
  [5, 7],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7],
]

/**
 * The paw's surface as a triangle mesh (surface nets on a grid of `h` mm, vertices projected onto the surface).
 * Open at the cuff.
 */
export function buildPawMesh(p: PawShape, h = 1.6): PawMesh {
  const cutY = -p.cuffLength
  const f = (x: number, y: number, z: number) => Math.max(evalPaw(p, x, y, z).d, cutY - y)
  return meshField(f, p.lo, p.hi, h, (x, y, z, n) => {
    if (y < cutY + p.bandHeight) return REGION.band
    if (n[2] < -0.3 && nearestPad(p, x, y).d < 0) return REGION.pad
    if (toeField(p, x, y, z < 0) < 0) return REGION.toes
    return REGION.fur
  })
}

/**
 * The surface where a distance field `f` is zero, inside the box lo–hi, as a triangle mesh (surface nets on a grid of
 * `h` mm, vertices projected onto the surface), each vertex in the region `regionOf` gives it. The field is sampled
 * on a coarse grid first and only near the surface on the fine one.
 */
export function meshField(
  f: (x: number, y: number, z: number) => number,
  lo: [number, number, number],
  hi: [number, number, number],
  h: number,
  regionOf: (x: number, y: number, z: number, n: [number, number, number]) => number,
): PawMesh {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1
  const ny = Math.ceil((hi[1] - lo[1]) / h) + 1
  const nz = Math.ceil((hi[2] - lo[2]) / h) + 1
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k)

  // coarse pass: every third node
  const S = 3
  const cx = Math.ceil((nx - 1) / S) + 1
  const cy = Math.ceil((ny - 1) / S) + 1
  const cz = Math.ceil((nz - 1) / S) + 1
  const coarse = new Float32Array(cx * cy * cz)
  for (let k = 0; k < cz; k++)
    for (let j = 0; j < cy; j++)
      for (let i = 0; i < cx; i++) coarse[i + cx * (j + cy * k)] = f(lo[0] + i * S * h, lo[1] + j * S * h, lo[2] + k * S * h)
  // fine pass: a node far from the surface (by its nearest coarse node) keeps the coarse value's sign
  const band = 1.6 * S * h
  const vals = new Float32Array(nx * ny * nz)
  for (let k = 0; k < nz; k++) {
    const kc = Math.min(cz - 1, Math.round(k / S))
    for (let j = 0; j < ny; j++) {
      const jc = Math.min(cy - 1, Math.round(j / S))
      for (let i = 0; i < nx; i++) {
        const c = coarse[Math.min(cx - 1, Math.round(i / S)) + cx * (jc + cy * kc)]
        vals[at(i, j, k)] = Math.abs(c) > band ? c : f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h)
      }
    }
  }

  // one vertex per cell the surface crosses, at the mean of its edge crossings
  const cellIndex = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1)
  const cell = (i: number, j: number, k: number) => i + (nx - 1) * (j + (ny - 1) * k)
  const pos: number[] = []
  const cv = new Float64Array(8)
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0
        for (let c = 0; c < 8; c++) {
          cv[c] = vals[at(i + CORNERS[c][0], j + CORNERS[c][1], k + CORNERS[c][2])]
          if (cv[c] < 0) mask |= 1 << c
        }
        if (mask === 0 || mask === 255) continue
        let sx = 0
        let sy = 0
        let sz = 0
        let n = 0
        for (const [a, b] of EDGES) {
          if (cv[a] < 0 === cv[b] < 0) continue
          const t = cv[a] / (cv[a] - cv[b])
          sx += CORNERS[a][0] + (CORNERS[b][0] - CORNERS[a][0]) * t
          sy += CORNERS[a][1] + (CORNERS[b][1] - CORNERS[a][1]) * t
          sz += CORNERS[a][2] + (CORNERS[b][2] - CORNERS[a][2]) * t
          n++
        }
        cellIndex[cell(i, j, k)] = pos.length / 3
        pos.push(lo[0] + (i + sx / n) * h, lo[1] + (j + sy / n) * h, lo[2] + (k + sz / n) * h)
      }
  const idx: number[] = []
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) idx.push(a, d, c, a, c, b)
    else idx.push(a, b, c, a, c, d)
  }
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const v0 = vals[at(i, j, k)] < 0
        if (v0 !== vals[at(i + 1, j, k)] < 0) quad(cellIndex[cell(i, j - 1, k - 1)], cellIndex[cell(i, j, k - 1)], cellIndex[cell(i, j, k)], cellIndex[cell(i, j - 1, k)], !v0)
        if (v0 !== vals[at(i, j + 1, k)] < 0) quad(cellIndex[cell(i - 1, j, k - 1)], cellIndex[cell(i - 1, j, k)], cellIndex[cell(i, j, k)], cellIndex[cell(i, j, k - 1)], !v0)
        if (v0 !== vals[at(i, j, k + 1)] < 0) quad(cellIndex[cell(i - 1, j - 1, k)], cellIndex[cell(i, j - 1, k)], cellIndex[cell(i, j, k)], cellIndex[cell(i - 1, j, k)], !v0)
      }

  // project the vertices onto the surface; normals from the field's gradient
  const count = pos.length / 3
  const positions = new Float32Array(pos)
  const normals = new Float32Array(count * 3)
  const region = new Uint8Array(count)
  const e = 0.4
  for (let v = 0; v < count; v++) {
    let x = positions[v * 3]
    let y = positions[v * 3 + 1]
    let z = positions[v * 3 + 2]
    let gx = 0
    let gy = 0
    let gz = 0
    for (let it = 0; it < 2; it++) {
      gx = f(x + e, y, z) - f(x - e, y, z)
      gy = f(x, y + e, z) - f(x, y - e, z)
      gz = f(x, y, z + e) - f(x, y, z - e)
      const l = Math.hypot(gx, gy, gz) || 1
      gx /= l
      gy /= l
      gz /= l
      if (it === 1) break
      const dd = f(x, y, z)
      if (Math.abs(dd) < h * 1.5) {
        x -= gx * dd
        y -= gy * dd
        z -= gz * dd
      }
    }
    positions[v * 3] = x
    positions[v * 3 + 1] = y
    positions[v * 3 + 2] = z
    normals[v * 3] = gx
    normals[v * 3 + 1] = gy
    normals[v * 3 + 2] = gz
    region[v] = regionOf(x, y, z, [gx, gy, gz])
  }
  return { positions, normals, indices: new Uint32Array(idx), region }
}

/** Several meshes as one (their vertices one after another). */
export function mergeMeshes(parts: PawMesh[]): PawMesh {
  const nv = parts.reduce((n, m) => n + m.region.length, 0)
  const ni = parts.reduce((n, m) => n + m.indices.length, 0)
  const out: PawMesh = { positions: new Float32Array(nv * 3), normals: new Float32Array(nv * 3), indices: new Uint32Array(ni), region: new Uint8Array(nv) }
  let v = 0
  let i = 0
  for (const m of parts) {
    out.positions.set(m.positions, v * 3)
    out.normals.set(m.normals, v * 3)
    out.region.set(m.region, v)
    for (let k = 0; k < m.indices.length; k++) out.indices[i + k] = m.indices[k] + v
    v += m.region.length
    i += m.indices.length
  }
  return out
}
