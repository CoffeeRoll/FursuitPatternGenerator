// How messy a hair of locks looks, measured from its solved locks (for tests and the notes): the spread of the tips'
// directions over the scalp, the spread of the locks' lift, the roughness of the hair's outline seen from the front and
// the side, and how much of the scalp the locks cover (head fur showing between them is not covered).
import type { HeadModel } from '../src/model/headModel'
import { insideEar, scalpFrame, scalpLayout, solveHairLocks, type EarObstacle, type HairLocks, type LockShape, type SolveOptions } from '../src/model/hairLocks'
import { buildLockMesh } from '../src/render/lockGeometry'
import type { Vec3 } from '../src/geometry/vec'

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const crs = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const unit = (a: Vec3): Vec3 => {
  const l = Math.hypot(...a) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

export interface MessMeasures {
  /** RMS turn (degrees) of each tip's heading along the head from where the same lock points with no messiness. */
  tipSpread: number
  /** Standard deviation across the locks of how far messiness raises each (its mean height over the head against the same
   * lock with no messiness, mm): some lifted and some lying. */
  liftSpread: number
  /** Mean height of the locks over the head (mm). */
  meanLift: number
  /** Roughness of the hair's outline (mm): how far the outline strays from itself smoothed, front, side and top views. */
  roughness: number
  /** Share of the scalp the hair should cover (behind the hairline, between and behind the ears) that a lock covers. */
  coverage: number
  /** The same over the crown (from in front of the ears to just behind them). */
  crown: number
  /** Mean thickness of the hair over that scalp (mm; the farthest lock along the head's normal, 0 where none). */
  volume: number
  /** Coverage map (rows: s every 10 mm; columns: w every 10 mm; '#' covered, '.' bare). */
  map: string
}

interface Grid {
  pts: { s: number; w: number; p: Vec3; n: Vec3; inside: boolean; crown: boolean }[]
}

function scalpGrid(model: HeadModel, ears: readonly EarObstacle[]): Grid {
  const f = scalpFrame(model)
  const { earS, earW } = scalpLayout(model)
  const besideEars = (s: number) => s - earS > -40 && s - earS < 55
  const lim = (s: number) => (besideEars(s) ? 0.55 * earW : s < earS ? Math.max(earW, 75) - 8 : Math.max(earW, 61) + 24)
  const pts: Grid['pts'] = []
  for (let s = -20; s <= earS + 140; s += 5)
    for (let w = -110; w <= 110; w += 5) {
      const { p, n } = f.at(s, w)
      const nearEar = ears.some((e) => insideEar(p, e, 6))
      const inside = !nearEar && s >= 5 && s <= earS + 105 && Math.abs(w) <= lim(s)
      pts.push({ s, w, p, n, inside, crown: inside && s >= earS - 45 && s <= earS + 30 })
    }
  return { pts }
}

/** Triangles of the locks' meshes with a box per lock, for rays. */
function lockTris(shapes: readonly LockShape[]) {
  return shapes.map((s) => {
    const m = buildLockMesh(s)
    const P = m.positions
    const lo: Vec3 = [Infinity, Infinity, Infinity]
    const hi: Vec3 = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < P.length; i += 3)
      for (let k = 0; k < 3; k++) {
        lo[k] = Math.min(lo[k], P[i + k])
        hi[k] = Math.max(hi[k], P[i + k])
      }
    return { P, I: m.indices, lo, hi }
  })
}

function rayBox(o: Vec3, d: Vec3, lo: Vec3, hi: Vec3, tMax: number): boolean {
  let t0 = 0
  let t1 = tMax
  for (let k = 0; k < 3; k++) {
    const inv = 1 / (d[k] || 1e-12)
    let a = (lo[k] - o[k]) * inv
    let b = (hi[k] - o[k]) * inv
    if (a > b) [a, b] = [b, a]
    t0 = Math.max(t0, a)
    t1 = Math.min(t1, b)
    if (t0 > t1) return false
  }
  return true
}

/** Farthest hit of a ray from o along d with any lock within tMax, or -1. */
function farthestHit(o: Vec3, d: Vec3, locks: ReturnType<typeof lockTris>, tMax: number): number {
  let best = -1
  for (const L of locks) {
    if (!rayBox(o, d, L.lo, L.hi, tMax)) continue
    const { P, I } = L
    for (let i = 0; i < I.length; i += 3) {
      const a: Vec3 = [P[3 * I[i]], P[3 * I[i] + 1], P[3 * I[i] + 2]]
      const e1 = sub([P[3 * I[i + 1]], P[3 * I[i + 1] + 1], P[3 * I[i + 1] + 2]], a)
      const e2 = sub([P[3 * I[i + 2]], P[3 * I[i + 2] + 1], P[3 * I[i + 2] + 2]], a)
      const pv = crs(d, e2)
      const det = dot(e1, pv)
      if (Math.abs(det) < 1e-9) continue
      const tv = sub(o, a)
      const u = dot(tv, pv) / det
      if (u < 0 || u > 1) continue
      const qv = crs(tv, e1)
      const v = dot(d, qv) / det
      if (v < 0 || u + v > 1) continue
      const t = dot(e2, qv) / det
      if (t > 0 && t < tMax && t > best) best = t
    }
  }
  return best
}

