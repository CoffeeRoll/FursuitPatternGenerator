/**
 * A plain display mannequin (head, neck and shoulders) standing in for the
 * wearer. It is a signed distance field built in a template frame whose head
 * spans the same box as the wearer estimate from `HeadModel.wearerHead()`
 * (80 × 116 × 100 mm half-sizes), so it is placed and scaled with that box.
 *
 * Template frame: x to the wearer's left/right, y up, z forward (the face looks
 * towards +z), origin at the centre of the head's box.
 */
import type { Vec3 } from '../geometry/vec'
import type { HeadModel } from './headModel'

/** Half-size of the template head's box (mm). */
export const TEMPLATE_RADII: Vec3 = [80, 116, 100]

/** Height of the flat cut under the chest, template frame. */
export const TEMPLATE_FLOOR = -350

/** Where the mannequin sits for a head: template frame → head frame is p · scale + center. */
export function wearerFrame(model: HeadModel): { center: Vec3; scale: number } {
  const w = model.wearerHead()
  return { center: w.center, scale: w.radii[0] / TEMPLATE_RADII[0] }
}

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k)
}

/** Approximate ellipsoid distance (good near the surface). */
function ellipsoid(x: number, y: number, z: number, cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): number {
  const px = x - cx
  const py = y - cy
  const pz = z - cz
  const k0 = Math.sqrt((px / rx) ** 2 + (py / ry) ** 2 + (pz / rz) ** 2)
  const k1 = Math.sqrt((px / (rx * rx)) ** 2 + (py / (ry * ry)) ** 2 + (pz / (rz * rz)) ** 2)
  if (k1 < 1e-9) return -Math.min(rx, ry, rz)
  return (k0 * (k0 - 1)) / k1
}

function sphere(x: number, y: number, z: number, cx: number, cy: number, cz: number, r: number): number {
  return Math.hypot(x - cx, y - cy, z - cz) - r
}

function capsule(x: number, y: number, z: number, a: Vec3, b: Vec3, r: number): number {
  const bax = b[0] - a[0]
  const bay = b[1] - a[1]
  const baz = b[2] - a[2]
  const pax = x - a[0]
  const pay = y - a[1]
  const paz = z - a[2]
  const h = Math.min(1, Math.max(0, (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz)))
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r
}

/** Signed distance to the head alone (no neck or shoulders), template frame. */
export function headSdf(x: number, y: number, z: number): number {
  const ax = Math.abs(x)
  // Skull and face.
  let d = ellipsoid(x, y, z, 0, 16, -3, 80, 100, 97)
  d = smin(d, ellipsoid(x, y, z, 0, -38, 20, 60, 70, 66), 26)
  // Jaw: up the back of the cheek, then forward to the chin.
  const jaw = Math.min(capsule(ax, y, z, [50, -18, -14], [49, -66, -4], 12), capsule(ax, y, z, [49, -66, -4], [18, -100, 56], 11))
  d = smin(d, jaw, 20)
  d = smin(d, ellipsoid(x, y, z, 0, -100, 62, 22, 16, 18), 14)
  // Cheekbones and brow.
  d = smin(d, ellipsoid(ax, y, z, 46, -14, 52, 20, 15, 20), 14)
  d = smin(d, ellipsoid(x, y, z, 0, 13, 72, 50, 12, 24), 14)
  // Eye sockets with the eyes set in them.
  d = smax(d, -sphere(ax, y, z, 31, 1, 90, 15), 8)
  d = smin(d, sphere(ax, y, z, 31, -1, 70, 12), 3)
  // Nose.
  let nose = capsule(x, y, z, [0, 4, 86], [0, -28, 102], 7.5)
  nose = smin(nose, sphere(x, y, z, 0, -31, 101, 10.5), 6)
  nose = smin(nose, sphere(ax, y, z, 12, -36, 92, 8.5), 6)
  d = smin(d, nose, 8)
  // Lips.
  d = smin(d, ellipsoid(x, y, z, 0, -57, 83, 24, 8.5, 10), 8)
  d = smin(d, ellipsoid(x, y, z, 0, -72, 80, 21, 8, 10), 8)
  // Ears.
  d = smin(d, ellipsoid(ax, y, z, 71, -14, -14, 9, 30, 18), 6)
  return d
}

/** Signed distance to the whole mannequin, template frame. */
export function mannequinSdf(x: number, y: number, z: number): number {
  const head = headSdf(x, y, z)
  const ax = Math.abs(x)
  // Neck: the trapezius meets it about 50 mm under the jaw at the sides, and
  // the notch at the top of the chest is about 85 mm under the chin.
  let body = capsule(x, y, z, [0, -60, -22], [0, -215, -14], 55)
  const shoulders = capsule(ax, y, z, [40, -205, -20], [165, -232, -22], 44)
  body = smin(body, shoulders, 50)
  body = smin(body, ellipsoid(x, y, z, 0, -300, -10, 160, 100, 92), 45)
  body = smax(body, TEMPLATE_FLOOR - y, 6)
  return smin(head, body, 22)
}

export interface MannequinMesh {
  positions: Float32Array
  normals: Float32Array
  /** 1 for vertices on the head, 0 for the neck and shoulders. */
  onHead: Uint8Array
  index: Uint32Array
}

let cached: MannequinMesh | null = null

/** Mesh of the mannequin in the template frame (built once). */
export function mannequinMesh(): MannequinMesh {
  if (!cached) cached = surfaceNets(mannequinSdf, [-220, TEMPLATE_FLOOR - 5, -112], [220, 124, 124], 4)
  return cached
}

