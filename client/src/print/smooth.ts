/**
 * Smoothing for printed parts. A print-only path that replaces the faceted head surface (the mesh shared
 * with the 3D view and the pattern) with a finer, evenly triangulated and low-pass filtered one before the
 * wall is thickened, so the shell prints smooth while openings, the centre line and the wall stay as they are.
 *
 * 1. The left half is meshed as for the 3D view (meshPolygon), keeping each vertex's (u, v).
 * 2. 3D Delaunay edge flips: meshPolygon triangulates in a globally scaled parameter space, which near the
 *    snout's pole joins well spaced points into long slivers (the star at the snout tip).
 * 3. Long edges are split, new points on the true surface (opening edges at their straight midpoint, so
 *    the outline of every opening is the same polyline as before).
 * 4. The half is mirrored and joined along the centre line (which stays exactly on x = 0).
 * 5. Taubin lambda/mu smoothing (no shrinking), opening vertices locked and the smoothing faded in with
 *    distance from them.
 * 6. The wall is offset along the same directions as without smoothing: each vertex of the step-1 mesh
 *    keeps the normal thicken gives it there (4 averaging passes), and a split point takes the mean of its
 *    edge's two ends. So the openings land exactly where they do without smoothing at any inset, and the
 *    inside of the shell follows the unsmoothed one (it is offset by the same field).
 */
import type { MultiPolygon } from 'polygon-clipping'
import type { Vec3 } from '../geometry/vec'
import { meshPolygon, type ParamSurface } from '../pattern/meshPiece'
import { smoothNormals, triangleDistance, vertexNormals, type Solid } from './solid'

export interface SmoothParams {
  /** Longest edge after refinement, mm. */
  edge: number
  /** Taubin iterations (one lambda and one mu step each). */
  iterations: number
  /** Distance from an opening over which the smoothing fades in, mm. */
  fade: number
  /**
   * Round the model's sharp creases on the surface itself: around edges whose facets meet at more than `deg`
   * degrees (a band `width` mm wide, faded in), vertices move to a Gaussian mean of the surface over a tangent
   * disk (`sigma` mm), and edges there are split down to `minLen` mm with new points on that rounded surface.
   */
  round?: { deg: number; width: number; sigma: number; minLen: number }
}

/** A new point further than this fraction of the edge length from the edge's midpoint is not trusted. */
const CHART_TOL = 0.35

export interface SmoothStats {
  flips: number
  splits: number
  fallbacks: number
  vertices: number
  triangles: number
  ms: { mesh: number; flip: number; refine: number; smooth: number }
}

interface Surf {
  evalUV(u: number, v: number): Vec3
  /** Height above a flat eye bed's plane and its normal, for a point over the bed's fully flat part (HeadModel). */
  flatBedAt?(q: Vec3): { h: number; n: Vec3 } | null
}

/** A vertex this close to a flat eye bed's plane, over its fully flat part, lies on the bed (mm). */
const ON_BED = 0.02
/** After smoothing, vertices over the flat part this close to the plane are put back on it (mm). */
const SNAP_BED = 0.5

/** Vertices on the flat part of an eye bed: they stay exactly where they are (the flat lens sits there). */
function bedVertices(H: Half, surf: Surf): Uint8Array {
  const n = H.pos.length / 3
  const bed = new Uint8Array(n)
  if (!surf.flatBedAt) return bed
  for (let i = 0; i < n; i++) {
    const b = surf.flatBedAt([H.pos[3 * i], H.pos[3 * i + 1], H.pos[3 * i + 2]])
    if (b && Math.abs(b.h) <= ON_BED) bed[i] = 1
  }
  return bed
}

/** Puts vertices that smoothing slid over the flat part of an eye bed back onto its plane (left half, then mirrored). */
function snapToBeds(pos: Float64Array, nLeft: number, mirror: Int32Array, surf: Surf): number {
  if (!surf.flatBedAt) return 0
  let snapped = 0
  for (let i = 0; i < nLeft; i++) {
    const b = surf.flatBedAt([pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]])
    if (!b || Math.abs(b.h) > SNAP_BED || b.h === 0) continue
    for (let k = 0; k < 3; k++) pos[3 * i + k] -= b.h * b.n[k]
    const j = mirror[i]
    if (j !== i) {
      pos[3 * j] = -pos[3 * i]
      pos[3 * j + 1] = pos[3 * i + 1]
      pos[3 * j + 2] = pos[3 * i + 2]
    }
    snapped++
  }
  return snapped
}

/** A triangle mesh with implicit half-edges: half-edge h runs from tri[h] to tri[next(h)]. */
interface Half {
  pos: number[]
  uv: number[]
  centre: number[]
  tri: number[]
  twin: number[]
  edges: Set<number>
  fallbacks?: number
  /** Offset direction per vertex (3 per vertex): the unsmoothed shell's normals, carried along by splits. */
  on?: number[]
  /** The two ends of the edge each split point was made on (2 per vertex past the unsmoothed mesh's). */
  par?: number[]
  /** Triangle budget of refine and roundCreases. */
  maxFaces?: number
}

