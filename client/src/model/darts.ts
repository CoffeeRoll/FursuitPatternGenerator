import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from 'polygon-clipping'
import type { FoamDart, SeamEnd } from './design'
import type { HeadModel } from './headModel'
import { BOUNDARY_SEAMS, clampUV, polyAt, seamEndAt, splineThrough, type SeamHandle, type SeamLayout, type UV } from './furSeams'
import { pointInPoly } from './paramPath'
import { type Vec3, dot, len, scale, sub } from '../geometry/vec'

/**
 * Darts in the foam base. A dart is a V cut from an edge of a foam piece (a foam seam, an eye or neck opening, or
 * the outline) to a tip inside the piece, glued closed so the flat foam curves two ways. It is cut from its piece
 * as a thin wedge from the edge to the tip: the piece stays one polygon with a slit, and the flattener opens the
 * slit to whatever angle the curve needs.
 */

/** A dart as it lies on a head: its centre line from the edge to the tip, and its handles. */
export interface EvalDart {
  id: string
  /** "Dart 1", "Dart 2", ... in the order of the foam layout. */
  name: string
  /** Centre line from the edge to the tip for the character's left side (or the whole dart when not mirrored). */
  pts: UV[]
  mirror: boolean
  /** The seam the dart starts on, or null: on an opening or the outline, or its seam was removed or hidden. */
  start: SeamEnd | null
  handles: SeamHandle[]
}

/** Why a dart is not cut. */
export type DartProblem = 'edge' | 'short' | 'piece' | 'outside'

/** One side's dart as cut from a foam piece. */
export interface DartCut {
  id: string
  name: string
  /** Which copy: the dart as stored, or its mirror image. */
  mirrored: boolean
  /** The foam piece (region id) it is cut from; null when it is not cut. */
  regionId: string | null
  /** Centre line as cut, from the edge to the tip. */
  line: UV[]
  /** The wedge taken out of the piece (in u, v), closed ring; empty when not cut. */
  wedge: Ring
  /** Index of the tip in `wedge`: points before it are one side of the slit, after it the other. */
  tip: number
  /** Length of the dart from the edge to the tip (mm). */
  length: number
  problem?: DartProblem
}

/** Half the width of the slit where the dart meets the edge (mm); the flattener opens it to the V the curve needs. */
const HALF_WIDTH = 0.5
/** The slit runs on this far past the dart's start, out across the edge, so it opens cleanly onto it (mm). */
const RUN_OUT = 3
/** A dart starts on an edge when its first point is this close to its piece's outline or an opening (mm). */
export const DART_EDGE_TOL = 2.5
/** The tip stays at least this far inside the piece (mm). */
const TIP_GAP = 1.5
/** Darts shorter than this are not cut (mm). */
export const MIN_DART_LENGTH = 6

const mirrorUV = (p: UV): UV => [-p[0], p[1]]

/** Evaluates a foam layout's darts on a head, given the foam seams they start on. */
export function evaluateDarts(layout: SeamLayout, darts: readonly FoamDart[]): EvalDart[] {
  return darts.map((d, i) => {
    const ctrl = d.points.map((p) => [p[0], p[1]] as UV)
    let start = d.start
    let p0: UV | null = null
    if (start) {
      const b = BOUNDARY_SEAMS[start.seam]
      const target = b ? { pts: b.pts, closed: false, hidden: false } : layout.byId.get(start.seam)
      if (!target || target.hidden) start = null
      else {
        const pts = target.closed ? [...target.pts, target.pts[0]] : target.pts
        const p = polyAt(pts, start.t)
        p0 = start.flip ? mirrorUV(p) : p
      }
    }
    if (p0) ctrl[0] = p0
    const pts = splineThrough(ctrl, false).map(clampUV)
    if (p0) pts[0] = p0
    const handles: SeamHandle[] = ctrl.map((p, k) => ({
      role: k === 0 ? 'start' : k === ctrl.length - 1 ? 'end' : 'mid',
      index: k,
      uv: p,
      attached: k === 0 && !!p0,
    }))
    return { id: d.id, name: `Dart ${i + 1}`, pts, mirror: d.mirror, start, handles }
  })
}

/** The dart's centre lines as they lie on the head: the stored one and, when mirrored, its mirror image. */
export function dartLines(d: EvalDart): UV[][] {
  return d.mirror ? [d.pts, d.pts.map(mirrorUV)] : [d.pts]
}

