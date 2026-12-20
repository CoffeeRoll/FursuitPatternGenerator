import type { MeshArrays } from './headGeometry'
import type { HeadModel } from '../model/headModel'
import {
  FORK_AT,
  LENS_UNDER,
  SPINE_STEPS,
  lockJitter,
  lockRoot,
  lockThickness,
  lockWidth,
  solveLock,
  type HairLocks,
  type LockShape,
  type SolveOptions,
} from '../model/hairLocks'

type V = [number, number, number]

/** Vertices around a lock's cross-section. */
export const LOCK_RING = 10
/** Rings per spine segment (the spine is smoothed between its points). */
const SUB = 2
/** The prongs of a forked tip start this far (fraction of the length) inside the lock, so the split looks closed. */
const FORK_OVERLAP = 0.04
/** Edge exponent of a lofted lock's lens-shaped section (1 would be an ellipse): its edges thin out softly. */
export const LENS_EDGE = 1.4

/**
 * Pile of the short shell fur drawn on a lock (mm). The lock itself stands for the long fur sewn into it; the shells
 * give it a fur surface that still shows the lock's shape. Longer hair pile gives a slightly fuzzier lock. (Longer, up
 * to 14 mm, the fuzz was as wide as the lock on each side: the locks read as fuzzy clumps with blunt ends, a fuzzy cap.)
 */
export const lockShellPile = (pile: number) => Math.min(8, Math.max(3, 0.07 * pile))

/** How hard a lock's shell fur is combed along its spine (the head's fur uses 1): the strands lie along the lock, so
 * it reads as long fur combed to its tip rather than a fuzzy tube. */
export const LOCK_COMB = 2.5

/** One lock (or its mirror image) as a render mesh: its tube, the pick proxy and the guide-render geometry. */
export interface LockMesh {
  id: string
  mirrored: boolean
  layer: number
  mesh: MeshArrays
}

/** A cross-section along a tube: centre, frame (tangent, width axis, thickness axis), half-sizes and arc length. */
interface Row {
  c: V
  t: V
  b: V
  m: V
  a: number
  h: number
  /** Share of the thickness 2h under the spine, and the section's edge exponent (1: an ellipse; more: a lens). */
  u: number
  e: number
  arc: number
}

/**
 * A point of a row's cross-section at angle th (from the width axis toward the up axis), its outward normal and sin th:
 * an ellipse for a stuffed spike; for a lofted lock a lens, rounder on top, flatter underneath, thinning to soft edges.
 */
function section(r: Row, th: number): [V, V, number] {
  const cs = Math.cos(th)
  const sn = Math.sin(th)
  const a = Math.max(r.a, 0.05)
  if (r.e === 1 && r.u === 0.5) {
    const h = Math.max(r.h, 0.05)
    return [add(r.c, add(scl(r.b, a * cs), scl(r.m, h * sn))), unit(add(scl(r.b, cs / Math.max(a, 0.3)), scl(r.m, sn / Math.max(h, 0.3))), r.m), sn]
  }
  const H = Math.max(2 * r.h * (sn >= 0 ? 1 - r.u : r.u), 0.05)
  const s = Math.max(Math.abs(sn), 1e-3)
  const y = H * Math.sign(sn) * Math.pow(s, r.e)
  // the normal of the curve (a cos th, y(th)) is (dy/dth, -dx/dth)
  const n = unit(add(scl(r.b, H * r.e * Math.pow(s, r.e - 1) * cs), scl(r.m, a * sn)), scl(r.b, cs >= 0 ? 1 : -1))
  return [add(r.c, add(scl(r.b, a * cs), scl(r.m, y))), n, sn]
}

const add = (p: V, q: V): V => [p[0] + q[0], p[1] + q[1], p[2] + q[2]]
const scl = (p: V, k: number): V => [p[0] * k, p[1] * k, p[2] * k]
const dot = (p: V, q: V) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2]
const cross = (p: V, q: V): V => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
const unit = (p: V, f: V): V => {
  const l = Math.hypot(p[0], p[1], p[2])
  return l > 1e-9 ? [p[0] / l, p[1] / l, p[2] / l] : f
}
const lerp = (p: V, q: V, f: number): V => [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f]

