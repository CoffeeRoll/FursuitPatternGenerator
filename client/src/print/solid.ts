import { constrainedTriangles } from '../pattern/meshPiece'
import { type Vec3, cross, normalize } from '../geometry/vec'

/**
 * A triangle mesh for 3D printing: flat xyz positions and counter-clockwise
 * (outward facing) triangles. Closed ("watertight") meshes are solids.
 */
export interface Solid {
  positions: number[]
  indices: number[]
}

const P = (s: Solid, i: number): Vec3 => [s.positions[3 * i], s.positions[3 * i + 1], s.positions[3 * i + 2]]

/** Merge vertices closer than tol and drop triangles that collapse. */
export function weld(s: Solid, tol = 1e-3): Solid {
  const cell = tol * 4
  const out: number[] = []
  const remap = new Int32Array(s.positions.length / 3)
  const n = s.positions.length / 3
  // Cells are keyed by an exact integer when the mesh spans fewer than 2^17 cells per axis (much faster
  // than string keys; the same cells, buckets and search order, so the same result), else by string.
  const lo = [Infinity, Infinity, Infinity]
  const hi = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < 3 * n; i++) {
    const c = Math.floor(s.positions[i] / cell)
    if (c < lo[i % 3]) lo[i % 3] = c
    if (c > hi[i % 3]) hi[i % 3] = c
  }
  const span = 131072
  const numeric = [0, 1, 2].every((k) => hi[k] - lo[k] + 3 < span)
  const key = numeric
    ? (cx: number, cy: number, cz: number) => ((cx - lo[0] + 1) * span + (cy - lo[1] + 1)) * span + (cz - lo[2] + 1)
    : (cx: number, cy: number, cz: number) => `${cx},${cy},${cz}`
  const grid = new Map<number | string, number[]>()
  for (let i = 0; i < n; i++) {
    const x = s.positions[3 * i]
    const y = s.positions[3 * i + 1]
    const z = s.positions[3 * i + 2]
    const cx = Math.floor(x / cell)
    const cy = Math.floor(y / cell)
    const cz = Math.floor(z / cell)
    let found = -1
    search: for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const bucket = grid.get(key(cx + dx, cy + dy, cz + dz))
          if (!bucket) continue
          for (const j of bucket) {
            if (Math.abs(out[3 * j] - x) <= tol && Math.abs(out[3 * j + 1] - y) <= tol && Math.abs(out[3 * j + 2] - z) <= tol) {
              found = j
              break search
            }
          }
        }
    if (found < 0) {
      found = out.length / 3
      out.push(x, y, z)
      const k = key(cx, cy, cz)
      const b = grid.get(k)
      if (b) b.push(found)
      else grid.set(k, [found])
    }
    remap[i] = found
  }
  const indices: number[] = []
  for (let t = 0; t < s.indices.length; t += 3) {
    const a = remap[s.indices[t]]
    const b = remap[s.indices[t + 1]]
    const c = remap[s.indices[t + 2]]
    if (a === b || b === c || a === c) continue
    indices.push(a, b, c)
  }
  return compact({ positions: out, indices })
}

/** Remove unused vertices. */
export function compact(s: Solid): Solid {
  const map = new Int32Array(s.positions.length / 3).fill(-1)
  const positions: number[] = []
  const indices = s.indices.map((i) => {
    let j = map[i]
    if (j < 0) {
      j = positions.length / 3
      map[i] = j
      positions.push(s.positions[3 * i], s.positions[3 * i + 1], s.positions[3 * i + 2])
    }
    return j
  })
  return { positions, indices }
}

export function merge(...parts: Solid[]): Solid {
  const positions: number[] = []
  const indices: number[] = []
  for (const p of parts) {
    const base = positions.length / 3
    // one at a time: spreading a large mesh into push overflows the call stack
    for (const v of p.positions) positions.push(v)
    for (const i of p.indices) indices.push(i + base)
  }
  return { positions, indices }
}

/** Area-weighted vertex normals. */
export function vertexNormals(s: Solid): Vec3[] {
  const n = s.positions.length / 3
  const acc: Vec3[] = Array.from({ length: n }, () => [0, 0, 0] as Vec3)
  for (let t = 0; t < s.indices.length; t += 3) {
    const a = s.indices[t]
    const b = s.indices[t + 1]
    const c = s.indices[t + 2]
    const pa = P(s, a)
    const pb = P(s, b)
    const pc = P(s, c)
    const f = cross([pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]], [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]])
    for (const i of [a, b, c]) {
      acc[i][0] += f[0]
      acc[i][1] += f[1]
      acc[i][2] += f[2]
    }
  }
  return acc.map((v) => normalize(v))
}

/**
 * Average each normal with its neighbours' a few times. Offsetting along
 * smoothed normals folds less at sharp creases (e.g. where the lip meets the nose).
 */
export function smoothNormals(s: Solid, normals: Vec3[], iterations: number): Vec3[] {
  const n = normals.length
  const nbrs: Set<number>[] = Array.from({ length: n }, () => new Set<number>())
  for (let t = 0; t < s.indices.length; t += 3) {
    const a = s.indices[t]
    const b = s.indices[t + 1]
    const c = s.indices[t + 2]
    nbrs[a].add(b).add(c)
    nbrs[b].add(a).add(c)
    nbrs[c].add(a).add(b)
  }
  let cur = normals
  for (let it = 0; it < iterations; it++) {
    cur = cur.map((v, i) => {
      const acc: Vec3 = [v[0], v[1], v[2]]
      for (const j of nbrs[i]) {
        acc[0] += cur[j][0]
        acc[1] += cur[j][1]
        acc[2] += cur[j][2]
      }
      return normalize(acc)
    })
  }
  return cur
}

