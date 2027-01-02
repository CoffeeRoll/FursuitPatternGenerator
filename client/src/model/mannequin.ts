/**
 * A plain display mannequin standing in for the wearer: an egg-shaped head with a
 * nose, ears and a :3 drawn on, a neck and shoulders. It is a signed distance field built in a
 * template frame whose head spans the same box as the wearer estimate from
 * `HeadBase.wearerHead()` (80 × 116 × 100 mm half-sizes), so it is placed and
 * scaled with that box.
 *
 * Template frame: x to the wearer's left/right, y up, z forward (the face looks
 * towards +z), origin at the centre of the head's box.
 */
import type { Vec3 } from '../geometry/vec'
import type { HeadBase } from './headBase'

/** Half-size of the template head's box (mm). */
export const TEMPLATE_RADII: Vec3 = [80, 116, 100]

/** Height of the flat cut under the chest, template frame. */
export const TEMPLATE_FLOOR = -350

/** Where the mannequin sits for a head: template frame → head frame is p · scale + center. */
export function wearerFrame(model: HeadBase): { center: Vec3; scale: number } {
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

/**
 * Signed distance to the head alone (no neck or shoulders), template frame: a plain egg that
 * narrows to a rounded chin, with a soft nose and ears (the :3 is drawn on, see `mannequinFace`).
 * The fit check measures the gap to this head. The skull sets the top and back, where the wearer
 * rests against the foam, and the sides; the softly blended parts keep the face and chin as big as
 * a real head's, within a few millimetres, and the nose and ears stand out as far as real ones.
 */
export function headSdf(x: number, y: number, z: number): number {
  const ax = Math.abs(x)
  // Skull.
  let d = ellipsoid(x, y, z, 0, 16, -3, 80, 100, 97)
  // Lower face, chin and front of the face, blended in so softly that the egg stays smooth.
  d = smin(d, ellipsoid(x, y, z, 0, -48, 16, 60, 56, 55), 42)
  d = smin(d, ellipsoid(x, y, z, 0, -74, 60, 30, 40, 26), 45)
  d = smin(d, ellipsoid(x, y, z, 0, 2, 38, 55, 30, 50), 45)
  // A soft button nose: the bridge mostly sinks into the egg, the tip about 13 mm proud of it.
  let nose = capsule(x, y, z, [0, 2, 84], [0, -26, 99], 8)
  nose = smin(nose, ellipsoid(x, y, z, 0, -31, 99, 13, 11, 11), 8)
  d = smin(d, nose, 10)
  // Ears.
  d = smin(d, ellipsoid(ax, y, z, 71, -14, -14, 9, 30, 18), 6)
  return d
}

/**
 * Signed distance to the head as a hood lies over it, template frame: the same egg without the
 * nose, and with the ears blended in more softly (fabric bridges the hollow round them). A mask
 * head's back follows this, a little outside it.
 */
export function hoodSdf(x: number, y: number, z: number): number {
  const ax = Math.abs(x)
  let d = ellipsoid(x, y, z, 0, 16, -3, 80, 100, 97)
  d = smin(d, ellipsoid(x, y, z, 0, -48, 16, 60, 56, 55), 42)
  d = smin(d, ellipsoid(x, y, z, 0, -74, 60, 30, 40, 26), 45)
  d = smin(d, ellipsoid(x, y, z, 0, 2, 38, 55, 30, 50), 45)
  d = smin(d, ellipsoid(ax, y, z, 71, -14, -14, 9, 30, 18), 24)
  return d
}

/**
 * How far above the wearer's eyes the middle of an eye opening belongs (mm): the wearer looks out
 * through the lower middle of each opening. Scale to fit aims for it, and a mask is worn there.
 */
export const EYES_BELOW_OPENING = 4

/** Template z of the front of the head at (x, y), looking straight back from in front of the face. */
export function faceZ(x: number, y: number): number {
  let lo = -20 // inside the head
  let hi = 140 // in front of it
  if (headSdf(x, y, lo) > 0) return lo
  for (let i = 0; i < 30; i++) {
    const mid = (lo + hi) / 2
    if (headSdf(x, y, mid) < 0) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** Outward normal of the head at a point (template frame). */
export function headNormal(x: number, y: number, z: number): Vec3 {
  const e = 0.5
  const gx = headSdf(x + e, y, z) - headSdf(x - e, y, z)
  const gy = headSdf(x, y + e, z) - headSdf(x, y - e, z)
  const gz = headSdf(x, y, z + e) - headSdf(x, y, z - e)
  const g = Math.hypot(gx, gy, gz) || 1
  return [gx / g, gy / g, gz / g]
}

/**
 * The front of the wearer's left eye (pupil) at an average eye spacing, template frame. The
 * egg's face is in front of it, where a real face has its brow, lids and cheeks.
 */
export const TEMPLATE_EYE: Vec3 = [31, -1, 82]

let faceAtEye: number | null = null

/**
 * Template z of a pupil `x` from the middle: as far behind the front of the face as at the
 * average spacing, so pupils set wider apart follow the face round to the sides.
 */
export function pupilZ(x: number): number {
  faceAtEye ??= faceZ(TEMPLATE_EYE[0], TEMPLATE_EYE[1])
  return TEMPLATE_EYE[2] + faceZ(Math.abs(x), TEMPLATE_EYE[1]) - faceAtEye
}

/** The mouth of the :3: where the two curves meet under the nose, how wide and how far they dip (template mm). */
export const MOUTH = { y: -47, halfWidth: 16, dip: 7 }

export interface FaceDot {
  /** On the face. */
  at: Vec3
  /** Outward. */
  normal: Vec3
}

/** The :3 drawn on the mannequin's face, template frame. */
export interface MannequinFace {
  eyes: { L: FaceDot; R: FaceDot }
  /** The two curves of the mouth (the 3 of the :3, on its side), each from a corner to the middle. */
  mouth: [Vec3[], Vec3[]]
}

function onFace(x: number, y: number): FaceDot {
  const at: Vec3 = [x, y, faceZ(x, y)]
  return { at, normal: headNormal(at[0], at[1], at[2]) }
}

/**
 * The :3 face: two dot eyes `eyeHalf` (template mm) either side of the middle, and under the
 * nose a mouth of two curves that dip down from where they meet in the middle (an ω).
 */
export function mannequinFace(eyeHalf: number, steps = 14): MannequinFace {
  const curve = (side: 1 | -1): Vec3[] => {
    const out: Vec3[] = []
    for (let i = 0; i <= steps; i++) {
      // From the corner (t = 0) to the middle (t = 1), dipping in between; the corner turns up a little.
      const t = i / steps
      const x = side * MOUTH.halfWidth * (1 - t)
      const y = MOUTH.y - MOUTH.dip * Math.sin(Math.PI * t) + 1.5 * (1 - t) * (1 - t)
      out.push(onFace(x, y).at)
    }
    return out
  }
  return { eyes: { L: onFace(eyeHalf, TEMPLATE_EYE[1]), R: onFace(-eyeHalf, TEMPLATE_EYE[1]) }, mouth: [curve(1), curve(-1)] }
}

/** Signed distance to the whole mannequin, template frame. */
export function mannequinSdf(x: number, y: number, z: number): number {
  const head = headSdf(x, y, z)
  const ax = Math.abs(x)
  // Neck, then the chest with the shoulders sloping out from the middle (from x = 0, so the two
  // sides meet without a crease).
  let body = capsule(x, y, z, [0, -60, -22], [0, -215, -14], 55)
  body = smin(body, ellipsoid(x, y, z, 0, -305, -12, 190, 110, 88), 50)
  body = smin(body, capsule(ax, y, z, [0, -206, -16], [150, -238, -16], 44), 60)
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
