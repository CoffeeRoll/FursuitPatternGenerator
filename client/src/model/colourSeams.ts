import type { Polygon } from 'polygon-clipping'
import type { FurFill, Marking } from './design'
import { seamLines, type SeamLayout, type UV } from './furSeams'
import { pointInPoly } from './paramPath'
import type { HeadRegions, Region } from './regions'

/**
 * Seams of the fur pattern that are not in the seam layout.
 *
 * The pattern cuts the fur into one piece per polygon of each fur region (a seam face cut by the
 * markings and fills). Where two of those pieces meet on a line that is no layout seam, the pattern
 * still has a seam there: the edge of a marking (a colour seam), or the centre line where a left and
 * a right piece meet (a centre seam). These are found from the pieces' outlines: every outline edge
 * with another piece on its far side that lies on no visible layout seam.
 */

export type ColourSeamKind = 'colour' | 'centre'

export interface ColourSeam {
  /** Stable while the pieces on either side stay the same. */
  id: string
  kind: ColourSeamKind
  /** The fur pieces on either side, as `${region.id}#${polygon index}` (the keys of PieceTint). */
  pieces: [string, string]
  /** The fur regions on either side. */
  regions: [Region, Region]
  /** The seam in head parameter space (u, v). */
  pts: UV[]
}

/** A point this close (in u, v) to a seam line lies on it. */
export const ON_SEAM = 1.5e-3
/**
 * How far across an outline edge to look for the piece on the other side (u, v), nearest first: a
 * marking edge that meets a layout seam at a shallow angle leaves a thin sliver of piece between them.
 */
export const ACROSS = [3e-4, 8e-4, 1.5e-3, 2.5e-3]

interface PieceRef {
  region: Region
  key: string
  poly: Polygon
  box: [number, number, number, number]
}

function boxOf(poly: Polygon): [number, number, number, number] {
  let a = Infinity
  let b = Infinity
  let c = -Infinity
  let d = -Infinity
  for (const [u, v] of poly[0]) {
    a = Math.min(a, u)
    b = Math.min(b, v)
    c = Math.max(c, u)
    d = Math.max(d, v)
  }
  return [a, b, c, d]
}

/** Every fur pattern piece on the head: one per polygon of each fur region. */
export function headFurPieces(regions: Pick<HeadRegions, 'fur'>): PieceRef[] {
  return regions.fur.flatMap((region) =>
    region.geom.map((poly, i) => ({ region, key: `${region.id}#${i}`, poly, box: boxOf(poly) })),
  )
}

/** The piece that holds (u, v), or null (an opening, or off the head). u wraps round at ±pi. */
function pieceAt(pieces: PieceRef[], u: number, v: number, skip: PieceRef | null): PieceRef | null {
  if (u > Math.PI) u -= 2 * Math.PI
  else if (u < -Math.PI) u += 2 * Math.PI
  for (const p of pieces) {
    if (p === skip) continue
    const [a, b, c, d] = p.box
    if (u < a || u > c || v < b || v > d) continue
    if (pointInPoly(u, v, p.poly)) return p
  }
  return null
}

/** Segments of the visible layout seams, bucketed on a grid for nearest-line lookups. */
export class SeamLineIndex {
  private cells = new Map<string, number[]>()
  private segs: number[] = []
  private static CELL = 0.05

  constructor(lines: UV[][]) {
    for (const line of lines)
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]]
        const id = this.segs.length / 4
        this.segs.push(a[0], a[1], b[0], b[1])
        const C = SeamLineIndex.CELL
        const [u0, u1] = [Math.min(a[0], b[0]) - ON_SEAM, Math.max(a[0], b[0]) + ON_SEAM]
        const [v0, v1] = [Math.min(a[1], b[1]) - ON_SEAM, Math.max(a[1], b[1]) + ON_SEAM]
        for (let x = Math.floor(u0 / C); x <= Math.floor(u1 / C); x++)
          for (let y = Math.floor(v0 / C); y <= Math.floor(v1 / C); y++) {
            const k = `${x},${y}`
            const list = this.cells.get(k)
            if (list) list.push(id)
            else this.cells.set(k, [id])
          }
      }
  }

  /**
   * Distance (u, v) from the point to the nearest line when it is within ON_SEAM, else Infinity.
   * u wraps round at ±pi (the bottom centre line is one line).
   */
  distance(u: number, v: number): number {
    let best = this.nearest(u, v)
    if (u > Math.PI - 2 * ON_SEAM) best = Math.min(best, this.nearest(u - 2 * Math.PI, v))
    else if (u < -Math.PI + 2 * ON_SEAM) best = Math.min(best, this.nearest(u + 2 * Math.PI, v))
    return best <= ON_SEAM ? best : Infinity
  }

  private nearest(u: number, v: number): number {
    const C = SeamLineIndex.CELL
    const list = this.cells.get(`${Math.floor(u / C)},${Math.floor(v / C)}`)
    let best = Infinity
    if (!list) return best
    for (const id of list) {
      const s = this.segs
      const [ax, ay, bx, by] = [s[id * 4], s[id * 4 + 1], s[id * 4 + 2], s[id * 4 + 3]]
      const dx = bx - ax
      const dy = by - ay
      const l2 = dx * dx + dy * dy
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / l2)) : 0
      const d = Math.hypot(u - (ax + t * dx), v - (ay + t * dy))
      if (d < best) best = d
    }
    return best
  }
}