/** Barycentric coordinates (into `out`) of the point q in the triangle (a, b, c) of P. */
function barycentric(P: ArrayLike<number>, a: number, b: number, c: number, q: ArrayLike<number>, out: number[]) {
  const e0 = [P[3 * b] - P[3 * a], P[3 * b + 1] - P[3 * a + 1], P[3 * b + 2] - P[3 * a + 2]]
  const e1 = [P[3 * c] - P[3 * a], P[3 * c + 1] - P[3 * a + 1], P[3 * c + 2] - P[3 * a + 2]]
  const e2 = [q[0] - P[3 * a], q[1] - P[3 * a + 1], q[2] - P[3 * a + 2]]
  const dot = (u: number[], v: number[]) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2]
  const d00 = dot(e0, e0),
    d01 = dot(e0, e1),
    d11 = dot(e1, e1),
    d20 = dot(e2, e0),
    d21 = dot(e2, e1)
  const den = d00 * d11 - d01 * d01
  out[1] = den > 0 ? (d11 * d20 - d01 * d21) / den : 0
  out[2] = den > 0 ? (d00 * d21 - d01 * d20) / den : 0
  out[0] = 1 - out[1] - out[2]
}

/** A split point's offset direction: the mean of its edge's two ends (not normalised, as across a triangle). */
function carryOffset(H: Half, a: number, b: number) {
  if (H.on) for (let k = 0; k < 3; k++) H.on.push((H.on[3 * a + k] + H.on[3 * b + k]) / 2)
  if (H.par) H.par.push(a, b)
}

const K = 4194304
const ekey = (a: number, b: number) => (a < b ? a * K + b : b * K + a)
const nx = (h: number) => h - (h % 3) + ((h % 3) + 1) % 3
const pv = (h: number) => h - (h % 3) + ((h % 3) + 2) % 3
const onCentre = (u: number) => Math.abs(u) < 1e-9 || Math.abs(Math.abs(u) - Math.PI) < 1e-9

function sub(H: Half, a: number, b: number): Vec3 {
  return [H.pos[3 * a] - H.pos[3 * b], H.pos[3 * a + 1] - H.pos[3 * b + 1], H.pos[3 * a + 2] - H.pos[3 * b + 2]]
}
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2])
const angle = (a: Vec3, b: Vec3) => Math.atan2(len(cross(a, b)), dot(a, b))

/** The left half (u = 0..pi), welded, with (u, v) and centre-line flags per vertex. */
function meshLeft(surf: Surf, geomL: MultiPolygon, res: { boundary: number; interior: number }): Half {
  const surface: ParamSurface = { eval: (u, v) => surf.evalUV(u, v), orientation: 1 }
  const snap = (u: number) => (Math.abs(u) < 1e-7 ? 0 : Math.abs(u - Math.PI) < 1e-7 ? Math.PI : u)
  const pos: number[] = []
  const uv: number[] = []
  const centre: number[] = []
  const tri: number[] = []
  const grid = new Map<string, number[]>()
  const tol = 1e-3
  const cell = tol * 4
  const add = (p: Vec3, u: number, v: number): number => {
    const c = onCentre(u)
    const x = c ? 0 : p[0]
    const cx = Math.floor(x / cell)
    const cy = Math.floor(p[1] / cell)
    const cz = Math.floor(p[2] / cell)
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++)
        for (let dz = -1; dz <= 1; dz++) {
          const b = grid.get(`${cx + dx},${cy + dy},${cz + dz}`)
          if (!b) continue
          for (const j of b)
            if (Math.abs(pos[3 * j] - x) <= tol && Math.abs(pos[3 * j + 1] - p[1]) <= tol && Math.abs(pos[3 * j + 2] - p[2]) <= tol) {
              if (c && !centre[j]) {
                centre[j] = 1
                pos[3 * j] = 0
              }
              return j
            }
        }
    const i = pos.length / 3
    pos.push(x, p[1], p[2])
    uv.push(u, v)
    centre.push(c ? 1 : 0)
    const k = `${cx},${cy},${cz}`
    const b = grid.get(k)
    if (b) b.push(i)
    else grid.set(k, [i])
    return i
  }
  for (const polyIn of geomL) {
    const poly = polyIn.map((ring) => ring.map(([u, v]) => [snap(u), v] as [number, number]))
    const pm = meshPolygon(surface, poly, res)
    const ids = pm.mesh.positions.map((p, i) => add(p, pm.param[i][0], pm.param[i][1]))
    for (const [a, b, c] of pm.mesh.triangles) {
      const A = ids[a],
        B = ids[b],
        C = ids[c]
      if (A !== B && B !== C && A !== C) tri.push(A, B, C)
    }
  }
  return { pos, uv, centre, tri, twin: [], edges: new Set() }
}

/** Half-edge twins; an edge not shared by exactly two consistently oriented triangles is a boundary. */
function linkTwins(H: Half) {
  const dir = new Map<number, number>()
  const count = new Map<number, number>()
  for (let h = 0; h < H.tri.length; h++) {
    const a = H.tri[h],
      b = H.tri[nx(h)]
    dir.set(a * K + b, dir.has(a * K + b) ? -1 : h)
    count.set(ekey(a, b), (count.get(ekey(a, b)) ?? 0) + 1)
  }
  H.twin = new Array(H.tri.length).fill(-1)
  H.edges = new Set(count.keys())
  for (let h = 0; h < H.tri.length; h++) {
    const a = H.tri[h],
      b = H.tri[nx(h)]
    const t = dir.get(b * K + a)
    if (t !== undefined && t >= 0 && dir.get(a * K + b)! >= 0 && count.get(ekey(a, b)) === 2) H.twin[h] = t
  }
}

const setTwin = (H: Half, x: number, t: number) => {
  H.twin[x] = t
  if (t >= 0) H.twin[t] = x
}

