import type { Vec3 } from '../geometry/vec'
import { SparseBuilder, solveCG } from './sparse'

/**
 * Surface flattening: Least Squares Conformal Maps for a first guess, then
 * As-Rigid-As-Possible (local/global) iterations so that lengths are kept as
 * close to the 3D surface as possible. Lengths matter more than angles for a
 * sewing pattern because neighbouring seams must have matching lengths.
 */

export interface TriMesh {
  positions: Vec3[]
  triangles: [number, number, number][]
}

export interface FlattenResult {
  uv: Float64Array // 2 * n, millimetres
  /** Area weighted mean of |stretch - 1| over both principal directions. */
  meanDistortion: number
  /** Largest principal stretch deviation |sigma - 1| over all triangles (area > 1mm^2). */
  maxDistortion: number
  /** Ratio flattened area / surface area. */
  areaRatio: number
  /** Per-triangle area-weighted stretch (for heatmaps). */
  triStretch: Float64Array
}

interface LocalTri {
  index: number
  i: number
  j: number
  k: number
  // local 2D coordinates of the three corners (x0 = 0,0)
  x1: number
  x2: number
  y2: number
  area: number
  cot: [number, number, number] // cot of angle at i, j, k
}

function localTris(mesh: TriMesh): LocalTri[] {
  const P = mesh.positions
  const out: LocalTri[] = []
  for (let index = 0; index < mesh.triangles.length; index++) {
    const [i, j, k] = mesh.triangles[index]
    const a = P[i]
    const b = P[j]
    const c = P[k]
    const e1x = b[0] - a[0]
    const e1y = b[1] - a[1]
    const e1z = b[2] - a[2]
    const e2x = c[0] - a[0]
    const e2y = c[1] - a[1]
    const e2z = c[2] - a[2]
    const l1 = Math.hypot(e1x, e1y, e1z)
    if (l1 < 1e-9) continue
    const ux = e1x / l1
    const uy = e1y / l1
    const uz = e1z / l1
    const x2 = e2x * ux + e2y * uy + e2z * uz
    const nx = e1y * e2z - e1z * e2y
    const ny = e1z * e2x - e1x * e2z
    const nz = e1x * e2y - e1y * e2x
    const dbl = Math.hypot(nx, ny, nz)
    if (dbl < 1e-8) continue
    const y2 = dbl / l1
    const area = dbl / 2
    // corner angles in the local triangle (0,0) (l1,0) (x2,y2)
    const cotAt = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => {
      const ax = qx - px
      const ay = qy - py
      const bx = rx - px
      const by = ry - py
      const d = ax * bx + ay * by
      const cr = Math.abs(ax * by - ay * bx)
      return cr < 1e-12 ? 0 : d / cr
    }
    const cot: [number, number, number] = [
      cotAt(0, 0, l1, 0, x2, y2),
      cotAt(l1, 0, x2, y2, 0, 0),
      cotAt(x2, y2, 0, 0, l1, 0),
    ]
    out.push({ index, i, j, k, x1: l1, x2, y2, area, cot })
  }
  return out
}

function lscm(n: number, tris: LocalTri[], pinA: number, pinB: number, dAB: number): Float64Array {
  const sb = new SparseBuilder(2 * n)
  for (const t of tris) {
    // W_j for corners (i, j, k) with local coords p0=(0,0), p1=(x1,0), p2=(x2,y2)
    const s = 1 / Math.sqrt(2 * t.area)
    const W: [number, number][] = [
      [(t.x2 - t.x1) * s, t.y2 * s], // p2 - p1
      [(0 - t.x2) * s, (0 - t.y2) * s], // p0 - p2
      [t.x1 * s, 0], // p1 - p0
    ]
    const idx = [t.i, t.j, t.k]
    // rows: real = sum(a u - b v), imag = sum(b u + a v)
    const rowRe: [number, number][] = []
    const rowIm: [number, number][] = []
    for (let m = 0; m < 3; m++) {
      const [a, b] = W[m]
      rowRe.push([2 * idx[m], a], [2 * idx[m] + 1, -b])
      rowIm.push([2 * idx[m], b], [2 * idx[m] + 1, a])
    }
    for (const row of [rowRe, rowIm]) {
      for (const [c1, v1] of row) for (const [c2, v2] of row) sb.add(c1, c2, v1 * v2)
    }
  }
  const fixed = new Map<number, number>([
    [2 * pinA, 0],
    [2 * pinA + 1, 0],
    [2 * pinB, dAB],
    [2 * pinB + 1, 0],
  ])
  const A = sb.build(fixed)
  const x = new Float64Array(2 * n)
  x[2 * pinB] = dAB
  solveCG(A, A.rhs, x, 1e-10, 6000)
  return x
}

