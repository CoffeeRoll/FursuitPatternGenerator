import cdt2d from 'cdt2d'
import Delaunator from 'delaunator'
import Constrainautor from '@kninnug/constrainautor'
import type { Polygon } from 'polygon-clipping'
import type { Vec3 } from '../geometry/vec'
import { pointInPoly, pointInRing } from '../model/regions'
import type { TriMesh } from './flatten'

export interface ParamSurface {
  eval(u: number, v: number): Vec3
  /** +1 when a counter-clockwise triangle in (u, v) faces outward. */
  orientation: 1 | -1
}

export interface PieceMesh {
  mesh: TriMesh
  /** Parameter coordinates for every (welded) vertex. */
  param: [number, number][]
  /** Vertex indices for each ring, outer first. Implicitly closed. */
  rings: number[][]
}

const d3 = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

function median(xs: number[]): number {
  if (!xs.length) return 1
  const s = xs.slice().sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)]
}

/**
 * Constrained Delaunay triangulation keeping the triangles for which `inside`
 * is true. Delaunator + Constrainautor is far faster than cdt2d on large
 * inputs; cdt2d remains as a fallback for degenerate input.
 */
export function constrainedTriangles(
  points: [number, number][],
  edges: [number, number][],
  inside: (i: number, j: number, k: number) => boolean,
  /** Skip constraints that cannot be inserted (e.g. self-touching loops) instead of failing. */
  lenient = false,
): [number, number, number][] {
  // Constrainautor needs unique points (and chokes on near-duplicates, so
  // points closer than ~1e-6 of the coordinate scale are merged).
  let span = 0
  for (const [x, y] of points) span = Math.max(span, Math.abs(x), Math.abs(y))
  const q = 1e6 / Math.max(span, 1e-9)
  const uniq = new Map<string, number>()
  const remap = new Int32Array(points.length)
  const upts: [number, number][] = []
  const back: number[] = []
  points.forEach((p, i) => {
    const key = `${Math.round(p[0] * q)},${Math.round(p[1] * q)}`
    const e = uniq.get(key)
    if (e === undefined) {
      uniq.set(key, upts.length)
      remap[i] = upts.length
      back.push(i)
      upts.push(p)
    } else remap[i] = e
  })
  try {
    const del = Delaunator.from(upts)
    const con = new Constrainautor(del)
    for (const [a, b] of edges) {
      const ra = remap[a]
      const rb = remap[b]
      if (ra === rb) continue
      if (!lenient) con.constrainOne(ra, rb)
      else {
        try {
          con.constrainOne(ra, rb)
        } catch {
          // leave this edge unconstrained
        }
      }
    }
    const out: [number, number, number][] = []
    const T = del.triangles
    for (let t = 0; t < T.length; t += 3) {
      const i = back[T[t]]
      const j = back[T[t + 1]]
      const k = back[T[t + 2]]
      if (inside(i, j, k)) out.push([i, j, k])
    }
    return out
  } catch {
    try {
      const uedges = edges.map(([a, b]) => [remap[a], remap[b]] as [number, number]).filter(([a, b]) => a !== b)
      const tris = cdt2d(upts, uedges, { exterior: false }) as [number, number, number][]
      return tris.map(([i, j, k]) => [back[i], back[j], back[k]] as [number, number, number]).filter(([i, j, k]) => inside(i, j, k))
    } catch {
      return []
    }
  }
}