/** Flip edge h if that makes the pair of triangles Delaunay in 3D without bending the surface more. */
function tryFlip(H: Half, h: number, maxDihedral: number): boolean {
  const t = H.twin[h]
  if (t < 0) return false
  const f = (h / 3) | 0
  const g = (t / 3) | 0
  const hn = nx(h),
    hp = pv(h),
    tn = nx(t),
    tp = pv(t)
  const a = H.tri[h],
    b = H.tri[hn],
    c = H.tri[hp],
    d = H.tri[tp]
  if (H.tri[t] !== b || H.tri[tn] !== a || c === d) return false
  if (H.centre[c] && H.centre[d]) return false
  if (H.edges.has(ekey(c, d))) return false
  const angC = angle(sub(H, a, c), sub(H, b, c))
  const angD = angle(sub(H, a, d), sub(H, b, d))
  if (angC + angD <= Math.PI + 1e-9) return false
  const nF = cross(sub(H, b, a), sub(H, c, a))
  const nG = cross(sub(H, a, b), sub(H, d, b))
  const n1 = cross(sub(H, d, a), sub(H, c, a))
  const n2 = cross(sub(H, b, d), sub(H, c, d))
  const lF = len(nF),
    lG = len(nG),
    l1 = len(n1),
    l2 = len(n2)
  if (l1 < 1e-10 || l2 < 1e-10) return false
  const m: Vec3 = lF > 0 && lG > 0 ? [nF[0] / lF + nG[0] / lG, nF[1] / lF + nG[1] / lG, nF[2] / lF + nG[2] / lG] : lF > 0 ? nF : nG
  if (dot(n1, m) <= 0 || dot(n2, m) <= 0) return false
  const oldDih = lF > 0 && lG > 0 ? angle(nF, nG) : Math.PI
  if (angle(n1, n2) > Math.max(oldDih, maxDihedral)) return false
  const Tb = H.twin[hn],
    Tc = H.twin[hp],
    Ta = H.twin[tn],
    Td = H.twin[tp]
  H.tri[3 * f] = a
  H.tri[3 * f + 1] = d
  H.tri[3 * f + 2] = c
  H.tri[3 * g] = d
  H.tri[3 * g + 1] = b
  H.tri[3 * g + 2] = c
  setTwin(H, 3 * f, Ta)
  setTwin(H, 3 * f + 2, Tc)
  setTwin(H, 3 * g, Td)
  setTwin(H, 3 * g + 1, Tb)
  setTwin(H, 3 * f + 1, 3 * g + 2)
  H.edges.delete(ekey(a, b))
  H.edges.add(ekey(c, d))
  return true
}

/**
 * Lawson flips from a work list: every edge of the given faces is tried, and each flip queues the four
 * outer edges of its two new faces. After a flip the new diagonal is Delaunay (the angles opposite it sum
 * to less than pi), so this converges like the planar algorithm; a cap guards against cycles anyway.
 */
function flipFaces(H: Half, faces: Iterable<number>, maxDihedral = (20 * Math.PI) / 180): number {
  const stack: number[] = []
  for (const f of faces) stack.push(3 * f, 3 * f + 1, 3 * f + 2)
  const cap = 20 * stack.length + 1000
  let flips = 0
  while (stack.length && flips < cap) {
    const h = stack.pop()!
    const t = H.twin[h]
    if (t < 0) continue
    if (tryFlip(H, h, maxDihedral)) {
      flips++
      const f = (h / 3) | 0
      const g = (t / 3) | 0
      stack.push(3 * f, 3 * f + 2, 3 * g, 3 * g + 1)
    }
  }
  return flips
}

const allFaces = (H: Half) => Array.from({ length: H.tri.length / 3 }, (_, f) => f)

/** A new vertex for the middle of edge a-b. */
function midpoint(H: Half, surf: Surf, a: number, b: number, boundary: boolean, tol: number): number {
  const ua = H.uv[2 * a],
    va = H.uv[2 * a + 1],
    ub = H.uv[2 * b],
    vb = H.uv[2 * b + 1]
  // Average in a disk chart around the nearer pole ((v cos u, v sin u) at the snout, v = 0, and
  // ((1 - v) cos u, (1 - v) sin u) at the back, v = 1), which is regular there; plain (u, v) between.
  let um = (ua + ub) / 2
  let vm = (va + vb) / 2
  const front = va < 0.5 && vb < 0.5
  if (front || (va > 0.5 && vb > 0.5)) {
    const ra = front ? va : 1 - va
    const rb = front ? vb : 1 - vb
    const xm = (ra * Math.cos(ua) + rb * Math.cos(ub)) / 2
    const ym = (ra * Math.sin(ua) + rb * Math.sin(ub)) / 2
    const rm = Math.hypot(xm, ym)
    if (rm > 1e-12) um = Math.min(Math.PI, Math.max(0, Math.atan2(ym, xm)))
    vm = front ? rm : 1 - rm
  }
  const i = H.pos.length / 3
  const both = H.centre[a] && H.centre[b]
  if (boundary && !both) {
    // an opening: the straight midpoint keeps the outline
    for (let k = 0; k < 3; k++) H.pos.push((H.pos[3 * a + k] + H.pos[3 * b + k]) / 2)
    H.uv.push(um, vm)
    H.centre.push(0)
    carryOffset(H, a, b)
    return i
  }
  if (boundary && both) um = um < Math.PI / 2 ? 0 : Math.PI
  let p = surf.evalUV(um, vm)
  // A chart that misbehaves (the point lands far from the edge): keep the straight midpoint.
  const lin: Vec3 = [0, 1, 2].map((k) => (H.pos[3 * a + k] + H.pos[3 * b + k]) / 2) as Vec3
  const l = len(sub(H, a, b))
  if (!(Math.hypot(p[0] - lin[0], p[1] - lin[1], p[2] - lin[2]) <= tol * l)) {
    p = lin
    H.fallbacks = (H.fallbacks ?? 0) + 1
  }
  const c = boundary && both
  H.pos.push(c ? 0 : p[0], p[1], p[2])
  H.uv.push(um, vm)
  H.centre.push(c ? 1 : 0)
  carryOffset(H, a, b)
  return i
}

