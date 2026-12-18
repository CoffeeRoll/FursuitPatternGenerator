import type { Vec3 } from '../geometry/vec'
import type { MeshArrays } from './headGeometry'

/**
 * Hair strands for the realistic fur view. Roots are scattered over the head
 * and ear surfaces; each strand gets its pile and colour from the painted
 * fur mask and colour texture, its comb direction from the pattern's nap, and
 * a clump it leans into. The strand shape itself is worked out on the GPU from
 * these values (see strandMaterial.ts).
 */

/** An RGBA image laid out like the head texture: x = u * width, y = v * height. */
export interface ImageLike {
  width: number
  height: number
  data: Uint8ClampedArray | Uint8Array
}

export interface StrandSource {
  mesh: MeshArrays
  /** Comb direction where the mesh has no per-vertex nap. */
  flow: Vec3
  /** Colour texture (head): alpha below one half means no fur there (eye holes). */
  colorImage?: ImageLike
  /** Pile mask (head): red channel times maskScale is the pile in mm. */
  maskImage?: ImageLike
  maskScale?: number
  /** Constant colour (sRGB, 0..1) and pile (mm), for surfaces without textures (ears). */
  color?: [number, number, number]
  pile?: number
  /** How much the fur stands up (0..1): carried as the comb's length beyond one, for the shader. */
  lift?: number
}

export interface StrandOptions {
  /** Upper limit on the number of strands (the densest that is drawn). */
  maxStrands: number
  /** Strands per mm² at most; with a small budget the density drops to fit. */
  density?: number
  seed?: number
}

/** Values per strand, packed for instanced drawing. Strands are in random order, so any prefix is an even subset. */
export interface StrandSet {
  count: number
  /** Root position. */
  root: Float32Array
  /** Surface normal at the root. */
  normal: Float32Array
  /** Comb direction in the surface's tangent plane: unit length, or 1 + lift for fur that stands up. */
  comb: Float32Array
  /** Linear RGB colour. */
  color: Float32Array
  /** Offset from the root to the root of the clump's guide strand. */
  clump: Float32Array
  /** length (mm), root width (mm), clump strength 0..1, random 0..1 */
  params: Float32Array
}

/** Small fast PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const srgbToLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4))
const LINEAR = new Float32Array(256).map((_, i) => srgbToLinear(i / 255))

function texel(img: ImageLike, u: number, v: number): number {
  const x = Math.min(img.width - 1, Math.max(0, Math.floor(u * img.width)))
  const y = Math.min(img.height - 1, Math.max(0, Math.floor(v * img.height)))
  return (y * img.width + x) * 4
}

/** Strands shorter than this (mm) are not drawn: bare or nearly bare skin. */
const MIN_PILE = 1.5

/** Area-weighted vertex normals from the triangle winding (counter-clockwise faces out). */
export function vertexNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const out = new Float32Array(positions.length)
  for (let t = 0; t < indices.length; t += 3) {
    const a = indices[t] * 3
    const b = indices[t + 1] * 3
    const c = indices[t + 2] * 3
    const ux = positions[b] - positions[a]
    const uy = positions[b + 1] - positions[a + 1]
    const uz = positions[b + 2] - positions[a + 2]
    const vx = positions[c] - positions[a]
    const vy = positions[c + 1] - positions[a + 1]
    const vz = positions[c + 2] - positions[a + 2]
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    for (const o of [a, b, c]) {
      out[o] += nx
      out[o + 1] += ny
      out[o + 2] += nz
    }
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.sqrt(out[i] * out[i] + out[i + 1] * out[i + 1] + out[i + 2] * out[i + 2]) || 1
    out[i] /= l
    out[i + 1] /= l
    out[i + 2] /= l
  }
  return out
}

