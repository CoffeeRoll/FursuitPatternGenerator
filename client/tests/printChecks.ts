// Measurements of printed parts for the print smoothing tests: the openings, the centre line, symmetry, the
// flat eye beds, deviation from the model's surface, the wall, watertightness and facet angles.
import polygonClipping, { type MultiPolygon } from 'polygon-clipping'
import { HALF_DOMAIN, meshMirrored } from '../src/render/splitHead'
import { boundaryLoops, isWatertight, signedVolume, thicken, weld, type Solid } from '../src/print/solid'
import { buildJawHinge } from '../src/print/jawHinge'
import { buildRegions } from '../src/model/regions'
import { designHead } from '../src/model/designHead'
import type { HeadModel } from '../src/model/headModel'
import type { Design } from '../src/model/design'

type V3 = [number, number, number]
const at = (p: ArrayLike<number>, i: number): V3 => [p[3 * i], p[3 * i + 1], p[3 * i + 2]]

/** The head shell's and the moving jaw's open surface regions (left half), cut as buildPrint cuts them. */
export function printRegions(d: Design, wall = 2.4, inset = 0): { model: HeadModel; headL: MultiPolygon; jawL: MultiPolygon | null } {
  const model = designHead(d)
  const regions = buildRegions(model, d)
  const hinge = regions.jaw ? buildJawHinge(model, regions, wall, inset) : null
  const holes: MultiPolygon = polygonClipping.union(
    [regions.eyes.L],
    ...(regions.neck.length ? [regions.neck] : []),
    ...(regions.jaw ? [[regions.jaw.L] as MultiPolygon] : []),
    ...(hinge ? [[[hinge.shellHole]] as MultiPolygon] : []),
  )
  return { model, headL: polygonClipping.difference(HALF_DOMAIN, holes), jawL: regions.jaw ? [regions.jaw.L] : null }
}

/** The surface as buildPrint meshes it without smoothing. */
export function plainSurface(model: { evalUV(u: number, v: number): V3 }, geomL: MultiPolygon, res: { boundary: number; interior: number }): Solid {
  const m = meshMirrored(model as HeadModel, geomL, res)
  return weld({ positions: m.positions, indices: m.indices }, 1e-3)
}

function segDist(p: V3, a: V3, b: V3): number {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
  const l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2]
  let t = l2 > 0 ? ((p[0] - a[0]) * ab[0] + (p[1] - a[1]) * ab[1] + (p[2] - a[2]) * ab[2]) / l2 : 0
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(p[0] - a[0] - t * ab[0], p[1] - a[1] - t * ab[1], p[2] - a[2] - t * ab[2])
}

/**
 * The openings of `s` against those of `ref`: the number of outlines, how far an outline vertex of `s` is from
 * the outlines of `ref` (mm) and how far an outline vertex of `ref` is from the outline vertices of `s`.
 */
export function openings(ref: Solid, s: Solid): { loops: number; loopsRef: number; off: number; missing: number } {
  const lr = boundaryLoops(ref)
  const ls = boundaryLoops(s)
  const segs: [V3, V3][] = []
  for (const l of lr) for (let k = 0; k < l.length; k++) segs.push([at(ref.positions, l[k]), at(ref.positions, l[(k + 1) % l.length])])
  const pts = ls.flat().map((i) => at(s.positions, i))
  let off = 0
  for (const p of pts) {
    let best = Infinity
    for (const [a, b] of segs) {
      if (Math.abs(p[0] - a[0]) > best + 8 || Math.abs(p[1] - a[1]) > best + 8 || Math.abs(p[2] - a[2]) > best + 8) continue
      best = Math.min(best, segDist(p, a, b))
    }
    off = Math.max(off, best)
  }
  let missing = 0
  for (const l of lr)
    for (const i of l) {
      const q = at(ref.positions, i)
      let best = Infinity
      for (const p of pts) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))
      missing = Math.max(missing, best)
    }
  return { loops: ls.length, loopsRef: lr.length, off, missing }
}

/** Vertices near x = 0 that are not exactly on it, and vertices without an exact mirror image. */
export function symmetry(s: Solid): { centre: number; offCentre: number; unmirrored: number } {
  const P = s.positions
  const key = (x: number, y: number, z: number) => `${Math.round(x * 1e6) + 0},${Math.round(y * 1e6) + 0},${Math.round(z * 1e6) + 0}`
  const set = new Set<string>()
  const n = P.length / 3
  for (let i = 0; i < n; i++) set.add(key(P[3 * i], P[3 * i + 1], P[3 * i + 2]))
  let centre = 0,
    offCentre = 0,
    unmirrored = 0
  for (let i = 0; i < n; i++) {
    const x = P[3 * i]
    if (Math.abs(x) < 1e-6) {
      centre++
      if (x !== 0) offCentre++
    }
    if (!set.has(key(-x, P[3 * i + 1], P[3 * i + 2]))) unmirrored++
  }
  return { centre, offCentre, unmirrored }
}