/** The spine at x (0..SPINE_STEPS, in spine steps): Catmull-Rom between the points, the frame blended and squared up. */
function spineAt(s: LockShape, x: number): { c: V; t: V; b: V; m: V } {
  const P = s.points as V[]
  const n = P.length - 1
  const i = Math.min(n - 1, Math.max(0, Math.floor(x)))
  const f = x - i
  const at = (k: number): V => (k < 0 ? add(scl(P[0], 2), scl(P[1], -1)) : k > n ? add(scl(P[n], 2), scl(P[n - 1], -1)) : P[k])
  const p0 = at(i - 1)
  const p1 = at(i)
  const p2 = at(i + 1)
  const p3 = at(i + 2)
  const f2 = f * f
  const f3 = f2 * f
  const c: V = [0, 1, 2].map(
    (k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * f + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * f2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * f3),
  ) as V
  const t = unit(lerp(s.tangents[i] as V, s.tangents[i + 1] as V, f), s.tangents[i] as V)
  const b0 = lerp(s.sides[i] as V, s.sides[i + 1] as V, f)
  const b = unit(add(b0, scl(t, -dot(b0, t))), s.sides[i] as V)
  return { c, t, b, m: unit(cross(b, t), s.ups[i] as V) }
}

const sub = (p: V, q: V): V => [p[0] - q[0], p[1] - q[1], p[2] - q[2]]

/** Whether ring r would fold back over ring p (some edge of the section does not move forward along the tube). */
function folds(p: Row, r: Row): boolean {
  for (const [u, v] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const a = add(p.c, add(scl(p.b, u * p.a), scl(p.m, v * p.h)))
    const b = add(r.c, add(scl(r.b, u * r.a), scl(r.m, v * r.h)))
    if (dot(sub(b, a), p.t) < 0.25) return true
  }
  return false
}

/** Drops rows that would fold back over the row before (a spine bent hard round an ear near its root), so the bend spreads over a longer stretch. */
function unfold(rows: Row[]): Row[] {
  const out = [rows[0]]
  for (let i = 1; i < rows.length; i++) if (i === rows.length - 1 || !folds(out[out.length - 1], rows[i])) out.push(rows[i])
  return out
}

class Builder {
  positions: number[] = []
  normals: number[] = []
  uvs: number[] = []
  flow: number[] = []
  shade: number[] = []
  indices: number[] = []

  private vertex(p: V, n: V, u: number, v: number, fl: V, sh: number) {
    this.positions.push(p[0], p[1], p[2])
    this.normals.push(n[0], n[1], n[2])
    this.uvs.push(u, v)
    this.flow.push(fl[0], fl[1], fl[2])
    this.shade.push(sh)
    return this.positions.length / 3 - 1
  }

  /** A closed tube through the rows (elliptic sections), wound to face outward, with flat caps where asked. */
  tube(all: Row[], capStart: boolean, capEnd: boolean) {
    const rows = unfold(all)
    const N = LOCK_RING
    const first = this.positions.length / 3
    // m = b x t puts the ring's turn from b to m clockwise seen along t; flip if a frame says otherwise
    const flip = dot(cross(rows[0].b, rows[0].m), rows[0].t) > 0
    for (const r of rows)
      for (let j = 0; j < N; j++) {
        const [p, n, sn] = section(r, (2 * Math.PI * j) / N)
        this.vertex(p, n, r.arc / 100, j / N, r.t, tubeShade(r.arc, sn))
      }
    for (let i = 0; i + 1 < rows.length; i++)
      for (let j = 0; j < N; j++) {
        const a = first + i * N + j
        const b = first + (i + 1) * N + j
        const c = first + i * N + ((j + 1) % N)
        const d = first + (i + 1) * N + ((j + 1) % N)
        if (flip) this.indices.push(a, c, b, c, d, b)
        else this.indices.push(a, b, c, c, b, d)
      }
    const cap = (r: Row, out: number) => {
      const n = scl(r.t, out)
      const centre = this.vertex(r.c, n, r.arc / 100, 0.5, r.t, tubeShade(r.arc, 0))
      const ring: number[] = []
      for (let j = 0; j < N; j++) {
        const [p, , sn] = section(r, (2 * Math.PI * j) / N)
        ring.push(this.vertex(p, n, r.arc / 100, j / N, r.t, tubeShade(r.arc, sn)))
      }
      // facing -t: (centre, j, j+1) when the ring turns clockwise seen along t
      const back = (out < 0) !== flip
      for (let j = 0; j < N; j++) {
        const k = (j + 1) % N
        if (back) this.indices.push(centre, ring[j], ring[k])
        else this.indices.push(centre, ring[k], ring[j])
      }
    }
    if (capStart) cap(rows[0], -1)
    if (capEnd) cap(rows[rows.length - 1], 1)
  }