export function generateStrands(sources: StrandSource[], opts: StrandOptions): StrandSet {
  const random = rng(opts.seed ?? 1)
  sources = sources.map((s) =>
    s.mesh.normals.length === s.mesh.positions.length ? s : { ...s, mesh: { ...s.mesh, normals: vertexNormals(s.mesh.positions, s.mesh.indices) } },
  )
  // Area of every triangle, as one cumulative table over all sources.
  const tris: { src: number; tri: number }[] = []
  const cumulative: number[] = []
  let total = 0
  sources.forEach((s, si) => {
    const P = s.mesh.positions
    const I = s.mesh.indices
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3
      const b = I[t + 1] * 3
      const c = I[t + 2] * 3
      const ux = P[b] - P[a]
      const uy = P[b + 1] - P[a + 1]
      const uz = P[b + 2] - P[a + 2]
      const vx = P[c] - P[a]
      const vy = P[c + 1] - P[a + 1]
      const vz = P[c + 2] - P[a + 2]
      const cx = uy * vz - uz * vy
      const cy = uz * vx - ux * vz
      const cz = ux * vy - uy * vx
      const area = 0.5 * Math.sqrt(cx * cx + cy * cy + cz * cz)
      if (!(area > 0)) continue
      total += area
      tris.push({ src: si, tri: t })
      cumulative.push(total)
    }
  })
  const wanted = Math.floor(Math.min(opts.maxStrands, opts.density ? opts.density * total : Infinity))
  const root = new Float32Array(wanted * 3)
  const normal = new Float32Array(wanted * 3)
  const comb = new Float32Array(wanted * 3)
  const color = new Float32Array(wanted * 3)
  const params = new Float32Array(wanted * 4)
  if (!tris.length || wanted <= 0) return { count: 0, root, normal, comb, color, clump: new Float32Array(0), params }

  // Strand width: thicker when there are fewer strands, so the coat still covers.
  const spacing = Math.sqrt(total / wanted)
  const width = Math.min(0.6, Math.max(0.12, spacing * 0.32))

  let n = 0
  for (let k = 0; k < wanted; k++) {
    // pick a triangle by area
    const r = random() * total
    let lo = 0
    let hi = cumulative.length - 1
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (cumulative[mid] < r) lo = mid + 1
      else hi = mid
    }
    const { src, tri } = tris[lo]
    const s = sources[src]
    const { positions: P, normals: N, uvs: UV, indices: I, flow: F } = s.mesh
    let b1 = random()
    let b2 = random()
    if (b1 + b2 > 1) {
      b1 = 1 - b1
      b2 = 1 - b2
    }
    const b0 = 1 - b1 - b2
    const ia = I[tri]
    const ib = I[tri + 1]
    const ic = I[tri + 2]
    const u = UV[ia * 2] * b0 + UV[ib * 2] * b1 + UV[ic * 2] * b2
    const v = UV[ia * 2 + 1] * b0 + UV[ib * 2 + 1] * b1 + UV[ic * 2 + 1] * b2

    // pile and colour
    let pile = s.pile ?? 0
    const combLen = 1 + Math.min(1, Math.max(0, s.lift ?? 0))
    let cr: number
    let cg: number
    let cb: number
    if (s.colorImage) {
      const o = texel(s.colorImage, u, v)
      const d = s.colorImage.data
      if (d[o + 3] < 128) continue
      cr = LINEAR[d[o]]
      cg = LINEAR[d[o + 1]]
      cb = LINEAR[d[o + 2]]
    } else {
      const c = s.color ?? [0.5, 0.5, 0.5]
      cr = srgbToLinear(c[0])
      cg = srgbToLinear(c[1])
      cb = srgbToLinear(c[2])
    }
    if (s.maskImage) pile = (s.maskImage.data[texel(s.maskImage, u, v)] / 255) * (s.maskScale ?? 1)
    if (pile < MIN_PILE) continue

    const vtx = (A: ArrayLike<number>, j: number) => A[ia * 3 + j] * b0 + A[ib * 3 + j] * b1 + A[ic * 3 + j] * b2
    const px = vtx(P, 0)
    const py = vtx(P, 1)
    const pz = vtx(P, 2)
    let nx = vtx(N, 0)
    let ny = vtx(N, 1)
    let nz = vtx(N, 2)
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1
    nx /= nl
    ny /= nl
    nz /= nl
    let fx = s.flow[0]
    let fy = s.flow[1]
    let fz = s.flow[2]
    if (F) {
      const gx = vtx(F, 0)
      const gy = vtx(F, 1)
      const gz = vtx(F, 2)
      if (gx * gx + gy * gy + gz * gz > 0.09) {
        fx = gx
        fy = gy
        fz = gz
      }
    }
    // into the tangent plane, then turned a little at random around the normal
    const dn = fx * nx + fy * ny + fz * nz
    fx -= dn * nx
    fy -= dn * ny
    fz -= dn * nz
    let fl = Math.sqrt(fx * fx + fy * fy + fz * fz)
    if (fl < 1e-6) {
      // comb straight along any tangent
      ;[fx, fy, fz] = Math.abs(ny) < 0.9 ? [-nx * ny, 1 - ny * ny, -nz * ny] : [1 - nx * nx, -nx * ny, -nx * nz]
      fl = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1
    }
    fx /= fl
    fy /= fl
    fz /= fl
    const turn = (random() - 0.5) * 0.4
    const bx = ny * fz - nz * fy
    const by = nz * fx - nx * fz
    const bz = nx * fy - ny * fx
    const ct = Math.cos(turn)
    const st = Math.sin(turn)

    const o3 = n * 3
    root[o3] = px
    root[o3 + 1] = py
    root[o3 + 2] = pz
    normal[o3] = nx
    normal[o3 + 1] = ny
    normal[o3 + 2] = nz
    comb[o3] = (fx * ct + bx * st) * combLen
    comb[o3 + 1] = (fy * ct + by * st) * combLen
    comb[o3 + 2] = (fz * ct + bz * st) * combLen
    // a little variation in shade from strand to strand
    const shade = 0.86 + 0.24 * random()
    color[o3] = cr * shade
    color[o3 + 1] = cg * shade
    color[o3 + 2] = cb * shade
    const o4 = n * 4
    params[o4] = pile * (0.82 + 0.3 * random())
    params[o4 + 1] = width * (0.75 + 0.5 * random())
    params[o4 + 3] = random()
    n++
  }

  const clump = assignClumps(root, params, n, spacing, random)
  return {
    count: n,
    root: root.subarray(0, n * 3),
    normal: normal.subarray(0, n * 3),
    comb: comb.subarray(0, n * 3),
    color: color.subarray(0, n * 3),
    clump,
    params: params.subarray(0, n * 4),
  }
}