export function meshPolygon(
  surface: ParamSurface,
  poly: Polygon,
  opts: {
    boundary?: number
    interior?: number
    /**
     * A flat map of the region to choose the triangles in. Without one the parameters are scaled
     * by their typical size, which suits a patch of ordinary proportions but not one that takes in
     * a pole of the surface, where a whole edge of the parameter domain is a single point.
     */
    plane?: (u: number, v: number) => [number, number]
  } = {},
): PieceMesh {
  const hb = opts.boundary ?? 4
  const hi = opts.interior ?? 8
  const F = (u: number, v: number) => surface.eval(u, v)

  // 1. Resample rings
  const pts: [number, number][] = []
  const edges: [number, number][] = []
  const ringIdx: number[][] = []
  for (const ringIn of poly) {
    const ring = ringIn.slice()
    const a0 = ring[0]
    const al = ring[ring.length - 1]
    if (a0[0] === al[0] && a0[1] === al[1]) ring.pop()
    if (ring.length < 3) continue
    const start = pts.length
    const idx: number[] = []
    for (let e = 0; e < ring.length; e++) {
      const a = ring[e]
      const b = ring[(e + 1) % ring.length]
      const pa = F(a[0], a[1])
      const pb = F(b[0], b[1])
      const pm = F((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
      const L = d3(pa, pm) + d3(pm, pb)
      const n = Math.max(1, Math.ceil(L / hb))
      for (let k = 0; k < n; k++) {
        const t = k / n
        idx.push(pts.length)
        pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])
      }
    }
    for (let k = 0; k < idx.length; k++) edges.push([idx[k], idx[(k + 1) % idx.length]])
    ringIdx.push(idx)
    void start
  }
  const nBoundary = pts.length

  // 2. Local scale factors (mm per parameter unit)
  const su: number[] = []
  const sv: number[] = []
  let minU = Infinity
  let maxU = -Infinity
  let minV = Infinity
  let maxV = -Infinity
  for (const [u, v] of pts) {
    minU = Math.min(minU, u)
    maxU = Math.max(maxU, u)
    minV = Math.min(minV, v)
    maxV = Math.max(maxV, v)
  }
  const du0 = Math.max(1e-4, (maxU - minU) * 0.002)
  const dv0 = Math.max(1e-4, (maxV - minV) * 0.002)
  const scaleAt = (u: number, v: number): [number, number] => {
    const p = F(u, v)
    const a = d3(F(u + du0, v), p) / du0
    const b = d3(F(u, Math.min(v + dv0, maxV + dv0)), p) / dv0
    return [a, b]
  }
  for (let i = 0; i < pts.length; i += Math.max(1, Math.floor(pts.length / 60))) {
    const [a, b] = scaleAt(pts[i][0], pts[i][1])
    if (a > 1e-6) su.push(a)
    if (b > 1e-6) sv.push(b)
  }
  const SU = median(su)
  const SV = median(sv)

  // 3. Interior points
  const bnd = pts.slice()
  const rowStep = hi / Math.max(SV, 1e-6)
  let row = 0
  for (let v = minV + rowStep * 0.5; v < maxV; v += rowStep, row++) {
    let u = minU + (row % 2 ? 0.75 : 0.25) * (hi / Math.max(SU, 1e-6))
    let guard = 0
    while (u < maxU && guard++ < 4000) {
      const [lu, lv] = scaleAt(u, v)
      const stepU = Math.min(hi / Math.max(lu, 1e-3), (maxU - minU) / 2 + 1e-6)
      if (pointInPoly(u, v, poly)) {
        // distance to boundary in local metric
        let ok = true
        const thr2 = (0.6 * hi) ** 2
        for (const [ea, eb] of edges) {
          // distance to the boundary segment, in the local metric
          const ax = (bnd[ea][0] - u) * lu
          const ay = (bnd[ea][1] - v) * lv
          const bx = (bnd[eb][0] - u) * lu
          const by = (bnd[eb][1] - v) * lv
          const dx = bx - ax
          const dy = by - ay
          const l2 = dx * dx + dy * dy
          const t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0
          const cx = ax + t * dx
          const cy = ay + t * dy
          if (cx * cx + cy * cy < thr2) {
            ok = false
            break
          }
        }
        if (ok) pts.push([u, v])
      }
      u += stepU
    }
  }

  // 4. Constrained Delaunay in a roughly isotropic space
  const plane = opts.plane
  const scaled = plane ? pts.map(([u, v]) => plane(u, v)) : pts.map(([u, v]) => [u * SU, v * SV] as [number, number])
  // With a flat map, "inside the region" has to be asked on that map as well: the triangulation is
  // held to the straight lines between the mapped boundary points, and near a pole the middle of a
  // triangle's parameters can lie on the other side of the outline from the triangle itself (the
  // triangles spanning a dip in the outline were kept: long flaps across the lip line).
  const flatRings = plane ? ringIdx.map((idx) => idx.map((i) => scaled[i])) : null
  const tris = constrainedTriangles(scaled, edges, (i, j, k) => {
    if (flatRings) {
      const x = (scaled[i][0] + scaled[j][0] + scaled[k][0]) / 3
      const y = (scaled[i][1] + scaled[j][1] + scaled[k][1]) / 3
      let inside = false
      for (const ring of flatRings) if (pointInRing(x, y, ring)) inside = !inside
      return inside
    }
    const cu = (pts[i][0] + pts[j][0] + pts[k][0]) / 3
    const cv = (pts[i][1] + pts[j][1] + pts[k][1]) / 3
    return pointInPoly(cu, cv, poly)
  })

  // 5. Orient + map to 3D + weld
  const pos3 = pts.map(([u, v]) => F(u, v))
  const key = (p: Vec3) => `${Math.round(p[0] * 2e3)},${Math.round(p[1] * 2e3)},${Math.round(p[2] * 2e3)}`
  const remap = new Int32Array(pts.length)
  const seen = new Map<string, number>()
  const positions: Vec3[] = []
  const param: [number, number][] = []
  for (let i = 0; i < pts.length; i++) {
    const k = key(pos3[i])
    const ex = seen.get(k)
    if (ex !== undefined) {
      remap[i] = ex
    } else {
      remap[i] = positions.length
      seen.set(k, positions.length)
      positions.push(pos3[i])
      param.push(pts[i])
    }
  }
  const triangles: [number, number, number][] = []
  for (const [a, b, c] of tris) {
    const pa = pts[a]
    const pb = pts[b]
    const pc = pts[c]
    const sa = (pb[0] - pa[0]) * (pc[1] - pa[1]) - (pb[1] - pa[1]) * (pc[0] - pa[0])
    let t: [number, number, number] = [remap[a], remap[b], remap[c]]
    if (sa * surface.orientation < 0) t = [t[0], t[2], t[1]]
    if (t[0] === t[1] || t[1] === t[2] || t[0] === t[2]) continue
    const A = positions[t[0]]
    const B = positions[t[1]]
    const C = positions[t[2]]
    const ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2]
    const vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2]
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
    if (area < 1e-6) continue
    triangles.push(t)
  }

  // 6. Compact unreferenced vertices
  const used = new Int32Array(positions.length).fill(-1)
  const outPos: Vec3[] = []
  const outParam: [number, number][] = []
  for (const t of triangles) {
    for (let m = 0; m < 3; m++) {
      if (used[t[m]] < 0) {
        used[t[m]] = outPos.length
        outPos.push(positions[t[m]])
        outParam.push(param[t[m]])
      }
      t[m] = used[t[m]]
    }
  }
  const rings: number[][] = []
  for (const r of ringIdx) {
    const out: number[] = []
    for (const i of r) {
      if (i >= nBoundary) continue
      const w = used[remap[i]]
      if (w < 0) continue
      if (out.length && out[out.length - 1] === w) continue
      out.push(w)
    }
    while (out.length > 1 && out[0] === out[out.length - 1]) out.pop()
    if (out.length >= 3) rings.push(out)
  }
  return { mesh: { positions: outPos, triangles }, param: outParam, rings }
}