const edgeKey = (a: number, b: number) => a * 4294967296 + b

/** Outgoing directed edges per vertex (a -> b for every triangle corner a), in triangle order. */
function outEdges(indices: number[]): { nv: number; start: Int32Array; to: Int32Array } {
  let nv = 0
  for (const i of indices) if (i + 1 > nv) nv = i + 1
  const start = new Int32Array(nv + 1)
  for (const i of indices) start[i + 1]++
  for (let i = 0; i < nv; i++) start[i + 1] += start[i]
  const fill = start.slice(0, nv)
  const to = new Int32Array(indices.length)
  for (let t = 0; t < indices.length; t++) to[fill[indices[t]]++] = indices[t - (t % 3) + ((t % 3) + 1) % 3]
  return { nv, start, to }
}

/** Closed loops of boundary edges, each following the triangles' winding. */
export function boundaryLoops(s: Solid): number[][] {
  const idx = s.indices
  const { nv, start, to } = outEdges(idx)
  const has = (a: number, b: number) => {
    for (let f = start[a]; f < start[a + 1]; f++) if (to[f] === b) return true
    return false
  }
  // Boundary edges (no reverse edge) as lists per start vertex, in triangle order; starts in order of appearance.
  const from: number[] = []
  const dest: number[] = []
  const nstart = new Int32Array(nv + 1)
  const order: number[] = []
  const seen = new Uint8Array(nv)
  for (let t = 0; t < idx.length; t++) {
    const a = idx[t]
    const b = idx[t - (t % 3) + ((t % 3) + 1) % 3]
    if (has(b, a)) continue
    from.push(a)
    dest.push(b)
    nstart[a + 1]++
    if (!seen[a]) {
      seen[a] = 1
      order.push(a)
    }
  }
  for (let i = 0; i < nv; i++) nstart[i + 1] += nstart[i]
  const count = new Int32Array(nv)
  const next = new Int32Array(from.length)
  for (let k = 0; k < from.length; k++) next[nstart[from[k]] + count[from[k]]++] = dest[k]
  const pop = (v: number) => next[nstart[v] + --count[v]]
  const loops: number[][] = []
  for (const first of order) {
    while (count[first] > 0) {
      const loop = [first]
      let cur = pop(first)
      let guard = 0
      while (cur !== first && guard++ < 1e6) {
        loop.push(cur)
        if (!count[cur]) break
        cur = pop(cur)
      }
      if (cur === first && loop.length >= 3) loops.push(loop)
    }
  }
  return loops
}

/** True when every edge is shared by exactly two triangles with opposite directions. */
export function isWatertight(s: Solid): boolean {
  const { nv, start, to } = outEdges(s.indices)
  for (let a = 0; a < nv; a++)
    for (let e = start[a]; e < start[a + 1]; e++) {
      const b = to[e]
      for (let f = e + 1; f < start[a + 1]; f++) if (to[f] === b) return false
      let back = 0
      for (let f = start[b]; f < start[b + 1]; f++) if (to[f] === a) back++
      if (back !== 1) return false
    }
  return true
}

export function signedVolume(s: Solid): number {
  let v = 0
  for (let t = 0; t < s.indices.length; t += 3) {
    const a = P(s, s.indices[t])
    const b = P(s, s.indices[t + 1])
    const c = P(s, s.indices[t + 2])
    v += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
  }
  return v
}

/** Flip all triangles. */
export function flip(s: Solid): Solid {
  const indices = s.indices.slice()
  for (let t = 0; t < indices.length; t += 3) {
    const x = indices[t + 1]
    indices[t + 1] = indices[t + 2]
    indices[t + 2] = x
  }
  return { positions: s.positions, indices }
}

/** Make a closed mesh face outward (positive volume). */
export function orientOutward(s: Solid): Solid {
  return signedVolume(s) < 0 ? flip(s) : s
}

/**
 * Close planar (or nearly planar) boundary loops with flat caps facing
 * `outward`. Loops inside other loops become holes (even-odd).
 */