/** Over the fully flat part of the eye beds: vertices within 0.5 mm of the plane and their largest height off it. */
export function bedFlatness(model: HeadModel, P: ArrayLike<number>, n = P.length / 3): { verts: number; max: number } {
  let verts = 0,
    max = 0
  for (let i = 0; i < n; i++) {
    const b = model.flatBedAt(at(P, i))
    if (!b || Math.abs(b.h) > 0.5) continue
    verts++
    max = Math.max(max, Math.abs(b.h))
  }
  return { verts, max }
}

/**
 * Signed distance from points to the model's surface (mm, + outside), point to plane at the nearest sample of a
 * dense grid over the left half (points on the other side are mirrored first).
 */
export function truthDistance(model: { evalUV(u: number, v: number): ArrayLike<number> }, NU = 300, NV = 700): (p: V3) => number {
  const W = NU + 1
  const S = new Float64Array(3 * W * (NV + 1))
  for (let j = 0; j <= NV; j++)
    for (let i = 0; i <= NU; i++) S.set(Array.from(model.evalUV((Math.PI * i) / NU, j / NV)).slice(0, 3), 3 * (j * W + i))
  const N = new Float64Array(S.length)
  let cx = 0, cy = 0, cz = 0, side = 0
  const n = S.length / 3
  for (let k = 0; k < n; k++) {
    cx += S[3 * k] / n
    cy += S[3 * k + 1] / n
    cz += S[3 * k + 2] / n
    side += Math.sign(S[3 * k])
  }
  let inward = 0
  for (let j = 0; j <= NV; j++)
    for (let i = 0; i <= NU; i++) {
      const k = j * W + i
      const a = j * W + Math.min(NU, i + 1), b = j * W + Math.max(0, i - 1), c = Math.min(NV, j + 1) * W + i, d = Math.max(0, j - 1) * W + i
      const du = [S[3 * a] - S[3 * b], S[3 * a + 1] - S[3 * b + 1], S[3 * a + 2] - S[3 * b + 2]]
      const dv = [S[3 * c] - S[3 * d], S[3 * c + 1] - S[3 * d + 1], S[3 * c + 2] - S[3 * d + 2]]
      const m = [du[1] * dv[2] - du[2] * dv[1], du[2] * dv[0] - du[0] * dv[2], du[0] * dv[1] - du[1] * dv[0]]
      const l = Math.hypot(m[0], m[1], m[2])
      if (l < 1e-9) continue
      N.set([m[0] / l, m[1] / l, m[2] / l], 3 * k)
      if (m[0] * (S[3 * k] - cx) + m[1] * (S[3 * k + 1] - cy) + m[2] * (S[3 * k + 2] - cz) < 0) inward++
    }
  if (inward > n / 2) for (let k = 0; k < N.length; k++) N[k] = -N[k]
  const cell = 3
  const grid = new Map<number, number[]>()
  const ck = (x: number, y: number, z: number) => (Math.floor(x / cell) + 1000) * 4e6 + (Math.floor(y / cell) + 1000) * 2000 + (Math.floor(z / cell) + 1000)
  for (let k = 0; k < n; k++) {
    const key = ck(S[3 * k], S[3 * k + 1], S[3 * k + 2])
    const g = grid.get(key)
    if (g) g.push(k)
    else grid.set(key, [k])
  }
  const sgn = Math.sign(side) || 1
  return (q: V3) => {
    const p: V3 = Math.sign(q[0]) === -sgn ? [-q[0], q[1], q[2]] : q
    let best = Infinity, bk = -1
    for (let r = 1; r <= 3 && bk < 0; r++)
      for (let dx = -r; dx <= r; dx++)
        for (let dy = -r; dy <= r; dy++)
          for (let dz = -r; dz <= r; dz++)
            for (const k of grid.get(ck(p[0] + dx * cell, p[1] + dy * cell, p[2] + dz * cell)) ?? []) {
              const d = (p[0] - S[3 * k]) ** 2 + (p[1] - S[3 * k + 1]) ** 2 + (p[2] - S[3 * k + 2]) ** 2
              if (d < best) {
                best = d
                bk = k
              }
            }
    if (bk < 0) return Infinity
    const e = [p[0] - S[3 * bk], p[1] - S[3 * bk + 1], p[2] - S[3 * bk + 2]]
    const nn = [N[3 * bk], N[3 * bk + 1], N[3 * bk + 2]]
    return nn[0] || nn[1] || nn[2] ? e[0] * nn[0] + e[1] * nn[1] + e[2] * nn[2] : Math.sqrt(best)
  }
}

/** Distances of the vertices from a surface (mm): mean signed, mean, 99th percentile and max of |d|; also within `near` of `mask`. */
export function deviation(dist: (p: V3) => number, P: ArrayLike<number>, mask?: (i: number) => boolean): { signed: number; mean: number; p99: number; max: number; maxMasked: number } {
  const n = P.length / 3
  const a = new Float64Array(n)
  let s = 0, m = 0, mm = 0
  for (let i = 0; i < n; i++) {
    const d = dist(at(P, i))
    s += d
    a[i] = Math.abs(d)
    m = Math.max(m, a[i])
    if (mask?.(i)) mm = Math.max(mm, a[i])
  }
  const mean = a.reduce((x, y) => x + y, 0) / n
  a.sort()
  return { signed: s / n, mean, p99: a[Math.floor(0.99 * (n - 1))], max: m, maxMasked: mm }
}