  mesh(): MeshArrays {
    return {
      positions: new Float32Array(this.positions),
      normals: new Float32Array(this.normals),
      uvs: new Float32Array(this.uvs),
      indices: new Uint32Array(this.indices),
      flow: new Float32Array(this.flow),
      shade: new Float32Array(this.shade),
    }
  }
}

/** A lock darkens from the middle of its top (`up` = +1) out to its edges (0) like a rounded clump, a little more on
 * its underside (-1), and at its sewn root, so each lock shows its own shape with a soft darker rim and the gaps between
 * locks read under the fur (no thin dark line where a thin edge shows its underside): the brightness at `arc` mm from
 * the root. */
export function tubeShade(arc: number, up: number): number {
  const root = Math.min(1, Math.max(0, arc / LOCK_ROOT_SHADE))
  // (edges at half the brightness of the top: lighter, neighbouring locks and the shingled rows ran together into one
  // fuzzy mass, worst in dark fur)
  const across = up >= 0 ? 0.5 + 0.5 * up * up : 0.5 - 0.1 * up * up
  return across * (0.7 + 0.3 * root * root * (3 - 2 * root))
}

/** Arc length (mm) over which a lock brightens from its root. */
const LOCK_ROOT_SHADE = 25

/** Spine positions (in spine steps) from x0 to x1, SUB per step, ends included. */
function stations(x0: number, x1: number): number[] {
  const out = [x0]
  for (let k = Math.floor(x0 * SUB) + 1; k / SUB < x1 - 1e-6; k++) out.push(k / SUB)
  out.push(x1)
  return out
}

/**
 * The lofted tube or ribbon of one lock along its spine: the cross-section follows the build (thin for flat, round
 * for stuffed) and the width its tip (a fork splits into two prongs). Each vertex's `flow` is the spine's tangent, so
 * the shell fur lies from the root to the tip.
 */
export function buildLockMesh(s: LockShape): MeshArrays {
  const B = new Builder()
  const lock = s.lock
  const L = s.pose.length
  // a stuffed spike is round; a lofted lock a lens with a flatter underside
  const lens = lock.build === 'stuffed' ? { u: 0.5, e: 1 } : { u: LENS_UNDER, e: LENS_EDGE }
  const row = (x: number, a: number, h: number, offset = 0): Row => {
    const f = spineAt(s, x)
    return { c: offset ? add(f.c, scl(f.b, offset)) : f.c, t: f.t, b: f.b, m: f.m, a, h, ...lens, arc: (x / SPINE_STEPS) * L }
  }
  if (lock.tip !== 'fork') {
    const rows = stations(0, SPINE_STEPS).map((x) => {
      const t = x / SPINE_STEPS
      return row(x, lockWidth(lock, t) / 2, lockThickness(lock, t, s.pile) / 2)
    })
    B.tube(rows, true, lockWidth(lock, 1) > 0.5)
    return B.mesh()
  }
  // a fork: one tube to the split, then two prongs that spread a little and come to points
  const split = FORK_AT * SPINE_STEPS
  B.tube(
    stations(0, split).map((x) => row(x, lockWidth(lock, x / SPINE_STEPS) / 2, lockThickness(lock, x / SPINE_STEPS, s.pile) / 2)),
    true,
    true,
  )
  for (const side of [-1, 1])
    B.tube(
      stations((FORK_AT - FORK_OVERLAP) * SPINE_STEPS, SPINE_STEPS).map((x) => {
        const t = x / SPINE_STEPS
        const u = Math.max(0, (t - FORK_AT) / (1 - FORK_AT))
        const total = lockWidth(lock, t)
        const taper = Math.pow(1 - u, 0.7)
        const pw = (total / 2) * taper
        return row(x, pw / 2, Math.min(pw, lockThickness(lock, t, s.pile) * taper) / 2, side * (total / 4) * (1 + 0.8 * u))
      }),
      false,
      false,
    )
  return B.mesh()
}

/** Every lock of the hair as a render mesh, in the order given (sewing order from `solveHairLocks`). */
export function buildLockMeshes(shapes: readonly LockShape[]): LockMesh[] {
  return shapes.map((s) => ({ id: s.id, mirrored: s.mirrored, layer: s.layer, mesh: buildLockMesh(s) }))
}