/** Position and tangents of the head surface at (u, v). */
function frame(model: HeadModel, u: number, v: number): { p: Vec3; pu: Vec3; pv: Vec3 } {
  const h = 1e-4
  const z = model.zOfV(v)
  const p = model.point(z, u)
  const pu = scale(sub(model.point(z, u + h), p), 1 / h)
  const v2 = v + h <= 1 ? v + h : v - h
  const pv = scale(sub(model.point(model.zOfV(v2), u), p), 1 / (v2 - v))
  return { p, pu, pv }
}

const dist3 = (a: Vec3, b: Vec3) => len(sub(a, b))

/** The line resampled about every millimetre, with arc length (mm) from its start. */
function densify(model: HeadModel, pts: UV[]): { q: UV[]; s: number[] } {
  const P = (p: UV) => model.point(model.zOfV(p[1]), p[0])
  const q: UV[] = [pts[0]]
  const s = [0]
  let prev = P(pts[0])
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    const n = Math.max(1, Math.ceil(dist3(P(a), P(b)) / 1))
    for (let k = 1; k <= n; k++) {
      const c: UV = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]
      const pc = P(c)
      s.push(s[s.length - 1] + dist3(prev, pc))
      q.push(c)
      prev = pc
    }
  }
  return { q, s }
}

/** Distance (mm, roughly: the local scale of the surface at `p`) from `p` to the polygon's outline and holes. */
function edgeDistance(model: HeadModel, poly: Polygon, p: UV): number {
  const f = frame(model, p[0], p[1])
  const su = len(f.pu)
  const sv = len(f.pv)
  let best = Infinity
  for (const ring of poly)
    for (let i = 0; i + 1 < ring.length; i++) {
      const ax = (ring[i][0] - p[0]) * su
      const ay = (ring[i][1] - p[1]) * sv
      const bx = (ring[i + 1][0] - p[0]) * su
      const by = (ring[i + 1][1] - p[1]) * sv
      const dx = bx - ax
      const dy = by - ay
      const l2 = dx * dx + dy * dy
      const t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0
      best = Math.min(best, Math.hypot(ax + dx * t, ay + dy * t))
    }
  return best
}

/** At point i of a densified line: the direction along it (u, v), its length on the head, and the direction
 *  across it on the surface, one millimetre long. */
function acrossAt(model: HeadModel, q: UV[], i: number): { t: UV; tl: number; c: UV } {
  const n = q.length
  const a = q[Math.max(0, i - 1)]
  const b = q[Math.min(n - 1, i + 1)]
  const t: UV = [b[0] - a[0], b[1] - a[1]]
  const f = frame(model, q[i][0], q[i][1])
  const T = [f.pu[0] * t[0] + f.pv[0] * t[1], f.pu[1] * t[0] + f.pv[1] * t[1], f.pu[2] * t[0] + f.pv[2] * t[1]] as Vec3
  const tl = len(T) || 1
  let c: UV = [dot(f.pv, T), -dot(f.pu, T)]
  const N: Vec3 = [f.pu[0] * c[0] + f.pv[0] * c[1], f.pu[1] * c[0] + f.pv[1] * c[1], f.pu[2] * c[0] + f.pv[2] * c[1]]
  const nl = len(N) || 1
  c = [c[0] / nl, c[1] / nl]
  return { t, tl, c }
}

/**
 * The two sides of a dart's V as the editor draws it on the head, from the edge to the tip: a quarter of the
 * dart's length apart at the edge (at most `maxOpen` mm). How far the dart really opens depends on the curve;
 * the flattened piece shows that.
 */
export function dartV(model: HeadModel, line: UV[], maxOpen = 12): [UV[], UV[]] {
  const { q, s } = densify(model, line)
  const S = s[q.length - 1] || 1
  const half = Math.min(maxOpen, S / 4) / 2
  const left: UV[] = []
  const right: UV[] = []
  for (let i = 0; i < q.length; i++) {
    const { c } = acrossAt(model, q, i)
    const h = half * (1 - s[i] / S)
    left.push([q[i][0] + c[0] * h, q[i][1] + c[1] * h])
    right.push([q[i][0] - c[0] * h, q[i][1] - c[1] * h])
  }
  return [left, right]
}