/**
 * Groups strands into clumps: about one strand in CLUMP_SIZE becomes a clump
 * guide and every strand leans toward its nearest guide (within reach), more
 * so for long pile. Sets the clump strength in params and returns the offsets.
 */
function assignClumps(root: Float32Array, params: Float32Array, n: number, spacing: number, random: () => number): Float32Array {
  const clump = new Float32Array(n * 3)
  const CLUMP_SIZE = 14
  const radius = Math.max(1.2, spacing * Math.sqrt(CLUMP_SIZE / Math.PI) * 1.6)
  // Guides are sorted into a dense grid over the strands' bounding box (cells at least the
  // search radius, so the nearest guide is always in the 27 cells around a strand).
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity
  for (let i = 0; i < n; i++) {
    const x = root[i * 3], y = root[i * 3 + 1], z = root[i * 3 + 2]
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
    if (z < z0) z0 = z
    if (z > z1) z1 = z
  }
  let cell = radius
  const dims = () => [Math.floor((x1 - x0) / cell) + 1, Math.floor((y1 - y0) / cell) + 1, Math.floor((z1 - z0) / cell) + 1]
  let [nx, ny, nz] = dims()
  while (nx * ny * nz > 4_000_000) {
    cell *= 1.5
    ;[nx, ny, nz] = dims()
  }
  const cellOf = (x: number, y: number, z: number) =>
    (Math.floor((x - x0) / cell) * ny + Math.floor((y - y0) / cell)) * nz + Math.floor((z - z0) / cell)
  const strength = new Float64Array(n)
  const guides: number[] = []
  for (let i = 0; i < n; i++) {
    if (random() * CLUMP_SIZE >= 1) continue
    guides.push(i)
    strength[i] = 0.35 + 0.5 * random()
  }
  // counting sort of the guides by cell
  const start = new Int32Array(nx * ny * nz + 1)
  const guideCell = new Int32Array(guides.length)
  for (let g = 0; g < guides.length; g++) {
    const i = guides[g]
    guideCell[g] = cellOf(root[i * 3], root[i * 3 + 1], root[i * 3 + 2])
    start[guideCell[g] + 1]++
  }
  for (let c = 0; c < nx * ny * nz; c++) start[c + 1] += start[c]
  const fill = start.slice(0, nx * ny * nz)
  const items = new Int32Array(guides.length)
  for (let g = 0; g < guides.length; g++) items[fill[guideCell[g]]++] = guides[g]

  for (let i = 0; i < n; i++) {
    const x = root[i * 3]
    const y = root[i * 3 + 1]
    const z = root[i * 3 + 2]
    const cx = Math.floor((x - x0) / cell)
    const cy = Math.floor((y - y0) / cell)
    const cz = Math.floor((z - z0) / cell)
    let best = -1
    let bestD = radius * radius
    for (let ax = Math.max(0, cx - 1); ax <= Math.min(nx - 1, cx + 1); ax++)
      for (let ay = Math.max(0, cy - 1); ay <= Math.min(ny - 1, cy + 1); ay++) {
        const row = (ax * ny + ay) * nz
        const from = start[row + Math.max(0, cz - 1)]
        const to = start[row + Math.min(nz - 1, cz + 1) + 1]
        for (let q = from; q < to; q++) {
          const j = items[q]
          const ex = root[j * 3] - x
          const ey = root[j * 3 + 1] - y
          const ez = root[j * 3 + 2] - z
          const d = ex * ex + ey * ey + ez * ez
          if (d < bestD) {
            bestD = d
            best = j
          }
        }
      }
    if (best < 0) continue
    clump[i * 3] = root[best * 3] - x
    clump[i * 3 + 1] = root[best * 3 + 1] - y
    clump[i * 3 + 2] = root[best * 3 + 2] - z
    // long pile clumps more than short pile
    const len = params[i * 4]
    params[i * 4 + 2] = strength[best] * Math.min(1, len / 25)
  }
  return clump
}