/** Solved shapes and tubes kept per lock between edits (`buildLocksCached`). */
export interface LockCache {
  /** What the entries were solved against: the head, the ears and the fur pile under the locks. */
  model: HeadModel | null
  ears: SolveOptions['ears']
  furPile: number
  entries: Map<string, { key: string; shapes: LockShape[]; meshes: LockMesh[] }>
}

export const newLockCache = (): LockCache => ({ model: null, ears: undefined, furPile: 0, entries: new Map() })

/** Every lock's shape and tube in sewing order, as `solveHairLocks` + `buildLockMeshes` give them, re-solving only the
 * locks whose shape can have changed since the last call: a colour edit re-solves none, a pile edit the flat and
 * two-sided locks it changes, a one-lock edit that
 * lock alone (its tube object stays the same otherwise, so the view keeps its buffers), and a change of the head fur's
 * pile under a root (`furPileAt`) that lock. A new head, new ears or a new base fur pile start afresh. */
export function buildLocksCached(cache: LockCache, model: HeadModel, hair: HairLocks, opts: SolveOptions = {}): { shapes: LockShape[]; meshes: LockMesh[] } {
  const furPile = opts.furPile ?? 0
  if (cache.model !== model || cache.ears !== opts.ears || cache.furPile !== furPile) {
    Object.assign(cache, { model, ears: opts.ears, furPile, entries: new Map() })
  }
  const pose = [hair.messiness, hair.seed, hair.length, hair.lift]
  const entries: LockCache['entries'] = new Map()
  const shapes: LockShape[] = []
  const meshes: LockMesh[] = []
  const order = hair.locks.map((l, i) => [l, i] as const).sort((x, y) => x[0].layer - y[0].layer || x[1] - y[1])
  for (const [lock] of order) {
    // colour only changes how a lock is drawn; the pile sets a flat or two-sided lock's loft (not a stuffed spike's shape)
    const { color: _c, pile: _p, ...shapeOf } = lock
    // and the head fur's pile under its root (and its mirror twin's), where it is not the same everywhere
    const furAt = opts.furPileAt
    const under = furAt ? (lock.mirror ? [false, true] : [false]).map((m) => furAt(lockRoot(model, lock, m).root.p)) : null
    const key = JSON.stringify([shapeOf, pose, lock.build === 'stuffed' ? null : (lock.pile ?? hair.pile), under])
    let e = cache.entries.get(lock.id)
    if (!e || e.key !== key) {
      const ss = (lock.mirror ? [false, true] : [false]).map((m) => solveLock(model, hair, lock, m, opts))
      e = { key, shapes: ss, meshes: buildLockMeshes(ss) }
    }
    entries.set(lock.id, e)
    shapes.push(...e.shapes)
    meshes.push(...e.meshes)
  }
  cache.entries = entries
  return { shapes, meshes }
}

/** Brightness of a lock's colour (times the hair colour): lower layers (sewn first, under the others) a little darker
 * and each lock a touch different, so neighbouring locks read apart. At most 1. */
export function lockShade(layer: number, topLayer: number, id: string): number {
  const up = topLayer > 0 ? Math.min(1, Math.max(0, layer / topLayer)) : 1
  return 0.86 + 0.11 * up + 0.03 * lockJitter(0, id, 9)
}

/** A '#rrggbb' colour times k (0..1), as '#rrggbb'. */
export function shadeHex(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.max(0, Math.min(255, Math.round(v * k))))
  return '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('')
}

// ---------------------------------------------------------------------------- drawn lengths, for the pick card

let drawn: ReadonlyMap<string, number> = new Map()
const drawnListeners = new Set<() => void>()

/** Publishes the length each lock is drawn at (a spike an ear is in the way of is drawn shorter than posed). */
export function publishDrawnLengths(shapes: readonly LockShape[]): void {
  const next = new Map<string, number>()
  for (const s of shapes) if (!s.mirrored) next.set(s.id, Math.round(s.pose.length))
  if (next.size === drawn.size && [...next].every(([k, v]) => drawn.get(k) === v)) return
  drawn = next
  for (const l of drawnListeners) l()
}

/** The lengths last published (by lock id). */
export function drawnLengths(): ReadonlyMap<string, number> {
  return drawn
}

export function subscribeDrawnLengths(listener: () => void): () => void {
  drawnListeners.add(listener)
  return () => drawnListeners.delete(listener)
}