export function capLoops(s: Solid, loops: number[][], outward: Vec3): Solid {
  if (!loops.length) return s
  const n = normalize(outward)
  const helper: Vec3 = Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]
  const e1 = normalize(cross(helper, n))
  const e2 = cross(n, e1)
  const points: [number, number][] = []
  const ids: number[] = []
  const edges: [number, number][] = []
  const rings: [number, number][][] = []
  for (const loop of loops) {
    const start = points.length
    const ring: [number, number][] = []
    loop.forEach((vi, k) => {
      const p = P(s, vi)
      const q: [number, number] = [p[0] * e1[0] + p[1] * e1[1] + p[2] * e1[2], p[0] * e2[0] + p[1] * e2[1] + p[2] * e2[2]]
      points.push(q)
      ring.push(q)
      ids.push(vi)
      edges.push([start + k, start + ((k + 1) % loop.length)])
    })
    rings.push(ring)
  }
  const inside = (i: number, j: number, k: number) => {
    const x = (points[i][0] + points[j][0] + points[k][0]) / 3
    const y = (points[i][1] + points[j][1] + points[k][1]) / 3
    let c = false
    for (const r of rings) {
      for (let a = 0, b = r.length - 1; a < r.length; b = a++) {
        if (r[a][1] > y !== r[b][1] > y && x < ((r[b][0] - r[a][0]) * (y - r[a][1])) / (r[b][1] - r[a][1]) + r[a][0]) c = !c
      }
    }
    return c
  }
  // Keep every triangle for now: the triangulator's winding is consistent
  // (robust predicates), so decide inside/outside and facing from topology
  // where possible rather than from (possibly degenerate) sliver geometry.
  const tris = constrainedTriangles(points, edges, () => true, true)
  const area2 = (i: number, j: number, k: number) =>
    (points[j][0] - points[i][0]) * (points[k][1] - points[i][1]) - (points[j][1] - points[i][1]) * (points[k][0] - points[i][0])
  let best = 0
  for (const [i, j, k] of tris) {
    const a = area2(i, j, k)
    if (Math.abs(a) > Math.abs(best)) best = a
  }
  // (e1, e2, n) is right-handed: counter-clockwise in 2D faces along n.
  const flipAll = best < 0
  // Mesh boundary edges run a->b; an inside cap triangle uses them as b->a.
  const loopDir = new Set<string>()
  for (const loop of loops) for (let k = 0; k < loop.length; k++) loopDir.add(`${loop[k]},${loop[(k + 1) % loop.length]}`)
  // Seed inside/outside from triangles on loop edges, then flood across
  // edges that are not on a loop (the loops separate inside from outside).
  const oriented = tris.map((t) => (flipAll ? [t[0], t[2], t[1]] : t) as [number, number, number])
  const label = new Int8Array(oriented.length)
  const byEdge = new Map<string, number[]>()
  const ukey = (x: number, y: number) => (x < y ? `${x},${y}` : `${y},${x}`)
  oriented.forEach(([i, j, k], t) => {
    const A = ids[i]
    const B = ids[j]
    const C = ids[k]
    let verdict = 0
    for (const [x, y] of [
      [A, B],
      [B, C],
      [C, A],
    ]) {
      if (loopDir.has(`${y},${x}`)) verdict++
      else if (loopDir.has(`${x},${y}`)) verdict--
      else {
        const key = ukey(x, y)
        const l = byEdge.get(key)
        if (l) l.push(t)
        else byEdge.set(key, [t])
      }
    }
    label[t] = Math.sign(verdict)
  })
  const queue: number[] = []
  label.forEach((l, t) => l !== 0 && queue.push(t))
  while (queue.length) {
    const t = queue.pop()!
    const [i, j, k] = oriented[t]
    for (const [x, y] of [
      [ids[i], ids[j]],
      [ids[j], ids[k]],
      [ids[k], ids[i]],
    ]) {
      for (const u of byEdge.get(ukey(x, y)) ?? []) {
        if (label[u] === 0) {
          label[u] = label[t]
          queue.push(u)
        }
      }
    }
  }
  const indices = s.indices.slice()
  oriented.forEach(([i, j, k], t) => {
    const A = ids[i]
    const B = ids[j]
    const C = ids[k]
    if (A === B || B === C || A === C) return
    const isIn = label[t] !== 0 ? label[t] > 0 : inside(i, j, k)
    if (isIn) indices.push(A, B, C)
  })
  return { positions: s.positions, indices }
}

/**
 * Turn an open surface into a solid shell of the given wall thickness:
 * the surface is moved `inset` mm inward, an inner copy `wall` mm further in,
 * and every opening gets a rim joining the two. `floor` (with given directions): the least wall at a spot, given the outer
 * layer's point there; the result then also says how many inner vertices stay more than .05 mm `thinner` than that.
 */
export function thicken(surface: Solid, wall: number, inset = 0, normals: number | ArrayLike<number> = 4, floor?: (x: number, y: number, z: number) => number): Solid & { thinner?: number } {
  const n = surface.positions.length / 3
  // the offset direction per vertex: given, or the vertex normals averaged with their neighbours' `normals` times
  let dir: ArrayLike<number>
  if (typeof normals === 'number') {
    const sm = smoothNormals(surface, vertexNormals(surface), normals)
    const d = new Float64Array(3 * n)
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) d[3 * i + k] = sm[i][k]
    dir = d
  } else dir = normals
  let thinner: number | undefined
  const positions: number[] = new Array(n * 6)
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const p = surface.positions[3 * i + k]
      const nn = dir[3 * i + k]
      positions[3 * i + k] = p - nn * inset
      positions[3 * (n + i) + k] = p - nn * (inset + wall)
    }
  }
  // with given directions (a finely meshed, smoothed surface): undo the folds the offset makes where it is
  // deeper than a crease is round, as the unsmoothed shell's coarse triangles do not show them
  if (typeof normals !== 'number') {
    // (the inner layer against the outer one, so that the wall does not turn inside out between them)
    if (inset > 0) untangle(positions, surface, 0, dir)
    untangle(positions, surface, n, dir, inset > 0 ? positions : surface.positions)
    // (and no thinner than the unsmoothed shell's wall at the same spot)
    if (floor) thinner = keepWall(positions, surface, dir, wall, floor)
  }
  const indices: number[] = surface.indices.slice()
  for (let t = 0; t < surface.indices.length; t += 3) {
    indices.push(surface.indices[t] + n, surface.indices[t + 2] + n, surface.indices[t + 1] + n)
  }
  for (const loop of boundaryLoops(surface)) {
    for (let k = 0; k < loop.length; k++) {
      const a = loop[k]
      const b = loop[(k + 1) % loop.length]
      // outer edge a->b is used by the surface; the rim uses b->a
      indices.push(b, a, a + n, b, a + n, b + n)
    }
  }
  return thinner === undefined ? { positions, indices } : { positions, indices, thinner }
}

/**
 * Relax an offset copy of a surface (positions from vertex `base` on) where its triangles tilt far from the
 * surface's own (turned over, or pleated): those triangles and two rings around them move toward their
 * neighbours' mean, only across their offset direction `dir` (so the wall keeps its depth), a few rounds, until
 * none is left. Vertices on the surface's openings stay put. `S`: the positions the triangles are compared with
 * (the surface's, or another layer's at the start of `positions`).
 */