/** The edge from a to b runs along a line of the index: its quarter points all lie on it. */
export function runsAlong(index: SeamLineIndex, a: UV, b: UV): boolean {
  return [0.25, 0.5, 0.75].every((t) => index.distance(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) < Infinity)
}

/** The lines of every layout seam that divides the fur (hidden seams do not). */
export function layoutSeamLines(layout: SeamLayout): UV[][] {
  return layout.seams.filter((s) => !s.hidden).flatMap((s) => seamLines(s))
}

const onCentre = (a: UV, b: UV) =>
  (Math.abs(a[0]) < ON_SEAM && Math.abs(b[0]) < ON_SEAM) ||
  (Math.abs(Math.abs(a[0]) - Math.PI) < ON_SEAM && Math.abs(Math.abs(b[0]) - Math.PI) < ON_SEAM)

type Across = { other: PieceRef; kind: ColourSeamKind } | null

/** The piece across the outline edge a-b of piece p, when no layout seam runs along the edge. */
function acrossEdge(pieces: PieceRef[], layout: SeamLineIndex, p: PieceRef, a: UV, b: UV): Across {
  const du = b[0] - a[0]
  const dv = b[1] - a[1]
  const l = Math.hypot(du, dv)
  if (l < 1e-9 || runsAlong(layout, a, b)) return null
  const mu = (a[0] + b[0]) / 2
  const mv = (a[1] + b[1]) / 2
  for (const d of ACROSS) {
    const nu = (-dv / l) * d
    const nv = (du / l) * d
    const inside1 = pointInPoly(mu + nu, mv + nv, p.poly)
    if (inside1 === pointInPoly(mu - nu, mv - nv, p.poly)) continue
    const other = inside1 ? pieceAt(pieces, mu - nu, mv - nv, p) : pieceAt(pieces, mu + nu, mv + nv, p)
    if (other) return { other, kind: onCentre(a, b) ? 'centre' : 'colour' }
  }
  return null
}

/** A ring's points without the closing repeat of the first. */
function openRing(ring: Polygon[number]): UV[] {
  const n = ring.length
  const closed = n > 1 && ring[0][0] === ring[n - 1][0] && ring[0][1] === ring[n - 1][1]
  return (closed ? ring.slice(0, n - 1) : ring) as UV[]
}

/**
 * The seams between fur pieces that are not layout seams, each drawn once: from the piece listed
 * first in `regions.fur`, plus any stretch that only the other piece's outline has (the two outlines
 * need not share their vertices).
 */
export function colourSeams(regions: Pick<HeadRegions, 'fur' | 'furSeams'>): ColourSeam[] {
  const pieces = headFurPieces(regions)
  const order = new Map(pieces.map((p, i) => [p, i]))
  const layout = new SeamLineIndex(layoutSeamLines(regions.furSeams))
  const rings: { p: PieceRef; pts: UV[]; across: Across[] }[] = []
  for (const p of pieces)
    for (const ring of p.poly) {
      const pts = openRing(ring)
      if (pts.length < 3) continue
      rings.push({ p, pts, across: pts.map((a, i) => acrossEdge(pieces, layout, p, a, pts[(i + 1) % pts.length])) })
    }
  const first = (p: PieceRef, x: NonNullable<Across>) => order.get(p)! < order.get(x.other)!
  // The edges drawn from the piece listed first, per pair of pieces.
  const firstLines = new Map<string, UV[][]>()
  for (const { p, pts, across } of rings)
    across.forEach((x, i) => {
      if (!x || !first(p, x)) return
      const k = `${p.key}|${x.other.key}`
      const lines = firstLines.get(k) ?? []
      lines.push([pts[i], pts[(i + 1) % pts.length]])
      firstLines.set(k, lines)
    })
  const firstIndex = new Map([...firstLines].map(([k, lines]) => [k, new SeamLineIndex(lines)]))
  for (const { p, pts, across } of rings)
    across.forEach((x, i) => {
      if (!x || first(p, x)) return
      const index = firstIndex.get(`${x.other.key}|${p.key}`)
      if (index && runsAlong(index, pts[i], pts[(i + 1) % pts.length])) across[i] = null
    })

  // Runs of edges with the same piece across them become one seam.
  const out: ColourSeam[] = []
  const count = new Map<string, number>()
  const same = (x: Across, y: Across) => !!x && !!y && x.other === y.other && x.kind === y.kind
  for (const { p, pts, across } of rings) {
    const n = pts.length
    let start = 0
    if (!across.every((x) => same(x, across[0])))
      while (same(across[start], across[(start + n - 1) % n])) start = (start + 1) % n
    let i = 0
    while (i < n) {
      const x = across[(start + i) % n]
      if (!x) {
        i++
        continue
      }
      const line: UV[] = [pts[(start + i) % n]]
      let j = i
      while (j < n && same(across[(start + j) % n], x)) {
        line.push(pts[(start + j + 1) % n])
        j++
      }
      i = j
      const pair = `${p.key}|${x.other.key}`
      const c = count.get(pair) ?? 0
      count.set(pair, c + 1)
      out.push({ id: `${x.kind}:${pair}:${c}`, kind: x.kind, pieces: [p.key, x.other.key], regions: [p.region, x.other.region], pts: line })
    }
  }
  return out
}