/** Vertices within `r` mm of an outline vertex (an opening). */
export function nearOutline(s: Solid, r: number): (i: number) => boolean {
  const pts = boundaryLoops(s).flat().map((i) => at(s.positions, i))
  const grid = new Map<string, V3[]>()
  const ck = (x: number, y: number, z: number) => `${Math.floor(x / r)},${Math.floor(y / r)},${Math.floor(z / r)}`
  for (const p of pts) {
    const k = ck(p[0], p[1], p[2])
    const g = grid.get(k)
    if (g) g.push(p)
    else grid.set(k, [p])
  }
  return (i: number) => {
    const p = at(s.positions, i)
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const q of grid.get(ck(p[0] + dx * r, p[1] + dy * r, p[2] + dz * r)) ?? []) if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < r) return true
    return false
  }
}

/** Largest angle between the facets of neighbouring triangles (deg) and the number of near-zero-area triangles. */
export function facets(P: ArrayLike<number>, idx: ArrayLike<number>, keep: (t: number) => boolean = () => true): { maxDihedral: number; degenerate: number } {
  const first = new Map<number, number>()
  const nrm: V3[] = []
  let degenerate = 0,
    maxDihedral = 0
  const K = 4194304
  for (let t = 0; 3 * t < idx.length; t++) {
    const a = at(P, idx[3 * t]),
      b = at(P, idx[3 * t + 1]),
      c = at(P, idx[3 * t + 2])
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
      v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const l = Math.hypot(...n)
    if (l < 2e-4) degenerate++
    nrm.push([n[0] / (l || 1), n[1] / (l || 1), n[2] / (l || 1)])
    if (!keep(t)) continue
    for (let k = 0; k < 3; k++) {
      const i = idx[3 * t + k],
        j = idx[3 * t + ((k + 1) % 3)]
      const key = i < j ? i * K + j : j * K + i
      const f = first.get(key)
      if (f === undefined) first.set(key, t)
      else {
        const m = nrm[f]
        const cos = Math.max(-1, Math.min(1, m[0] * nrm[t][0] + m[1] * nrm[t][1] + m[2] * nrm[t][2]))
        maxDihedral = Math.max(maxDihedral, (Math.acos(cos) * 180) / Math.PI)
      }
    }
  }
  return { maxDihedral, degenerate }
}

/**
 * The shell made from an open surface (outer vertices first, then the inner copy): watertight, outward volume,
 * the facets of the outer and inner surfaces, and the thinnest wall (inner vertex to the nearest outer vertex).
 */
export function shell(surface: Solid, wall: number, inset = 0, normalPasses: number | ArrayLike<number> = 4) {
  const sh = thicken(surface, wall, inset, normalPasses)
  const n = surface.positions.length / 3
  const I = sh.indices
  const outer = facets(sh.positions, I, (t) => I[3 * t] < n && I[3 * t + 1] < n && I[3 * t + 2] < n)
  const inner = facets(sh.positions, I, (t) => I[3 * t] >= n && I[3 * t + 1] >= n && I[3 * t + 2] >= n)
  const cell = Math.max(3, wall + 1)
  const grid = new Map<number, number[]>()
  const ck = (x: number, y: number, z: number) => (Math.floor(x / cell) + 1000) * 4e6 + (Math.floor(y / cell) + 1000) * 2000 + (Math.floor(z / cell) + 1000)
  for (let i = 0; i < n; i++) {
    const k = ck(sh.positions[3 * i], sh.positions[3 * i + 1], sh.positions[3 * i + 2])
    const g = grid.get(k)
    if (g) g.push(i)
    else grid.set(k, [i])
  }
  let thinnest = Infinity
  for (let i = n; i < 2 * n; i++) {
    const p = at(sh.positions, i)
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++)
          for (const j of grid.get(ck(p[0] + dx * cell, p[1] + dy * cell, p[2] + dz * cell)) ?? [])
            thinnest = Math.min(thinnest, Math.hypot(p[0] - sh.positions[3 * j], p[1] - sh.positions[3 * j + 1], p[2] - sh.positions[3 * j + 2]))
  }
  return { watertight: isWatertight(sh), volume: signedVolume(sh), outer, inner, thinnest, degenerate: facets(sh.positions, I).degenerate }
}

/** Signed volume enclosed by a triangle mesh (mm³, positive when its triangles face outward). */
export function volumeOf(P: ArrayLike<number>, I: ArrayLike<number>): number {
  let v = 0
  for (let t = 0; t < I.length; t += 3) {
    const a = at(P, I[t]),
      b = at(P, I[t + 1]),
      c = at(P, I[t + 2])
    v += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])
  }
  return v / 6
}