/**
 * Naive surface nets: one vertex per cell the surface crosses, at the mean of
 * its edge crossings, joined into quads across each crossed grid edge.
 */
function surfaceNets(f: (x: number, y: number, z: number) => number, lo: Vec3, hi: Vec3, h: number): MannequinMesh {
  const nx = Math.ceil((hi[0] - lo[0]) / h) + 1
  const ny = Math.ceil((hi[1] - lo[1]) / h) + 1
  const nz = Math.ceil((hi[2] - lo[2]) / h) + 1
  const vals = new Float32Array(nx * ny * nz)
  const at = (i: number, j: number, k: number) => i + nx * (j + ny * k)
  // Sample in blocks, skipping blocks that are clearly away from the surface.
  const B = 4
  const reach = h * B * 0.87 * 1.25 + 3
  for (let bk = 0; bk < nz; bk += B)
    for (let bj = 0; bj < ny; bj += B)
      for (let bi = 0; bi < nx; bi += B) {
        const i1 = Math.min(nx, bi + B)
        const j1 = Math.min(ny, bj + B)
        const k1 = Math.min(nz, bk + B)
        const c = f(lo[0] + ((bi + i1 - 1) / 2) * h, lo[1] + ((bj + j1 - 1) / 2) * h, lo[2] + ((bk + k1 - 1) / 2) * h)
        const far = Math.abs(c) > reach
        for (let k = bk; k < k1; k++)
          for (let j = bj; j < j1; j++)
            for (let i = bi; i < i1; i++) vals[at(i, j, k)] = far ? c : f(lo[0] + i * h, lo[1] + j * h, lo[2] + k * h)
      }

  const cellIndex = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1)
  const cell = (i: number, j: number, k: number) => i + (nx - 1) * (j + (ny - 1) * k)
  const pos: number[] = []
  const corners: Array<[number, number, number]> = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [1, 1, 0],
    [0, 0, 1],
    [1, 0, 1],
    [0, 1, 1],
    [1, 1, 1],
  ]
  const edges: Array<[number, number]> = [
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
  const cv = new Float64Array(8)
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0
        for (let c = 0; c < 8; c++) {
          const [di, dj, dk] = corners[c]
          cv[c] = vals[at(i + di, j + dj, k + dk)]
          if (cv[c] < 0) mask |= 1 << c
        }
        if (mask === 0 || mask === 255) continue
        let sx = 0
        let sy = 0
        let sz = 0
        let n = 0
        for (const [a, b] of edges) {
          if (cv[a] < 0 === cv[b] < 0) continue
          const t = cv[a] / (cv[a] - cv[b])
          const ca = corners[a]
          const cb = corners[b]
          sx += ca[0] + (cb[0] - ca[0]) * t
          sy += ca[1] + (cb[1] - ca[1]) * t
          sz += ca[2] + (cb[2] - ca[2]) * t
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
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const v0 = vals[at(i, j, k)] < 0
        // Edge along x.
        if (i < nx - 1 && j > 0 && k > 0 && j < ny - 1 && k < nz - 1 && v0 !== vals[at(i + 1, j, k)] < 0)
          quad(cellIndex[cell(i, j - 1, k - 1)], cellIndex[cell(i, j, k - 1)], cellIndex[cell(i, j, k)], cellIndex[cell(i, j - 1, k)], !v0)
        // Edge along y.
        if (j < ny - 1 && i > 0 && k > 0 && i < nx - 1 && k < nz - 1 && v0 !== vals[at(i, j + 1, k)] < 0)
          quad(cellIndex[cell(i - 1, j, k - 1)], cellIndex[cell(i - 1, j, k)], cellIndex[cell(i, j, k)], cellIndex[cell(i, j, k - 1)], !v0)
        // Edge along z.
        if (k < nz - 1 && i > 0 && j > 0 && i < nx - 1 && j < ny - 1 && v0 !== vals[at(i, j, k + 1)] < 0)
          quad(cellIndex[cell(i - 1, j - 1, k)], cellIndex[cell(i, j - 1, k)], cellIndex[cell(i, j, k)], cellIndex[cell(i - 1, j, k)], !v0)
      }

  // Pull each vertex onto the surface and take the field's gradient as its normal.
  const count = pos.length / 3
  const positions = new Float32Array(pos)
  const normals = new Float32Array(count * 3)
  const onHead = new Uint8Array(count)
  const e = 0.5
  for (let v = 0; v < count; v++) {
    let x = positions[v * 3]
    let y = positions[v * 3 + 1]
    let z = positions[v * 3 + 2]
    let gx = f(x + e, y, z) - f(x - e, y, z)
    let gy = f(x, y + e, z) - f(x, y - e, z)
    let gz = f(x, y, z + e) - f(x, y, z - e)
    const g = Math.hypot(gx, gy, gz) || 1
    gx /= g
    gy /= g
    gz /= g
    const d = f(x, y, z)
    if (Math.abs(d) < h) {
      x -= gx * d
      y -= gy * d
      z -= gz * d
    }
    positions[v * 3] = x
    positions[v * 3 + 1] = y
    positions[v * 3 + 2] = z
    normals[v * 3] = gx
    normals[v * 3 + 1] = gy
    normals[v * 3 + 2] = gz
    onHead[v] = headSdf(x, y, z) < 1.5 ? 1 : 0
  }
  return { positions, normals, onHead, index: new Uint32Array(idx) }
}