function untangle(positions: number[], surface: Solid, base: number, dir: ArrayLike<number>, S: ArrayLike<number> = surface.positions) {
  const I = surface.indices
  const n = surface.positions.length / 3
  const nt = I.length / 3
  const turned = (t: number): boolean => {
    const a = I[3 * t],
      b = I[3 * t + 1],
      c = I[3 * t + 2]
    const f = (P: ArrayLike<number>, o: number) => {
      const ux = P[3 * (b + o)] - P[3 * (a + o)],
        uy = P[3 * (b + o) + 1] - P[3 * (a + o) + 1],
        uz = P[3 * (b + o) + 2] - P[3 * (a + o) + 2]
      const vx = P[3 * (c + o)] - P[3 * (a + o)],
        vy = P[3 * (c + o) + 1] - P[3 * (a + o) + 1],
        vz = P[3 * (c + o) + 2] - P[3 * (a + o) + 2]
      return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    }
    const p = f(S, 0)
    const q = f(positions, base)
    // more than about 66 deg from the surface triangle's normal (or turned over)
    return p[0] * q[0] + p[1] * q[1] + p[2] * q[2] <= 0.4 * Math.hypot(p[0], p[1], p[2]) * Math.hypot(q[0], q[1], q[2])
  }
  let first = -1
  for (let t = 0; t < nt && first < 0; t++) if (turned(t)) first = t
  if (first < 0) return
  // neighbours (CSR) and the vertices on openings (edges used once)
  const deg = new Int32Array(n + 1)
  for (let k = 0; k < I.length; k++) deg[I[k] + 1] += 2
  for (let i = 0; i < n; i++) deg[i + 1] += deg[i]
  const nb = new Int32Array(deg[n])
  const fill = deg.slice(0, n)
  for (let t = 0; t < nt; t++)
    for (let e = 0; e < 3; e++) {
      const a = I[3 * t + e],
        b = I[3 * t + ((e + 1) % 3)]
      nb[fill[a]++] = b
      nb[fill[b]++] = a
    }
  const fixed = new Uint8Array(n)
  for (const loop of boundaryLoops(surface)) for (const v of loop) fixed[v] = 1
  const mark = new Uint8Array(n)
  for (let round = 0; round < 30; round++) {
    mark.fill(0)
    let any = false
    for (let t = first; t < nt; t++)
      if (turned(t)) {
        any = true
        mark[I[3 * t]] = mark[I[3 * t + 1]] = mark[I[3 * t + 2]] = 1
      }
    if (!any) return
    for (let ring = 0; ring < 2; ring++) {
      const grow: number[] = []
      for (let i = 0; i < n; i++) if (mark[i]) for (let k = deg[i]; k < deg[i + 1]; k++) if (!mark[nb[k]]) grow.push(nb[k])
      for (const j of grow) mark[j] = 1
    }
    for (let it = 0; it < 5; it++)
      for (let i = 0; i < n; i++) {
        if (!mark[i] || fixed[i]) continue
        let x = 0,
          y = 0,
          z = 0
        for (let k = deg[i]; k < deg[i + 1]; k++) {
          const j = 3 * (nb[k] + base)
          x += positions[j]
          y += positions[j + 1]
          z += positions[j + 2]
        }
        const m = deg[i + 1] - deg[i]
        const o = 3 * (i + base)
        let dx = x / m - positions[o],
          dy = y / m - positions[o + 1],
          dz = z / m - positions[o + 2]
        // drop the part of the move along the offset direction
        const ux = dir[3 * i],
          uy = dir[3 * i + 1],
          uz = dir[3 * i + 2]
        const uu = ux * ux + uy * uy + uz * uz
        if (uu > 1e-12) {
          const a = (dx * ux + dy * uy + dz * uz) / uu
          dx -= a * ux
          dy -= a * uy
          dz -= a * uz
        }
        positions[o] += dx
        positions[o + 1] += dy
        positions[o + 2] += dz
      }
    first = 0
  }
}

/**
 * Keep the wall of a thickened, finely meshed surface (outer layer = vertices 0..n-1 of `positions`, inner layer
 * n..2n-1) at least as thick as `floor` (outer point) says, the wall of the unsmoothed shell at the same spot: where the
 * fine outer layer bends toward an inner vertex between the coarse offset directions (a groove beside an opening, a
 * mouth corner), or `untangle` moved it, the vertex is pushed deeper along its own direction while that helps.
 * Rim vertices too: the rim face gets deeper along the direction,
 * the opening's outline and its footprint stay. Returns how many vertices are still more than .05 mm short of it.
 */
function keepWall(positions: number[], surface: Solid, dir: ArrayLike<number>, wall: number, floor: (x: number, y: number, z: number) => number): number {
  const n = surface.positions.length / 3
  const outer = triangleDistance(positions, surface.indices, wall)
  const q = outer.q
  const dist = outer.near
  let short = 0
  const push = new Float64Array(n)
  const before = positions.slice(3 * n)
  for (let i = 0; i < n; i++) {
    const o = 3 * (n + i)
    let x = positions[o],
      y = positions[o + 1],
      z = positions[o + 2]
    let w = dist(x, y, z)
    const ux = dir[3 * i],
      uy = dir[3 * i + 1],
      uz = dir[3 * i + 2]
    const l = Math.hypot(ux, uy, uz)
    if (!(l > 1e-9) || w >= wall - 0.01) continue
    const target = Math.min(floor(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]), wall) - 0.01
    if (!(target > 0) || w >= target) continue
    let moved = 0
    for (let it = 0; it < 8 && w < target && moved < wall; it++) {
      // the distance grows along -dir at the rate cos(angle between -dir and the way from the nearest point)
      const rate = w > 1e-9 ? -((x - q[0]) * ux + (y - q[1]) * uy + (z - q[2]) * uz) / (w * l) : 1
      let s = Math.min((target + 0.005 - w) / Math.max(0.3, rate), wall - moved)
      let nx = x - (s * ux) / l,
        ny = y - (s * uy) / l,
        nz = z - (s * uz) / l
      let nw = dist(nx, ny, nz)
      if (rate < 0.1) {
        // (the nearest point is to one side, so the wall grows only further in, if at all: look twice as deep, and
        // twice again, for the first depth that reaches the target, else take the one that gains most)
        let gain = -Infinity
        for (let t = s; ; t = Math.min(2 * t, wall - moved)) {
          const v = dist(x - (t * ux) / l, y - (t * uy) / l, z - (t * uz) / l)
          if (v > gain) {
            gain = v
            s = t
          }
          if (v >= target || t >= wall - moved) break
        }
        nx = x - (s * ux) / l
        ny = y - (s * uy) / l
        nz = z - (s * uz) / l
        nw = gain
      }
      // only while the wall grows (deeper can bring another part of the outer layer nearer)
      if (!(nw > w)) break
      moved += s
      x = nx
      y = ny
      z = nz
      w = nw
    }
    positions[o] = x
    positions[o + 1] = y
    positions[o + 2] = z
    push[i] = moved
    if (w < target - 0.04) short++
  }
  feather(positions, surface, dir, push, before, dist)
  return short
}