/** Split edge h (face (a, b, c), twin face (b, a, d)) at a new vertex m. */
function split(H: Half, surf: Surf, h: number, tol: number): number[] {
  const t = H.twin[h]
  const f = (h / 3) | 0
  const hn = nx(h),
    hp = pv(h)
  const a = H.tri[h],
    b = H.tri[hn],
    c = H.tri[hp]
  // where the parameter lines bunch up, the point on the surface can land beside a short edge, beyond a
  // neighbouring vertex: a new triangle that would turn over gets the straight midpoint instead
  const d0 = t >= 0 ? H.tri[pv(t)] : -1
  const nf = cross(sub(H, a, b), sub(H, a, c))
  const ng = t >= 0 ? cross(sub(H, b, a), sub(H, b, d0)) : nf
  const m = midpoint(H, surf, a, b, t < 0, tol)
  const turns = (x: number, y: number, z: number, n: Vec3) => dot(cross(sub(H, x, y), sub(H, x, z)), n) <= 0
  if (turns(a, m, c, nf) || turns(m, b, c, nf) || (t >= 0 && (turns(b, m, d0, ng) || turns(m, a, d0, ng)))) {
    for (let k = 0; k < 3; k++) H.pos[3 * m + k] = (H.pos[3 * a + k] + H.pos[3 * b + k]) / 2
    H.fallbacks = (H.fallbacks ?? 0) + 1
  }
  const Tb = H.twin[hn],
    Tc = H.twin[hp]
  const f2 = H.tri.length / 3
  H.tri[3 * f] = a
  H.tri[3 * f + 1] = m
  H.tri[3 * f + 2] = c
  H.tri.push(m, b, c)
  H.twin.push(-1, -1, -1)
  setTwin(H, 3 * f + 2, Tc)
  setTwin(H, 3 * f2 + 1, Tb)
  setTwin(H, 3 * f + 1, 3 * f2 + 2)
  H.edges.delete(ekey(a, b))
  H.edges.add(ekey(a, m))
  H.edges.add(ekey(m, b))
  H.edges.add(ekey(m, c))
  const touched = [f, f2]
  if (t >= 0) {
    const g = (t / 3) | 0
    const tn = nx(t),
      tp = pv(t)
    const d = H.tri[tp]
    const Ta = H.twin[tn],
      Td = H.twin[tp]
    const g2 = H.tri.length / 3
    H.tri[3 * g] = b
    H.tri[3 * g + 1] = m
    H.tri[3 * g + 2] = d
    H.tri.push(m, a, d)
    H.twin.push(-1, -1, -1)
    setTwin(H, 3 * g + 2, Td)
    setTwin(H, 3 * g2 + 1, Ta)
    setTwin(H, 3 * g + 1, 3 * g2 + 2)
    setTwin(H, 3 * f, 3 * g2)
    setTwin(H, 3 * f2, 3 * g)
    H.edges.add(ekey(m, d))
    touched.push(g, g2)
  } else {
    H.twin[3 * f] = -1
    H.twin[3 * f2] = -1
  }
  return touched
}

function refine(H: Half, surf: Surf, maxLen: number, tol: number): { splits: number; flips: number } {
  let splits = 0
  let flips = 0
  for (let pass = 0; pass < 16; pass++) {
    const cand: number[] = []
    const lens: number[] = []
    for (let h = 0; h < H.tri.length; h++) {
      const t = H.twin[h]
      if (t >= 0 && t < h) continue
      const l = len(sub(H, H.tri[h], H.tri[nx(h)]))
      if (l > maxLen) {
        cand.push(h)
        lens.push(l)
      }
    }
    if (!cand.length || H.tri.length > 3 * (H.maxFaces ?? 4_000_000)) break
    const order = cand.map((_, i) => i).sort((x, y) => lens[y] - lens[x])
    const touched = new Set<number>()
    for (const o of order) {
      const h = cand[o]
      const t = H.twin[h]
      if (touched.has((h / 3) | 0) || (t >= 0 && touched.has((t / 3) | 0))) continue
      for (const f of split(H, surf, h, tol)) touched.add(f)
      splits++
    }
    flips += flipFaces(H, touched)
  }
  return { splits, flips }
}

/** Mirror the left half to the right and join them along the centre line. */
function mirrorJoin(H: Half): { pos: Float64Array; idx: Uint32Array; nLeft: number; mirror: Int32Array } {
  const n = H.pos.length / 3
  const R = new Int32Array(n)
  let k = n
  for (let i = 0; i < n; i++) R[i] = H.centre[i] ? i : k++
  const pos = new Float64Array(3 * k)
  const mirror = new Int32Array(k)
  for (let i = 0; i < n; i++) {
    pos[3 * i] = H.centre[i] ? 0 : H.pos[3 * i]
    pos[3 * i + 1] = H.pos[3 * i + 1]
    pos[3 * i + 2] = H.pos[3 * i + 2]
    const j = R[i]
    mirror[i] = j
    mirror[j] = i
    if (j !== i) {
      pos[3 * j] = -pos[3 * i]
      pos[3 * j + 1] = pos[3 * i + 1]
      pos[3 * j + 2] = pos[3 * i + 2]
    }
  }
  const nt = H.tri.length / 3
  const idx = new Uint32Array(6 * nt)
  for (let t = 0; t < nt; t++) {
    const a = H.tri[3 * t],
      b = H.tri[3 * t + 1],
      c = H.tri[3 * t + 2]
    idx.set([a, b, c], 3 * t)
    idx.set([R[a], R[c], R[b]], 3 * (nt + t))
  }
  return { pos, idx, nLeft: n, mirror }
}