/** The thin wedge around a dart's centre line: full width at the edge, nothing at the tip. */
function wedgeRing(model: HeadModel, q: UV[], s: number[]): { ring: Ring; tip: number } {
  const n = q.length
  const S = s[n - 1]
  const left: UV[] = []
  const right: UV[] = []
  let out0: [UV, UV] | null = null
  for (let i = 0; i < n - 1; i++) {
    // the direction across the line on the surface, one millimetre long
    const { t, tl, c } = acrossAt(model, q, i)
    const h = HALF_WIDTH * (1 - s[i] / S)
    left.push([q[i][0] + c[0] * h, q[i][1] + c[1] * h])
    right.push([q[i][0] - c[0] * h, q[i][1] - c[1] * h])
    if (i === 0) {
      const e: UV = [q[0][0] - (t[0] / tl) * RUN_OUT, q[0][1] - (t[1] / tl) * RUN_OUT]
      out0 = [
        [e[0] + c[0] * HALF_WIDTH, e[1] + c[1] * HALF_WIDTH],
        [e[0] - c[0] * HALF_WIDTH, e[1] - c[1] * HALF_WIDTH],
      ]
    }
  }
  const ring: UV[] = [out0![0], ...left, q[n - 1], ...right.reverse(), out0![1]]
  ring.push(ring[0])
  return { ring, tip: left.length + 1 }
}

interface Piece {
  id: string
  geom: MultiPolygon
}

/**
 * Cuts the darts from the foam pieces (in place: each piece's geometry loses its darts' wedges). A dart belongs to
 * the piece its first few millimetres lie in; it is cut only when it starts on an edge of that piece, and it ends
 * at its tip or where it would leave the piece. Each copy of a mirrored dart is judged on its own piece; where both
 * copies run alike, the second wedge is the exact mirror image of the first, so mirrored pieces still pair. Two
 * copies cut from one piece (a centre piece) are told apart as "Dart N (left)" and "Dart N (right)".
 */
export function cutDarts(model: HeadModel, pieces: Piece[], darts: readonly EvalDart[]): DartCut[] {
  const cuts: DartCut[] = []
  const find = (p: UV) => {
    for (const r of pieces) {
      const k = r.geom.findIndex((poly) => pointInPoly(p[0], p[1], poly))
      if (k >= 0) return { r, k }
    }
    return null
  }
  const rings = (g: MultiPolygon) => g.reduce((n, poly) => n + poly.length, 0)
  for (const d of darts) {
    const { q, s } = densify(model, d.pts)
    const total = s[s.length - 1]
    const base = { id: d.id, name: d.name, regionId: null, wedge: [] as Ring, tip: 0 }
    if (total < MIN_DART_LENGTH) {
      cuts.push({ ...base, mirrored: false, line: d.pts, length: total, problem: 'short' })
      if (d.mirror) cuts.push({ ...base, mirrored: true, line: d.pts.map(mirrorUV), length: total, problem: 'short' })
      continue
    }
    const sides: { mirrored: boolean; map: (p: UV) => UV }[] = [{ mirrored: false, map: (p) => p }]
    if (d.mirror) sides.push({ mirrored: true, map: mirrorUV })
    // the stored copy's wedge, when it was cut: a mirror copy that runs alike takes its exact mirror image
    let first: { end: number; ring: Ring; tip: number } | null = null
    const own: DartCut[] = []
    for (const side of sides) {
      const qs = side.mirrored ? q.map(mirrorUV) : q
      const probeAt = s.findIndex((x) => x >= Math.min(2, total / 3))
      const hit = find(qs[probeAt])
      if (!hit) {
        own.push({ ...base, mirrored: side.mirrored, line: d.pts.map(side.map), length: total, problem: 'outside' })
        continue
      }
      const poly = hit.r.geom[hit.k]
      // where this copy leaves its piece (cut short there), and whether it starts on an edge of it
      let end = q.length - 1
      for (let i = probeAt; i < q.length; i++)
        if (!pointInPoly(qs[i][0], qs[i][1], poly)) {
          end = i - 1
          const sEnd = s[end]
          while (end > probeAt && s[end] > sEnd - TIP_GAP) end--
          break
        }
      const length = s[end]
      const line = qs.slice(0, end + 1)
      if (length < MIN_DART_LENGTH || edgeDistance(model, poly, qs[0]) > DART_EDGE_TOL) {
        own.push({ ...base, mirrored: side.mirrored, line: d.pts.map(side.map), length, problem: length < MIN_DART_LENGTH ? 'short' : 'edge' })
        continue
      }
      let w: { ring: Ring; tip: number }
      if (side.mirrored && first && first.end === end) w = { ring: first.ring.map((p) => mirrorUV(p as UV)), tip: first.tip }
      else w = wedgeRing(model, line, s.slice(0, end + 1))
      if (!side.mirrored) first = { end, ...w }
      let geom: MultiPolygon
      try {
        geom = polygonClipping.difference(hit.r.geom, [w.ring])
      } catch {
        own.push({ ...base, mirrored: side.mirrored, line, length, problem: 'piece' })
        continue
      }
      if (geom.length !== hit.r.geom.length || rings(geom) > rings(hit.r.geom)) {
        // a wedge that would cut the piece in two is left out; one that leaves a closed hole does not open onto an edge
        own.push({ ...base, mirrored: side.mirrored, line, length, problem: geom.length !== hit.r.geom.length ? 'piece' : 'edge' })
        continue
      }
      hit.r.geom = geom
      own.push({ ...base, mirrored: side.mirrored, regionId: hit.r.id, line, wedge: w.ring, tip: w.tip, length })
    }
    if (own.length === 2 && own[0].regionId && own[0].regionId === own[1].regionId)
      for (const c of own) c.name = `${d.name} (${c.line.reduce((a, p) => a + p[0], 0) >= 0 ? 'left' : 'right'})`
    cuts.push(...own)
  }
  return cuts
}