/** How much deeper an inner vertex may stay than its neighbour, per mm between them on the inner layer. */
const FEATHER = 0.15
/** How much deeper than an opening's rim vertex the feathering beside it may go, per mm from the rim. */
const RIM_SLOPE = 0.5

/**
 * Let the neighbours of a vertex `keepWall` pushed deeper follow it down, so that the pushes change at most `FEATHER`
 * mm per mm along the inner layer (as it was before the pushes, `before`): a vertex pushed deeper than the ones beside
 * it tilts the inner triangles around it, and where they already lean far from their outer twins (the inset layers of
 * a tight curve, such as the lip pads') they turn over. Deeper only, along each vertex's own direction, and only where
 * that does not bring the inner layer nearer the outer one.
 */
function feather(positions: number[], surface: Solid, dir: ArrayLike<number>, push: Float64Array, before: number[], dist: (x: number, y: number, z: number) => number) {
  const n = push.length
  const I = surface.indices
  const queue: number[] = []
  for (let i = 0; i < n; i++) if (push[i] > 1e-6) queue.push(i)
  if (!queue.length) return
  // neighbours (CSR)
  const deg = new Int32Array(n + 1)
  for (let k = 0; k < I.length; k++) deg[I[k] + 1] += 2
  for (let i = 0; i < n; i++) deg[i + 1] += deg[i]
  const nb = new Int32Array(deg[n])
  const fill = deg.slice(0, n)
  for (let t = 0; t < I.length; t += 3)
    for (let e = 0; e < 3; e++) {
      const a = I[t + e],
        b = I[t + ((e + 1) % 3)]
      nb[fill[a]++] = b
      nb[fill[b]++] = a
    }
  // (a work list from the pushed vertices: the pushes are under a wall, so they reach a few edges at most)
  const need = push.slice()
  const queued = new Uint8Array(n)
  for (const i of queue) queued[i] = 1
  for (let h = 0; h < queue.length; h++) {
    const a = queue[h]
    queued[a] = 0
    for (let k = deg[a]; k < deg[a + 1]; k++) {
      const b = nb[k]
      const v = need[a] - FEATHER * Math.hypot(before[3 * a] - before[3 * b], before[3 * a + 1] - before[3 * b + 1], before[3 * a + 2] - before[3 * b + 2])
      if (v > need[b] + 1e-9) {
        need[b] = v
        if (!queued[b]) {
          queued[b] = 1
          queue.push(b)
        }
      }
    }
  }
  // An opening's rim vertices keep their own push (deeper, the opening's inner edge would come nearer the part that
  // fits it, such as the jaw in the head's jaw opening), and the feathering beside them rises from there by at most
  // RIM_SLOPE mm per mm: a step from the rim to its feathered neighbours turns the triangles beside the rim, where the
  // inset inner layer leans far from its outer twin (a ceiling as gentle as FEATHER turns some a few edges further in
  // instead, where `keepWall`'s own pushes then stand out from it).
  // (the ceiling only matters below the deepest feathered need)
  let top = 0
  for (let i = 0; i < n; i++) if (need[i] > push[i] + 1e-9 && need[i] > top) top = need[i]
  if (!(top > 0)) return
  const cap = new Float64Array(n).fill(Infinity)
  const ring: number[] = []
  const onRim = new Uint8Array(n)
  for (const loop of boundaryLoops(surface))
    for (const v of loop) {
      cap[v] = push[v]
      onRim[v] = 1
      ring.push(v)
      queued[v] = 1
    }
  for (let h = 0; h < ring.length; h++) {
    const a = ring[h]
    queued[a] = 0
    for (let k = deg[a]; k < deg[a + 1]; k++) {
      const b = nb[k]
      const v = cap[a] + RIM_SLOPE * Math.hypot(before[3 * a] - before[3 * b], before[3 * a + 1] - before[3 * b + 1], before[3 * a + 2] - before[3 * b + 2])
      if (v < cap[b] - 1e-9 && v < top) {
        cap[b] = v
        if (!queued[b]) {
          queued[b] = 1
          ring.push(b)
        }
      }
    }
  }
  // A push of `keepWall`'s own that stands out above that ceiling (a deep one a few edges from an opening, as under a
  // thick wall, or at Draft detail, where the floor's pushes reach most of a wall) raises the ceiling around it: its
  // neighbours, but not the rim, may follow it down at RIM_SLOPE mm per mm, so that it is not left standing out from
  // them as a step that turns the triangles around it over.
  const lift: number[] = []
  for (let i = 0; i < n; i++)
    if (push[i] > cap[i] + 1e-9) {
      cap[i] = push[i]
      lift.push(i)
      queued[i] = 1
    }
  for (let h = 0; h < lift.length; h++) {
    const a = lift[h]
    queued[a] = 0
    for (let k = deg[a]; k < deg[a + 1]; k++) {
      const b = nb[k]
      if (onRim[b]) continue
      const v = cap[a] - RIM_SLOPE * Math.hypot(before[3 * a] - before[3 * b], before[3 * a + 1] - before[3 * b + 1], before[3 * a + 2] - before[3 * b + 2])
      if (v > cap[b] + 1e-9) {
        cap[b] = v
        if (!queued[b]) {
          queued[b] = 1
          lift.push(b)
        }
      }
    }
  }
  for (let i = 0; i < n; i++) need[i] = Math.max(push[i], Math.min(need[i], cap[i]))
  for (let i = 0; i < n; i++) {
    const extra = need[i] - push[i]
    const l = Math.hypot(dir[3 * i], dir[3 * i + 1], dir[3 * i + 2])
    if (!(extra > 1e-9) || !(l > 1e-9)) continue
    const o = 3 * (n + i)
    const x = positions[o] - (extra * dir[3 * i]) / l,
      y = positions[o + 1] - (extra * dir[3 * i + 1]) / l,
      z = positions[o + 2] - (extra * dir[3 * i + 2]) / l
    // (deeper can bring another part of the outer layer nearer, on a thin part: keep the wall there)
    if (dist(x, y, z) < dist(positions[o], positions[o + 1], positions[o + 2]) - 1e-9) continue
    positions[o] = x
    positions[o + 1] = y
    positions[o + 2] = z
  }
}