/**
 * Taubin smoothing with uniform weights. Boundary vertices stay put and the smoothing fades in over
 * `fade` mm from them; the left half is smoothed and the right half follows as its mirror image.
 */
export function taubin(
  pos: Float64Array,
  idx: Uint32Array,
  nLeft: number,
  mirror: Int32Array,
  centre: (i: number) => boolean,
  p: Pick<SmoothParams, 'iterations' | 'fade'>,
  fixed?: Uint8Array,
) {
  const nv = pos.length / 3
  // shrink and inflate steps (Taubin's lambda and mu; pass band about .1)
  const lambda = 0.5
  const mu = -0.53
  // neighbours (CSR) and boundary
  const deg = new Int32Array(nv + 1)
  const seen = new Map<number, number>()
  for (let t = 0; t < idx.length; t += 3)
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k],
        b = idx[t + ((k + 1) % 3)]
      const key = ekey(a, b)
      seen.set(key, (seen.get(key) ?? 0) + 1)
    }
  const locked = new Uint8Array(nv)
  for (const [key, c] of seen) {
    const a = Math.floor(key / K),
      b = key - a * K
    deg[a + 1]++
    deg[b + 1]++
    if (c !== 2) locked[a] = locked[b] = 1
  }
  if (fixed) for (let i = 0; i < nv; i++) if (fixed[i]) locked[i] = 1
  for (let i = 0; i < nv; i++) deg[i + 1] += deg[i]
  const fill = deg.slice(0, nv)
  const adj = new Int32Array(deg[nv])
  for (const key of seen.keys()) {
    const a = Math.floor(key / K),
      b = key - a * K
    adj[fill[a]++] = b
    adj[fill[b]++] = a
  }
  // distance from the boundary (Dijkstra-lite: repeated relaxation in BFS order is enough for a fade)
  const dist = new Float64Array(nv).fill(Infinity)
  let front: number[] = []
  for (let i = 0; i < nv; i++)
    if (locked[i]) {
      dist[i] = 0
      front.push(i)
    }
  while (front.length) {
    const next: number[] = []
    for (const v of front)
      for (let e = deg[v]; e < deg[v + 1]; e++) {
        const w = adj[e]
        const d = dist[v] + Math.hypot(pos[3 * v] - pos[3 * w], pos[3 * v + 1] - pos[3 * w + 1], pos[3 * v + 2] - pos[3 * w + 2])
        if (d < dist[w] - 1e-9 && d < p.fade) {
          dist[w] = d
          next.push(w)
        }
      }
    front = next
  }
  const wgt = new Float64Array(nv)
  for (let i = 0; i < nv; i++) {
    if (locked[i]) continue
    const s = Math.min(1, dist[i] / Math.max(1e-6, p.fade))
    wgt[i] = s * s * (3 - 2 * s)
  }
  const tmp = new Float64Array(3 * nLeft)
  const steps: [Float64Array, number][] = []
  for (let it = 0; it < p.iterations; it++) steps.push([wgt, lambda], [wgt, mu])
  for (const [wv, step] of steps) {
      for (let i = 0; i < nLeft; i++) {
        const w = wv[i] * step
        const n = deg[i + 1] - deg[i]
        if (!w || !n) {
          tmp[3 * i] = pos[3 * i]
          tmp[3 * i + 1] = pos[3 * i + 1]
          tmp[3 * i + 2] = pos[3 * i + 2]
          continue
        }
        let sx = 0,
          sy = 0,
          sz = 0
        for (let e = deg[i]; e < deg[i + 1]; e++) {
          const j = adj[e]
          sx += pos[3 * j]
          sy += pos[3 * j + 1]
          sz += pos[3 * j + 2]
        }
        if (!Number.isFinite(sx + sy + sz)) {
          // a non-finite neighbour (should not happen) stays where it is instead of spreading
          tmp[3 * i] = pos[3 * i]
          tmp[3 * i + 1] = pos[3 * i + 1]
          tmp[3 * i + 2] = pos[3 * i + 2]
          continue
        }
        tmp[3 * i] = pos[3 * i] + w * (sx / n - pos[3 * i])
        tmp[3 * i + 1] = pos[3 * i + 1] + w * (sy / n - pos[3 * i + 1])
        tmp[3 * i + 2] = pos[3 * i + 2] + w * (sz / n - pos[3 * i + 2])
      }
      for (let i = 0; i < nLeft; i++) {
        pos[3 * i] = centre(i) ? 0 : tmp[3 * i]
        pos[3 * i + 1] = tmp[3 * i + 1]
        pos[3 * i + 2] = tmp[3 * i + 2]
        const j = mirror[i]
        if (j !== i) {
          pos[3 * j] = -pos[3 * i]
          pos[3 * j + 1] = pos[3 * i + 1]
          pos[3 * j + 2] = pos[3 * i + 2]
        }
      }
    }
}