/**
 * Which side of which dart a point of a piece's outline lies on ('Dart 1|a|40', 'Dart 1|b|40': name, side, length
 * in mm), or null. The point must
 * lie on the dart's wedge, as the outline of a piece cut by `cutDarts` does along the dart.
 */
export function dartSideAt(cuts: readonly DartCut[], u: number, v: number, tol = 1e-6): string | null {
  for (const c of cuts) {
    if (!c.regionId) continue
    const r = c.wedge
    // every segment but the closing one, which runs across the mouth outside the piece
    for (let i = 0; i + 2 < r.length; i++) {
      const a = r[i]
      const b = r[i + 1]
      const dx = b[0] - a[0]
      const dy = b[1] - a[1]
      const l2 = dx * dx + dy * dy
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((u - a[0]) * dx + (v - a[1]) * dy) / l2)) : 0
      if (Math.hypot(a[0] + dx * t - u, a[1] + dy * t - v) < tol) return `${c.name}|${i < c.tip ? 'a' : 'b'}|${Math.round(c.length)}`
    }
  }
  return null
}


/**
 * True when `p` lies on an edge of a foam piece (its outline, an opening or a dart's slit) within DART_EDGE_TOL:
 * where a dart can start. A seam line is not always such an edge: the centre line runs through the Head top strip.
 */
export function onFoamEdge(model: HeadModel, pieces: readonly Piece[], p: UV): boolean {
  return pieces.some((r) => r.geom.some((poly) => edgeDistance(model, poly, p) <= DART_EDGE_TOL))
}

/**
 * A dart from the nearest edge of a piece to a spot inside it (the foam check's worst spot): its
 * start on the nearest point of the piece's outline or openings, attached to the seam there when one
 * is within DART_EDGE_TOL; mirrored darts are stored for the character's left, as the Add dart tool
 * stores them. The slits of the darts already cut (`cuts`) are not edges a new dart starts from: a dart
 * started on another dart's slit would be cut only while that dart exists. Null when the spot is too near
 * the edge for a dart.
 */
export function dartToSpot(
  model: HeadModel,
  layout: SeamLayout,
  poly: Polygon,
  spot: UV,
  mirror: boolean,
  id: string,
  cuts: readonly DartCut[] = [],
): FoamDart | null {
  const at = (p: UV) => model.point(model.zOfV(p[1]), p[0])
  const S = at(spot)
  const d3 = (p: UV) => len(sub(at(p), S))
  let best: { uv: UV; d: number } | null = null
  for (const ring of poly)
    for (let i = 0; i + 1 < ring.length; i++) {
      const a = ring[i] as UV
      const b = ring[i + 1] as UV
      if (cuts.length && dartSideAt(cuts, a[0], a[1], 1e-5) && dartSideAt(cuts, b[0], b[1], 1e-5)) continue
      for (let k = 0; k <= 8; k++) {
        const q: UV = [a[0] + ((b[0] - a[0]) * k) / 8, a[1] + ((b[1] - a[1]) * k) / 8]
        const d = d3(q)
        if (!best || d < best.d) best = { uv: q, d }
      }
    }
  if (!best || best.d < MIN_DART_LENGTH) return null
  const snap = seamEndAt(model, layout, best.uv, DART_EDGE_TOL)
  let points: [number, number][] = [snap ? [snap.uv[0], snap.uv[1]] : [best.uv[0], best.uv[1]], [spot[0], spot[1]]]
  let start: SeamEnd | null = snap?.end ?? null
  if (mirror && points[0][0] < 0) {
    points = points.map(([u, v]) => [-u, v])
    start = start ? (start.flip ? { seam: start.seam, t: start.t } : { ...start, flip: true }) : null
  }
  return { id, points, mirror, start }
}