/**
 * Faults of a shell that `thicken` built from `surface`, for the safety net that compares a smoothed shell with the
 * unsmoothed one: inner triangles turned over against their outer twins, touching an opening's rim (`beside`) or not
 * (`away`), and triangles with next to no area (`degenerate`, twice the area under 2e-4 mm²).
 */
export function shellFaults(surface: Solid, shell: Solid): { away: number; beside: number; degenerate: number } {
  const n = surface.positions.length / 3
  const S = surface.indices
  const P = shell.positions
  const I = shell.indices
  const onRim = new Uint8Array(n)
  for (const loop of boundaryLoops(surface)) for (const v of loop) onRim[v] = 1
  const nrm = (a: number, b: number, c: number, o: number): void => {
    const ux = P[3 * b] - P[3 * a],
      uy = P[3 * b + 1] - P[3 * a + 1],
      uz = P[3 * b + 2] - P[3 * a + 2]
    const vx = P[3 * c] - P[3 * a],
      vy = P[3 * c + 1] - P[3 * a + 1],
      vz = P[3 * c + 2] - P[3 * a + 2]
    tmp[o] = uy * vz - uz * vy
    tmp[o + 1] = uz * vx - ux * vz
    tmp[o + 2] = ux * vy - uy * vx
  }
  const tmp = new Float64Array(6)
  let away = 0,
    beside = 0,
    degenerate = 0
  for (let t = 0; t < S.length; t += 3) {
    const a = S[t],
      b = S[t + 1],
      c = S[t + 2]
    nrm(a, b, c, 0)
    nrm(a + n, b + n, c + n, 3)
    if (tmp[0] * tmp[3] + tmp[1] * tmp[4] + tmp[2] * tmp[5] > 0) continue
    if (onRim[a] || onRim[b] || onRim[c]) beside++
    else away++
  }
  for (let t = 0; t < I.length; t += 3) {
    nrm(I[t], I[t + 1], I[t + 2], 0)
    if (Math.hypot(tmp[0], tmp[1], tmp[2]) < 2e-4) degenerate++
  }
  return { away, beside, degenerate }
}

/**
 * Distances to the triangles `I` of the positions `P` from points closer than `reach` to them: a uniform grid of
 * cells 2 x reach wide, so that a query looks at 8 cells. `near(x, y, z)` returns the distance (Infinity when no
 * triangle is within reach) and leaves the nearest point in `q`, its triangle in `hit[0]`.
 */