/** The surface at (u, v) averaged over a tangent disk of about `sigma` mm (Gaussian weights): rounds creases. */
function smoothedAt(surf: Surf, u: number, v: number, sigma: number): Vec3 {
  const ev = (uu: number, vv: number): Vec3 => {
    const w = Math.min(1, Math.max(0, vv))
    if (uu < 0) {
      const q = surf.evalUV(-uu, w)
      return [-q[0], q[1], q[2]]
    }
    if (uu > Math.PI) {
      const q = surf.evalUV(2 * Math.PI - uu, w)
      return [-q[0], q[1], q[2]]
    }
    const q = surf.evalUV(uu, w)
    return [q[0], q[1], q[2]]
  }
  const p = ev(u, v)
  if (v < 0.02 || v > 0.98) return p
  const e = 1e-4
  const pu = ev(u + e, v)
  const pv = ev(u, v + e)
  const Ju: Vec3 = [(pu[0] - p[0]) / e, (pu[1] - p[1]) / e, (pu[2] - p[2]) / e]
  const Jv: Vec3 = [(pv[0] - p[0]) / e, (pv[1] - p[1]) / e, (pv[2] - p[2]) / e]
  const g11 = dot(Ju, Ju),
    g12 = dot(Ju, Jv),
    g22 = dot(Jv, Jv)
  const det = g11 * g22 - g12 * g12
  if (!(det > 1e-6 * g11 * g22)) return p
  const l1 = Math.sqrt(g11)
  const t1: Vec3 = [Ju[0] / l1, Ju[1] / l1, Ju[2] / l1]
  const c = dot(Jv, t1)
  const t2r: Vec3 = [Jv[0] - c * t1[0], Jv[1] - c * t1[1], Jv[2] - c * t1[2]]
  const l2 = len(t2r)
  const t2: Vec3 = [t2r[0] / l2, t2r[1] / l2, t2r[2] / l2]
  // Where the parameter lines bunch up or spread out within a few mm (the rays graze the surface, as under the
  // upper lip pads), the linear chart lands a sample far from the distance it aims at (up to 10x): such a sample
  // is walked along the same parameter direction to the point at that distance instead.
  const dist = (q: Vec3) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])
  const sample = (du: number, dv: number, r: number): Vec3 => {
    const q = ev(u + du, v + dv)
    const d1 = dist(q)
    if (d1 >= 0.5 * r && d1 <= 1.5 * r) return q
    let lo = 0,
      hi = 1
    if (d1 < r) {
      lo = 1
      hi = 2
      while (hi < 16 && dist(ev(u + hi * du, v + hi * dv)) < r) {
        lo = hi
        hi *= 2
      }
    }
    for (let it = 0; it < 12; it++) {
      const m = (lo + hi) / 2
      if (dist(ev(u + m * du, v + m * dv)) < r) lo = m
      else hi = m
    }
    return ev(u + ((lo + hi) / 2) * du, v + ((lo + hi) / 2) * dv)
  }
  let sx = p[0],
    sy = p[1],
    sz = p[2],
    sw = 1
  for (const [r, n, w, off] of [
    [sigma, 6, 0.607, 0],
    [2 * sigma, 6, 0.135, Math.PI / 6],
  ])
    for (let k = 0; k < n; k++) {
      const a = (2 * Math.PI * k) / n + off
      const d: Vec3 = [0, 1, 2].map((m) => r * (Math.cos(a) * t1[m] + Math.sin(a) * t2[m])) as Vec3
      const a1 = dot(Ju, d),
        a2 = dot(Jv, d)
      const q = sample((g22 * a1 - g12 * a2) / det, (g11 * a2 - g12 * a1) / det, r)
      sx += w * q[0]
      sy += w * q[1]
      sz += w * q[2]
      sw += w
    }
  return [sx / sw, sy / sw, sz / sw]
}

/** Distance along edges (mm, up to `limit`) from the seed vertices of the half mesh. */
function edgeDistance(H: Half, nbr: number[][], seeds: number[], limit: number): Float64Array {
  const dist = new Float64Array(H.pos.length / 3).fill(Infinity)
  for (const v of seeds) dist[v] = 0
  let front = seeds.slice()
  while (front.length) {
    const next: number[] = []
    for (const v of front)
      for (const w of nbr[v]) {
        const d = dist[v] + len(sub(H, v, w))
        if (d < dist[w] - 1e-9 && d < limit) {
          dist[w] = d
          next.push(w)
        }
      }
    front = next
  }
  return dist
}