function farthestPair(P: Vec3[], boundary: number[]): [number, number, number] {
  const cand = boundary.length >= 2 ? boundary : P.map((_, i) => i)
  let a = cand[0]
  let best = -1
  for (let pass = 0; pass < 3; pass++) {
    let far = a
    best = -1
    for (const c of cand) {
      const d = Math.hypot(P[c][0] - P[a][0], P[c][1] - P[a][1], P[c][2] - P[a][2])
      if (d > best) {
        best = d
        far = c
      }
    }
    if (pass < 2) a = far
    else return [a, far, best]
  }
  return [cand[0], cand[1], 1]
}

/**
 * Edge weight for the ARAP energy. Cotangent weights go negative on obtuse
 * slivers, which makes the system indefinite and conjugate gradients diverge, so
 * they are clamped to a small positive floor (a positively weighted graph
 * Laplacian is always positive semi-definite).
 */
function arapWeight(cot: number): number {
  return 0.5 * Math.min(50, Math.max(0.02, cot))
}

export function flattenMesh(mesh: TriMesh, boundary: number[], arapIterations = 30): FlattenResult {
  const n = mesh.positions.length
  const tris = localTris(mesh)
  const [pa, pb, dab] = farthestPair(mesh.positions, boundary)
  const uv = lscm(n, tris, pa, pb, dab)

  // Make sure the result is not mirrored (should not happen with LSCM).
  let signed = 0
  for (const t of tris) {
    const ax = uv[2 * t.j] - uv[2 * t.i]
    const ay = uv[2 * t.j + 1] - uv[2 * t.i + 1]
    const bx = uv[2 * t.k] - uv[2 * t.i]
    const by = uv[2 * t.k + 1] - uv[2 * t.i + 1]
    signed += ax * by - ay * bx
  }
  if (signed < 0) for (let i = 0; i < n; i++) uv[2 * i + 1] *= -1

  // ---------------- ARAP
  const L = new SparseBuilder(n)
  for (const t of tris) {
    const idx = [t.i, t.j, t.k]
    for (let m = 0; m < 3; m++) {
      // edge opposite corner m
      const a = idx[(m + 1) % 3]
      const b = idx[(m + 2) % 3]
      const w = arapWeight(t.cot[m])
      L.add(a, a, w)
      L.add(b, b, w)
      L.add(a, b, -w)
      L.add(b, a, -w)
    }
  }
  const pin = pa
  const Au = L.build(new Map([[pin, 0]]))
  const Av = L.build(new Map([[pin, 0]]))
  const ru = new Float64Array(n)
  const rv = new Float64Array(n)
  const bu = new Float64Array(n)
  const bv = new Float64Array(n)
  const xu = new Float64Array(n)
  const xv = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    xu[i] = uv[2 * i]
    xv[i] = uv[2 * i + 1]
  }
  const lx: [number, number][][] = tris.map((t) => [
    [0, 0],
    [t.x1, 0],
    [t.x2, t.y2],
  ])
  for (let it = 0; it < arapIterations; it++) {
    bu.fill(0)
    bv.fill(0)
    for (let ti = 0; ti < tris.length; ti++) {
      const t = tris[ti]
      const idx = [t.i, t.j, t.k]
      const X = lx[ti]
      // local step: best rotation
      let s00 = 0
      let s01 = 0
      let s10 = 0
      let s11 = 0
      for (let m = 0; m < 3; m++) {
        const a = (m + 1) % 3
        const b = (m + 2) % 3
        const w = arapWeight(t.cot[m])
        const du = xu[idx[a]] - xu[idx[b]]
        const dv = xv[idx[a]] - xv[idx[b]]
        const dx = X[a][0] - X[b][0]
        const dy = X[a][1] - X[b][1]
        s00 += w * du * dx
        s01 += w * du * dy
        s10 += w * dv * dx
        s11 += w * dv * dy
      }
      const ang = Math.atan2(s10 - s01, s00 + s11)
      const c = Math.cos(ang)
      const s = Math.sin(ang)
      for (let m = 0; m < 3; m++) {
        const a = (m + 1) % 3
        const b = (m + 2) % 3
        const w = arapWeight(t.cot[m])
        const dx = X[a][0] - X[b][0]
        const dy = X[a][1] - X[b][1]
        const rx = c * dx - s * dy
        const ry = s * dx + c * dy
        bu[idx[a]] += w * rx
        bv[idx[a]] += w * ry
        bu[idx[b]] -= w * rx
        bv[idx[b]] -= w * ry
      }
    }
    // The pinned vertex is kept at the origin of its own column (value 0), and
    // because it never moves the right-hand side needs no correction terms.
    const pu = xu[pin]
    const pv = xv[pin]
    for (let i = 0; i < n; i++) {
      ru[i] = bu[i]
      rv[i] = bv[i]
      xu[i] -= pu
      xv[i] -= pv
    }
    ru[pin] = 0
    rv[pin] = 0
    solveCG(Au, ru, xu, 1e-9, 1500)
    solveCG(Av, rv, xv, 1e-9, 1500)
  }
  for (let i = 0; i < n; i++) {
    uv[2 * i] = xu[i]
    uv[2 * i + 1] = xv[i]
  }

  // ---------------- distortion
  let wsum = 0
  let dsum = 0
  let dmax = 0
  let a3 = 0
  let a2 = 0
  const triStretch = new Float64Array(mesh.triangles.length)
  for (let ti = 0; ti < tris.length; ti++) {
    const t = tris[ti]
    const u0 = uv[2 * t.i]
    const v0 = uv[2 * t.i + 1]
    const a = uv[2 * t.j] - u0
    const b = uv[2 * t.k] - u0
    const c = uv[2 * t.j + 1] - v0
    const d = uv[2 * t.k + 1] - v0
    // J * [x1 x2; 0 y2] = [a b; c d]
    const inv00 = 1 / t.x1
    const inv01 = -t.x2 / (t.x1 * t.y2)
    const inv11 = 1 / t.y2
    const J00 = a * inv00
    const J01 = a * inv01 + b * inv11
    const J10 = c * inv00
    const J11 = c * inv01 + d * inv11
    const E = (J00 + J11) / 2
    const F = (J00 - J11) / 2
    const G = (J10 + J01) / 2
    const H = (J10 - J01) / 2
    const Q = Math.hypot(E, H)
    const R = Math.hypot(F, G)
    const s1 = Q + R
    const s2 = Math.abs(Q - R)
    const dev = Math.max(Math.abs(s1 - 1), Math.abs(s2 - 1))
    triStretch[t.index] = dev
    dsum += dev * t.area
    wsum += t.area
    if (t.area > 1 && dev > dmax) dmax = dev
    a3 += t.area
    a2 += t.area * s1 * s2
  }
  return {
    uv,
    meanDistortion: wsum > 0 ? dsum / wsum : 0,
    maxDistortion: dmax,
    areaRatio: a3 > 0 ? a2 / a3 : 1,
    triStretch,
  }
}