export function triangleDistance(P: ArrayLike<number>, I: ArrayLike<number>, reach: number): { near: (x: number, y: number, z: number) => number; q: Float64Array; hit: Int32Array } {
  const h = 2 * reach
  const nt = I.length / 3
  const box = new Float64Array(6 * nt)
  const cells = new Map<number, number[]>()
  // (small integer keys: 1024 cells a side, +-2.4 m at the 2.4 mm wall)
  const key = (x: number, y: number, z: number) => ((x + 512) * 1024 + (y + 512)) * 1024 + (z + 512)
  for (let t = 0; t < nt; t++) {
    for (let k = 0; k < 3; k++) {
      box[6 * t + k] = Infinity
      box[6 * t + 3 + k] = -Infinity
    }
    for (let c = 0; c < 3; c++)
      for (let k = 0; k < 3; k++) {
        const v = P[3 * I[3 * t + c] + k]
        if (v < box[6 * t + k]) box[6 * t + k] = v
        if (v > box[6 * t + 3 + k]) box[6 * t + 3 + k] = v
      }
    for (let x = Math.floor(box[6 * t] / h); x <= Math.floor(box[6 * t + 3] / h); x++)
      for (let y = Math.floor(box[6 * t + 1] / h); y <= Math.floor(box[6 * t + 4] / h); y++)
        for (let z = Math.floor(box[6 * t + 2] / h); z <= Math.floor(box[6 * t + 5] / h); z++) {
          const list = cells.get(key(x, y, z))
          if (list) list.push(t)
          else cells.set(key(x, y, z), [t])
        }
  }
  const stamp = new Int32Array(nt).fill(-1)
  let query = 0
  const q = new Float64Array(3)
  const c = new Float64Array(3)
  const hit = new Int32Array(1)
  const near = (x: number, y: number, z: number): number => {
    query++
    let best = reach * reach
    let found = false
    const fx = x / h,
      fy = y / h,
      fz = z / h
    const cx = Math.floor(fx),
      cy = Math.floor(fy),
      cz = Math.floor(fz)
    // the ball of radius `reach` reaches one neighbour cell per axis: the one on the point's side
    const sx = fx - cx < 0.5 ? -1 : 1,
      sy = fy - cy < 0.5 ? -1 : 1,
      sz = fz - cz < 0.5 ? -1 : 1
    for (let gx = 0; gx < 2; gx++)
      for (let gy = 0; gy < 2; gy++)
        for (let gz = 0; gz < 2; gz++) {
          const list = cells.get(key(cx + gx * sx, cy + gy * sy, cz + gz * sz))
          if (!list) continue
          for (const t of list) {
            if (stamp[t] === query) continue
            stamp[t] = query
            const dx = Math.max(box[6 * t] - x, 0, x - box[6 * t + 3]),
              dy = Math.max(box[6 * t + 1] - y, 0, y - box[6 * t + 4]),
              dz = Math.max(box[6 * t + 2] - z, 0, z - box[6 * t + 5])
            if (dx * dx + dy * dy + dz * dz >= best) continue
            const d2 = closestOnTriangle(P, I[3 * t], I[3 * t + 1], I[3 * t + 2], x, y, z, c)
            if (d2 < best) {
              best = d2
              q[0] = c[0]
              q[1] = c[1]
              q[2] = c[2]
              hit[0] = t
              found = true
            }
          }
        }
    return found ? Math.sqrt(best) : Infinity
  }
  return { near, q, hit }
}

/** The point of triangle (a, b, c) of P nearest to (x, y, z), written to `out`; returns its squared distance. */
function closestOnTriangle(P: ArrayLike<number>, a: number, b: number, c: number, x: number, y: number, z: number, out: Float64Array): number {
  const ax = P[3 * a],
    ay = P[3 * a + 1],
    az = P[3 * a + 2]
  const abx = P[3 * b] - ax,
    aby = P[3 * b + 1] - ay,
    abz = P[3 * b + 2] - az
  const acx = P[3 * c] - ax,
    acy = P[3 * c + 1] - ay,
    acz = P[3 * c + 2] - az
  const apx = x - ax,
    apy = y - ay,
    apz = z - az
  // barycentric weights of b and c (Ericson, Real-Time Collision Detection 5.1.5)
  let v = 0,
    w = 0
  const d1 = abx * apx + aby * apy + abz * apz
  const d2 = acx * apx + acy * apy + acz * apz
  const d3 = d1 - (abx * abx + aby * aby + abz * abz)
  const d4 = d2 - (abx * acx + aby * acy + abz * acz)
  const d5 = d1 - (abx * acx + aby * acy + abz * acz)
  const d6 = d2 - (acx * acx + acy * acy + acz * acz)
  const vc = d1 * d4 - d3 * d2
  const vb = d5 * d2 - d1 * d6
  const va = d3 * d6 - d5 * d4
  if (d1 <= 0 && d2 <= 0) {
    // a
  } else if (d3 >= 0 && d4 <= d3) v = 1
  else if (vc <= 0 && d1 >= 0 && d3 <= 0) v = d1 / (d1 - d3)
  else if (d6 >= 0 && d5 <= d6) w = 1
  else if (vb <= 0 && d2 >= 0 && d6 <= 0) w = d2 / (d2 - d6)
  else if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
    w = (d4 - d3) / (d4 - d3 + (d5 - d6))
    v = 1 - w
  } else if (va + vb + vc > 0) {
    v = vb / (va + vb + vc)
    w = vc / (va + vb + vc)
  }
  out[0] = ax + abx * v + acx * w
  out[1] = ay + aby * v + acy * w
  out[2] = az + abz * v + acz * w
  return (x - out[0]) ** 2 + (y - out[1]) ** 2 + (z - out[2]) ** 2
}

/**
 * Cut a closed solid with the plane n.x = d. Returns the part on the positive
 * side and the part on the negative side, each closed with a flat cap.
 */
/**
 * Remove zero-area triangles (three points on a line, as a plane cut through a fine mesh can leave): each one's
 * longest edge is flipped with the triangle across it, so the mesh stays closed and nothing moves. A few rounds;
 * a sliver whose flip would make another one, or an edge the mesh already has, is left as it is.
 */