/** See SmoothParams.round. Works on the left half before it is mirrored. */
function roundCreases(H: Half, surf: Surf, p: NonNullable<SmoothParams['round']>, fade: number, tol: number, bed: Uint8Array): { moved: number; splits: number } {
  const nv = H.pos.length / 3
  const nbr: number[][] = Array.from({ length: nv }, () => [])
  const opening: number[] = []
  const seeds = new Set<number>()
  const cosMax = Math.cos((p.deg * Math.PI) / 180)
  const fnorm = (f: number) => {
    const n = cross(sub(H, H.tri[3 * f], H.tri[3 * f + 1]), sub(H, H.tri[3 * f], H.tri[3 * f + 2]))
    const l = len(n) || 1
    return [n[0] / l, n[1] / l, n[2] / l] as Vec3
  }
  for (let h = 0; h < H.tri.length; h++) {
    const a = H.tri[h],
      b = H.tri[nx(h)],
      t = H.twin[h]
    if (t < 0) {
      nbr[a].push(b)
      nbr[b].push(a)
      if (!(H.centre[a] && H.centre[b])) opening.push(a, b)
      continue
    }
    if (t < h) continue
    nbr[a].push(b)
    nbr[b].push(a)
    if (dot(fnorm((h / 3) | 0), fnorm((t / 3) | 0)) < cosMax) {
      seeds.add(a)
      seeds.add(b)
    }
  }
  for (let i = 0; i < nv; i++) if (bed[i]) opening.push(i)
  const dOpen = edgeDistance(H, nbr, opening, fade)
  const dCrease = edgeDistance(H, nbr, [...seeds], p.width)
  const smooth01 = (x: number) => {
    const c = Math.min(1, Math.max(0, x))
    return c * c * (3 - 2 * c)
  }
  const wgt: number[] = []
  for (let i = 0; i < nv; i++) wgt.push(dCrease[i] < p.width ? smooth01(1 - dCrease[i] / p.width) * smooth01(dOpen[i] / fade) : 0)
  let moved = 0
  const P0 = H.pos.slice()
  const movedV = new Uint8Array(nv)
  for (let i = 0; i < nv; i++) {
    if (!wgt[i]) continue
    const q = smoothedAt(surf, H.uv[2 * i], H.uv[2 * i + 1], p.sigma)
    if (!Number.isFinite(q[0] + q[1] + q[2])) continue // never move a vertex onto a non-finite point
    for (let k = 0; k < 3; k++) H.pos[3 * i + k] += wgt[i] * (q[k] - H.pos[3 * i + k])
    if (H.centre[i]) H.pos[3 * i] = 0
    movedV[i] = 1
    moved++
  }
  // (a move that folds the mesh is undone: under a tight crease, such as the lip pads', the rounded points of
  // neighbouring vertices can land past each other, so that a triangle turns over or folds against its neighbour;
  // the vertices of such triangles keep their place on the true surface)
  const fn = (P: ArrayLike<number>, f: number): Vec3 => {
    const a = 3 * H.tri[3 * f],
      b = 3 * H.tri[3 * f + 1],
      c = 3 * H.tri[3 * f + 2]
    return cross([P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]], [P[c] - P[a], P[c + 1] - P[a + 1], P[c + 2] - P[a + 2]])
  }
  const movedIn = (f: number) => movedV[H.tri[3 * f]] || movedV[H.tri[3 * f + 1]] || movedV[H.tri[3 * f + 2]]
  for (let pass = 0; pass < 10 && moved; pass++) {
    const undo: number[] = []
    for (let h = 0; h < H.tri.length; h++) {
      const f = (h / 3) | 0
      const t = H.twin[h]
      const g = t > h ? (t / 3) | 0 : -1
      if (!movedIn(f) && !(g >= 0 && movedIn(g))) continue
      // (turned more than a right angle, or folded sharper than a right angle and than before)
      let bad = h % 3 === 0 && angle(fn(P0, f), fn(H.pos, f)) > Math.PI / 2
      if (!bad && g >= 0) bad = angle(fn(H.pos, f), fn(H.pos, g)) > Math.max(Math.PI / 2, angle(fn(P0, f), fn(P0, g)) + 1e-9)
      if (!bad) continue
      for (const x of g >= 0 ? [f, g] : [f]) for (let k = 0; k < 3; k++) if (movedV[H.tri[3 * x + k]]) undo.push(H.tri[3 * x + k])
    }
    if (!undo.length) break
    for (const v of undo) {
      if (!movedV[v]) continue
      movedV[v] = 0
      moved--
      for (let k = 0; k < 3; k++) H.pos[3 * v + k] = P0[3 * v + k]
    }
  }
  // split band edges, new points on the same blend of the rounded and the true surface
  let wm = 0
  const blended: Surf = {
    evalUV(u: number, v: number) {
      const a = surf.evalUV(u, v)
      const b = smoothedAt(surf, u, v, p.sigma)
      return [a[0] + wm * (b[0] - a[0]), a[1] + wm * (b[1] - a[1]), a[2] + wm * (b[2] - a[2])]
    },
  }
  let splits = 0
  for (let pass = 0; pass < 6; pass++) {
    const cand: number[] = []
    const lens: number[] = []
    for (let h = 0; h < H.tri.length; h++) {
      const t = H.twin[h]
      if (t >= 0 && t < h) continue
      const a = H.tri[h],
        b = H.tri[nx(h)]
      if (!(wgt[a] > 0 && wgt[b] > 0)) continue
      const l = len(sub(H, a, b))
      if (l > p.minLen) {
        cand.push(h)
        lens.push(l)
      }
    }
    if (!cand.length || H.tri.length > 3 * (H.maxFaces ?? 4_000_000)) break
    const order = cand.map((_, i) => i).sort((x, y) => lens[y] - lens[x])
    const touched = new Set<number>()
    for (const o of order) {
      const h = cand[o]
      const t = H.twin[h]
      if (touched.has((h / 3) | 0) || (t >= 0 && touched.has((t / 3) | 0))) continue
      wm = (wgt[H.tri[h]] + wgt[H.tri[nx(h)]]) / 2
      for (const f of split(H, blended, h, tol)) touched.add(f)
      wgt.push(wm)
      splits++
    }
    flipFaces(H, touched)
  }
  return { moved, splits }
}

/** Print smoothing levels: off keeps the mesh exactly as it was (the same parts as before the option). */
export type SmoothingLevel = 'off' | 'smooth' | 'extra'

/**
 * The remesh and smoothing of a level, for a detail setting (null for off). Edges are refined to about
 * 3 mm (smooth) or 2.5 mm (extra smooth) at normal detail, a little coarser for draft and finer for fine.
 */