/** Outline roughness in one view: radial envelope of hair and head points about the head's middle, 3 degree bins. */
function outlineRoughness(hair: number[][], head: number[][]): number {
  const c = [0, 1].map((k) => head.reduce((a, p) => a + p[k], 0) / head.length)
  const N = 120
  const env = (pts: number[][]) => {
    const r = new Array<number>(N).fill(-Infinity)
    for (const p of pts) {
      const dx = p[0] - c[0]
      const dy = p[1] - c[1]
      const b = Math.floor(((Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI)) * N) % N
      r[b] = Math.max(r[b], Math.hypot(dx, dy))
    }
    return r
  }
  const rh = env(hair)
  const rk = env(head)
  const on = rh.map((r, i) => r > rk[i] + 3)
  // the outline against itself smoothed over 27 degrees: tufts, flicks and gaps stand out of it, an even mass does not
  let sum = 0
  let cnt = 0
  for (let i = 0; i < N; i++) {
    if (!on[i]) continue
    let a = 0
    let k = 0
    for (let d = -4; d <= 4; d++) {
      const b = (i + d + N) % N
      if (on[b]) {
        a += rh[b]
        k++
      }
    }
    if (k < 5) continue
    sum += Math.abs(rh[i] - a / k)
    cnt++
  }
  return cnt ? sum / cnt : 0
}

const grids = new WeakMap<HeadModel, Grid>()
const heads = new WeakMap<HeadModel, Vec3[]>()

export function messMeasures(model: HeadModel, hair: HairLocks, opts: SolveOptions & { ears: EarObstacle[] }): MessMeasures {
  let grid = grids.get(model)
  if (!grid) grids.set(model, (grid = scalpGrid(model, opts.ears)))
  let headPts = heads.get(model)
  if (!headPts) {
    const m = model as unknown as { zBack: number; zFront: number }
    headPts = []
    for (let i = 0; i <= 80; i++)
      for (let j = 0; j < 90; j++) headPts.push(model.point(m.zBack + ((m.zFront - m.zBack) * i) / 80, (2 * Math.PI * j) / 90))
    heads.set(model, headPts)
  }
  const shapes = solveHairLocks(model, hair, opts)
  const neat = new Map(solveHairLocks(model, { ...hair, messiness: 0 }, opts).map((s) => [`${s.id}${s.mirrored}`, s]))
  const nearestN = (q: Vec3) => {
    let best = grid.pts[0]
    let bd = Infinity
    for (const g of grid.pts) {
      const d = (g.p[0] - q[0]) ** 2 + (g.p[1] - q[1]) ** 2 + (g.p[2] - q[2]) ** 2
      if (d < bd) [bd, best] = [d, g]
    }
    return best.n
  }
  const heading = (s: LockShape) => {
    const t = s.tangents[s.tangents.length - 1]
    const n = nearestN(s.points[s.points.length - 1])
    return unit(sub(t, [n[0] * dot(t, n), n[1] * dot(t, n), n[2] * dot(t, n)]))
  }
  let turn2 = 0
  const heights: number[] = []
  const rises: number[] = []
  const meanH = (s: LockShape) => s.points.slice(1).reduce((a, q) => a + model.radialOffset(q), 0) / (s.points.length - 1)
  for (const s of shapes) {
    const s0 = neat.get(`${s.id}${s.mirrored}`)
    if (s0) {
      const a = Math.acos(Math.max(-1, Math.min(1, dot(heading(s), heading(s0))))) / (Math.PI / 180)
      turn2 += a * a
    }
    heights.push(meanH(s))
    if (s0) rises.push(meanH(s) - meanH(s0))
  }
  const meanLift = heights.reduce((a, b) => a + b, 0) / heights.length
  const meanRise = rises.reduce((a, b) => a + b, 0) / Math.max(1, rises.length)
  const liftSpread = Math.sqrt(rises.reduce((a, b) => a + (b - meanRise) ** 2, 0) / Math.max(1, rises.length))
  const tris = lockTris(shapes)
  let cov = 0
  let tot = 0
  let crownCov = 0
  let crownTot = 0
  let vol = 0
  const cell = new Map<string, boolean>()
  for (const g of grid.pts) {
    if (!g.inside) continue
    const o: Vec3 = [g.p[0] + g.n[0], g.p[1] + g.n[1], g.p[2] + g.n[2]]
    const t = farthestHit(o, g.n, tris, 120)
    tot++
    if (t >= 0) {
      cov++
      vol += t
    }
    if (g.crown) {
      crownTot++
      if (t >= 0) crownCov++
    }
    if (g.s % 10 === 0 && g.w % 10 === 0) cell.set(`${g.s},${g.w}`, t >= 0)
  }
  const rows: string[] = []
  const ss = [...new Set(grid.pts.map((g) => g.s))].filter((s) => s % 10 === 0)
  for (const s of ss) {
    let line = `${String(s).padStart(4)} `
    for (let w = -110; w <= 110; w += 10) {
      const c = cell.get(`${s},${w}`)
      line += c === undefined ? ' ' : c ? '#' : '.'
    }
    rows.push(line)
  }
  const hairPts: Vec3[] = []
  for (const L of tris) for (let i = 0; i < L.P.length; i += 3) hairPts.push([L.P[i], L.P[i + 1], L.P[i + 2]])
  // front, side and top views
  const views: [number, number][] = [
    [0, 1],
    [2, 1],
    [0, 2],
  ]
  const roughness =
    views.reduce(
      (a, [i, k]) =>
        a +
        outlineRoughness(
          hairPts.map((p) => [p[i], p[k]]),
          headPts.map((p) => [p[i], p[k]]),
        ),
      0,
    ) / views.length
  return {
    tipSpread: Math.sqrt(turn2 / shapes.length),
    liftSpread,
    meanLift,
    roughness,
    coverage: cov / tot,
    crown: crownTot ? crownCov / crownTot : 1,
    volume: vol / tot,
    map: rows.join('\n'),
  }
}