const cache = new WeakMap<object, ColourSeam[]>()

/** colourSeams, worked out once per regions object (the 3D view and the panel share it). */
export function colourSeamsOf(regions: Pick<HeadRegions, 'fur' | 'furSeams'>): ColourSeam[] {
  let out = cache.get(regions)
  if (!out) cache.set(regions, (out = colourSeams(regions)))
  return out
}

/**
 * The edge of the fur round the nose, in (u, v): one line per nose polygon, its outline without the
 * parts of its ring that lie inside the nose (the nose tip at v = 0 and the centre line under it at
 * u = ±pi). The pattern cuts the fur there and it is glued to the nose, so the Seams tab draws it
 * like a colour edge. The line runs from u = pi round to u = -pi, which is the same point on the head.
 */
export function noseEdges(regions: Pick<HeadRegions, 'nose'>): UV[][] {
  const inside = (a: UV, b: UV) =>
    (a[1] < 1e-6 && b[1] < 1e-6) || (Math.abs(Math.abs(a[0]) - Math.PI) < 1e-6 && Math.abs(Math.abs(b[0]) - Math.PI) < 1e-6 && a[0] * b[0] > 0)
  const out: UV[][] = []
  for (const poly of regions.nose) {
    const ring = poly[0]
    const runs: UV[][] = []
    let cur: UV[] = []
    for (let i = 0; i + 1 < ring.length; i++) {
      const a: UV = [ring[i][0], ring[i][1]]
      const b: UV = [ring[i + 1][0], ring[i + 1][1]]
      if (inside(a, b)) {
        if (cur.length > 1) runs.push(cur)
        cur = []
        continue
      }
      if (!cur.length) cur.push(a)
      cur.push(b)
    }
    if (cur.length > 1) runs.push(cur)
    // a ring that starts part way along its outline: join the last run onto the first
    if (runs.length > 1) {
      const first = runs[0]
      const last = runs[runs.length - 1]
      const [fu, fv] = first[0]
      const [lu, lv] = last[last.length - 1]
      if (fu === lu && fv === lv) runs.splice(0, 1, [...runs.pop()!, ...first.slice(1)])
    }
    out.push(...runs)
  }
  return out
}

/** What a colour seam is the edge of, for its card. */
export function colourSeamCause(seam: ColourSeam): { marking: Marking | null; fill: FurFill | null } {
  const [a, b] = seam.regions
  const marking = a.marking && b.marking ? (a.marking === b.marking ? null : b.marking) : (a.marking ?? b.marking ?? null)
  const fill = a.fill && b.fill ? (a.fill === b.fill ? null : b.fill) : (a.fill ?? b.fill ?? null)
  return { marking, fill }
}

/** The card for a selected colour or centre seam: what it is, and what shapes it. */
export function describeColourSeam(seam: ColourSeam): { title: string; text: string; marking: Marking | null } {
  const [a, b] = seam.regions
  const between = a.name === b.name ? `Pattern pieces: the two ${a.name} pieces.` : `Pattern pieces: ${a.name} and ${b.name}.`
  if (seam.kind === 'centre')
    return { title: 'Centre seam', text: `The left and right pieces are sewn together here. ${between}`, marking: null }
  const { marking, fill } = colourSeamCause(seam)
  if (marking)
    return {
      title: `Edge of ${marking.name}`,
      text: `Edge of the ${marking.name} marking. It is sewn like any seam. Shape it with the marking's settings. ${between}`,
      marking,
    }
  if (fill)
    return { title: 'Edge of a painted piece', text: `The pattern cuts the fur here because the colours differ. It is sewn like any seam. ${between}`, marking: null }
  return { title: 'Colour seam', text: `The pattern cuts the fur here. It is sewn like any seam. ${between}`, marking: null }
}