export function smoothingParams(level: SmoothingLevel | undefined, resolution: 'draft' | 'normal' | 'fine'): SmoothParams | null {
  if (!level || level === 'off') return null
  const scale = { draft: 1.25, normal: 1, fine: 0.8 }[resolution]
  const extra = level === 'extra'
  return {
    edge: (extra ? 2.5 : 3) * scale,
    iterations: extra ? 30 : 20,
    fade: 4,
    round: { deg: 12, width: 4, sigma: 1, minLen: 0.7 },
  }
}

/**
 * The smoothed open head (or jaw) surface for a left-half parameter region. Throws if the remesh runs past its
 * triangle budget (about twice what the region's size calls for), as it can on a folded model surface.
 */
export function smoothSurface(
  surf: Surf,
  geomL: MultiPolygon,
  res: { boundary: number; interior: number },
  p: SmoothParams,
): { solid: Solid; offset: Float64Array; wallFloor: (wall: number, inset: number) => (x: number, y: number, z: number) => number; stats: SmoothStats } {
  const t0 = performance.now()
  const H = meshLeft(surf, geomL, res)
  // triangle budget: the refined mesh has about 2.75 x (interior spacing / edge)^2 times the plain mesh's triangles
  H.maxFaces = Math.ceil(6 * (H.tri.length / 3) * (res.interior / p.edge) ** 2) + 5000
  linkTwins(H)
  // thicken's normals on the unsmoothed mesh (the same mesh as without smoothing, mirrored)
  const J0 = mirrorJoin(H)
  const s0: Solid = { positions: Array.from(J0.pos), indices: Array.from(J0.idx) }
  const n0 = smoothNormals(s0, vertexNormals(s0), 4)
  H.on = []
  H.par = []
  for (let i = 0; i < J0.nLeft; i++) H.on.push(H.centre[i] ? 0 : n0[i][0], n0[i][1], n0[i][2])
  const t1 = performance.now()
  const flips0 = flipFaces(H, allFaces(H))
  const t2 = performance.now()
  const r = refine(H, surf, p.edge, CHART_TOL)
  const bed = bedVertices(H, surf)
  if (p.round) roundCreases(H, surf, p.round, p.fade, CHART_TOL, bed)
  if (H.tri.length > 3 * H.maxFaces) throw new Error('smoothSurface: past the triangle budget')
  const t3 = performance.now()
  const J = mirrorJoin(H)
  const centre = (i: number) => H.centre[i] === 1
  // flat eye beds and the openings stay put; the smoothing fades in away from both
  const fixed = new Uint8Array(J.pos.length / 3)
  for (let i = 0; i < bed.length; i++) if (bed[i]) fixed[i] = fixed[J.mirror[i]] = 1
  taubin(J.pos, J.idx, J.nLeft, J.mirror, centre, p, fixed)
  snapToBeds(J.pos, J.nLeft, J.mirror, surf)
  const offset = new Float64Array(J.pos.length)
  const on = H.on as number[]
  for (let i = 0; i < J.nLeft; i++) {
    const j = J.mirror[i]
    offset[3 * i] = H.centre[i] ? 0 : on[3 * i]
    offset[3 * j] = -offset[3 * i]
    for (let k = 1; k < 3; k++) offset[3 * i + k] = offset[3 * j + k] = on[3 * i + k]
  }
  const t4 = performance.now()
  // the wall the unsmoothed shell has at the same spot as a point of the smoothed shell's outer layer: from its own
  // outer layer's nearest point, to the inner layer's point with the same barycentric coordinates, to the outer layer
  // again. thicken keeps the smoothed wall at least this thick
  const wallFloor = (wall: number, inset: number): ((x: number, y: number, z: number) => number) => {
    const m = s0.positions.length / 3
    const I = s0.indices
    const P = new Float64Array(6 * m)
    for (let i = 0; i < m; i++)
      for (let k = 0; k < 3; k++) {
        P[3 * i + k] = s0.positions[3 * i + k] - n0[i][k] * inset
        P[3 * (m + i) + k] = s0.positions[3 * i + k] - n0[i][k] * (inset + wall)
      }
    const outer = triangleDistance(P, I, wall)
    // (the smoothed surface can be further than a wall from the unsmoothed one's chords: on tight curves at Draft
    // detail, up to ~4 mm, or with a thin wall. There a second, coarser grid reaches the unsmoothed mesh's spacing)
    let far: ReturnType<typeof triangleDistance> | null = null
    const b = [0, 0, 0]
    return (x, y, z) => {
      let g = outer
      if (!(outer.near(x, y, z) < Infinity)) {
        far ??= triangleDistance(P, I, Math.max(wall, res.interior))
        if (!(far.near(x, y, z) < Infinity)) return wall
        g = far
      }
      const t = g.hit[0]
      barycentric(P, I[3 * t], I[3 * t + 1], I[3 * t + 2], g.q, b)
      const p = [0, 0, 0]
      for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) p[k] += b[c] * P[3 * (m + I[3 * t + c]) + k]
      return Math.min(wall, outer.near(p[0], p[1], p[2]))
    }
  }
  return {
    offset,
    wallFloor,
    solid: { positions: Array.from(J.pos), indices: Array.from(J.idx) },
    stats: {
      flips: flips0 + r.flips,
      splits: r.splits,
      fallbacks: H.fallbacks ?? 0,
      vertices: J.pos.length / 3,
      triangles: J.idx.length / 3,
      ms: { mesh: Math.round(t1 - t0), flip: Math.round(t2 - t1), refine: Math.round(t3 - t2), smooth: Math.round(t4 - t3) },
    },
  }
}