export function dropSlivers(s: Solid, minArea = 1e-4): Solid {
  const P = s.positions
  const I = s.indices.slice()
  const twice = (a: number, b: number, c: number) => {
    const ux = P[3 * b] - P[3 * a],
      uy = P[3 * b + 1] - P[3 * a + 1],
      uz = P[3 * b + 2] - P[3 * a + 2]
    const vx = P[3 * c] - P[3 * a],
      vy = P[3 * c + 1] - P[3 * a + 1],
      vz = P[3 * c + 2] - P[3 * a + 2]
    return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
  }
  const d2 = (a: number, b: number) => (P[3 * a] - P[3 * b]) ** 2 + (P[3 * a + 1] - P[3 * b + 1]) ** 2 + (P[3 * a + 2] - P[3 * b + 2]) ** 2
  const edges = new Map<number, number>()
  for (let t = 0; t < I.length / 3; t++) for (let k = 0; k < 3; k++) edges.set(edgeKey(I[3 * t + k], I[3 * t + ((k + 1) % 3)]), t)
  for (let round = 0; round < 4; round++) {
    let flips = 0
    for (let t = 0; t < I.length / 3; t++) {
      if (twice(I[3 * t], I[3 * t + 1], I[3 * t + 2]) >= 2 * minArea) continue
      // the longest edge x -> y and the vertex m on it; the triangle across is (y, x, d)
      let k = 0
      for (let j = 1; j < 3; j++) if (d2(I[3 * t + j], I[3 * t + ((j + 1) % 3)]) > d2(I[3 * t + k], I[3 * t + ((k + 1) % 3)])) k = j
      const x = I[3 * t + k],
        y = I[3 * t + ((k + 1) % 3)],
        m = I[3 * t + ((k + 2) % 3)]
      const u = edges.get(edgeKey(y, x))
      if (u === undefined) continue
      let d = -1
      for (let j = 0; j < 3; j++) if (I[3 * u + j] !== x && I[3 * u + j] !== y) d = I[3 * u + j]
      if (d < 0 || d === m || edges.has(edgeKey(m, d)) || edges.has(edgeKey(d, m))) continue
      if (twice(x, d, m) < 2 * minArea || twice(d, y, m) < 2 * minArea) continue
      for (const [a, b] of [[x, y], [y, m], [m, x], [y, x], [x, d], [d, y]]) edges.delete(edgeKey(a, b))
      I.splice(3 * t, 3, x, d, m)
      I.splice(3 * u, 3, d, y, m)
      for (const [a, b, f] of [[x, d, t], [d, m, t], [m, x, t], [d, y, u], [y, m, u], [m, d, u]]) edges.set(edgeKey(a, b), f)
      flips++
    }
    if (!flips) break
  }
  return { positions: s.positions, indices: I }
}

export function splitByPlane(s: Solid, normal: Vec3, d: number): [Solid, Solid] {
  const n = normalize(normal)
  const nv = s.positions.length / 3
  const eps = 1e-4
  const dist = new Float64Array(nv)
  for (let i = 0; i < nv; i++) {
    let v = s.positions[3 * i] * n[0] + s.positions[3 * i + 1] * n[1] + s.positions[3 * i + 2] * n[2] - d
    if (Math.abs(v) < eps) v = 0
    dist[i] = v
  }
  const positions = s.positions.slice()
  const cache = new Map<number, number>()
  const cutPoint = (a: number, b: number) => {
    const key = a < b ? edgeKey(a, b) : edgeKey(b, a)
    let idx = cache.get(key)
    if (idx === undefined) {
      const t = dist[a] / (dist[a] - dist[b])
      idx = positions.length / 3
      for (let k = 0; k < 3; k++) positions.push(s.positions[3 * a + k] + t * (s.positions[3 * b + k] - s.positions[3 * a + k]))
      cache.set(key, idx)
    }
    return idx
  }
  const pos: number[] = []
  const neg: number[] = []
  const fan = (poly: number[], out: number[]) => {
    for (let k = 1; k + 1 < poly.length; k++) out.push(poly[0], poly[k], poly[k + 1])
  }
  for (let t = 0; t < s.indices.length; t += 3) {
    const tri = [s.indices[t], s.indices[t + 1], s.indices[t + 2]]
    const ds = tri.map((i) => dist[i])
    // A triangle lying in the cut plane belongs to neither side: the caps cover it.
    if (ds.every((v) => v === 0)) continue
    if (ds.every((v) => v >= 0)) {
      if (ds.some((v) => v > 0)) pos.push(...tri)
      continue
    }
    if (ds.every((v) => v <= 0)) {
      neg.push(...tri)
      continue
    }
    const pp: number[] = []
    const np: number[] = []
    for (let k = 0; k < 3; k++) {
      const a = tri[k]
      const b = tri[(k + 1) % 3]
      if (dist[a] >= 0) pp.push(a)
      if (dist[a] <= 0) np.push(a)
      if ((dist[a] > 0 && dist[b] < 0) || (dist[a] < 0 && dist[b] > 0)) {
        const c = cutPoint(a, b)
        pp.push(c)
        np.push(c)
      }
    }
    if (pp.length >= 3) fan(pp, pos)
    if (np.length >= 3) fan(np, neg)
  }
  const make = (indices: number[], outward: Vec3): Solid => {
    // Welding merges cut points that landed (almost) on top of each other,
    // which the cap triangulation could not tell apart.
    const part = weld({ positions, indices }, 1e-3)
    return capLoops(part, boundaryLoops(part), outward)
  }
  return [make(pos, [-n[0], -n[1], -n[2]]), make(neg, n)]
}

export function bounds(s: Solid): { min: Vec3; max: Vec3; size: Vec3 } {
  const min: Vec3 = [Infinity, Infinity, Infinity]
  const max: Vec3 = [-Infinity, -Infinity, -Infinity]
  for (let i = 0; i < s.positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], s.positions[i + k])
      max[k] = Math.max(max[k], s.positions[i + k])
    }
  }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] }
}

/** Apply a 3x3 rotation (rows) and translation. */
export function transform(s: Solid, f: (p: Vec3) => Vec3): Solid {
  const positions: number[] = []
  for (let i = 0; i < s.positions.length; i += 3) positions.push(...f([s.positions[i], s.positions[i + 1], s.positions[i + 2]]))
  return { positions, indices: s.indices }
}

/** Mirror across x = 0 (keeps the mesh facing outward). */
export function mirrorSolidX(s: Solid): Solid {
  return flip(transform(s, ([x, y, z]) => [-x, y, z]))
}

/** Does a box of this size fit the build volume in any axis-aligned orientation? */
export function fitsBed(size: Vec3, bed: [number, number, number], margin = 4): boolean {
  const a = size.slice().sort((x, y) => x - y)
  const b = bed.slice().sort((x, y) => x - y)
  return a.every((v, i) => v + margin <= b[i])
}
