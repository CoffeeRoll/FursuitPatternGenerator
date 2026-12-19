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
/** How far across an outline edge to look for the piece on the other side (u, v). */
const ACROSS = 2.5e-3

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

  /** Distance (u, v) from the point to the nearest line, up to `max` (Infinity when none is that near). */
  distance(u: number, v: number, max = ON_SEAM): number {
    const C = SeamLineIndex.CELL
    const list = this.cells.get(`${Math.floor(u / C)},${Math.floor(v / C)}`)
    let best = Infinity
    if (!list) return best
    for (const id of list) {
      const [ax, ay, bx, by] = this.segs.slice(id * 4, id * 4 + 4)
      const dx = bx - ax
      const dy = by - ay
      const l2 = dx * dx + dy * dy
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / l2)) : 0
      const d = Math.hypot(u - (ax + t * dx), v - (ay + t * dy))
      if (d < best) best = d
    }
    return best <= max ? best : Infinity
  }
}

/** The lines of every layout seam that divides the fur (hidden seams do not). */
export function layoutSeamLines(layout: SeamLayout): UV[][] {
  return layout.seams.filter((s) => !s.hidden).flatMap((s) => seamLines(s))
}

const onCentre = (a: UV, b: UV) =>
  (Math.abs(a[0]) < ON_SEAM && Math.abs(b[0]) < ON_SEAM) ||
  (Math.abs(Math.abs(a[0]) - Math.PI) < ON_SEAM && Math.abs(Math.abs(b[0]) - Math.PI) < ON_SEAM)

/**
 * The seams between fur pieces that are not layout seams, each drawn once (from the piece listed
 * first in `regions.fur`).
 */
export function colourSeams(regions: Pick<HeadRegions, 'fur' | 'furSeams'>): ColourSeam[] {
  const pieces = headFurPieces(regions)
  const order = new Map(pieces.map((p, i) => [p, i]))
  const layout = new SeamLineIndex(layoutSeamLines(regions.furSeams))
  const out: ColourSeam[] = []
  const count = new Map<string, number>()
  for (const p of pieces) {
    for (const ring of p.poly) {
      const n = ring.length - (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? 1 : 0)
      if (n < 3) continue
      // What is across each edge: the piece there and the kind of seam, or null when nothing is drawn.
      const across: ({ other: PieceRef; kind: ColourSeamKind } | null)[] = []
      for (let i = 0; i < n; i++) {
        const a = ring[i] as UV
        const b = ring[(i + 1) % n] as UV
        const mu = (a[0] + b[0]) / 2
        const mv = (a[1] + b[1]) / 2
        const du = b[0] - a[0]
        const dv = b[1] - a[1]
        const l = Math.hypot(du, dv)
        const onLayout = [0.25, 0.5, 0.75].every((t) => layout.distance(a[0] + du * t, a[1] + dv * t) < Infinity)
        if (l < 1e-9 || onLayout) {
          across.push(null)
          continue
        }
        const nu = (-dv / l) * ACROSS
        const nv = (du / l) * ACROSS
        const inside1 = pointInPoly(mu + nu, mv + nv, p.poly)
        const inside2 = pointInPoly(mu - nu, mv - nv, p.poly)
        if (inside1 === inside2) {
          across.push(null)
          continue
        }
        const other = inside1 ? pieceAt(pieces, mu - nu, mv - nv, p) : pieceAt(pieces, mu + nu, mv + nv, p)
        // Drawn once, from the piece listed first.
        if (!other || order.get(other)! < order.get(p)!) {
          across.push(null)
          continue
        }
        across.push({ other, kind: onCentre(a, b) ? 'centre' : 'colour' })
      }
      // Runs of edges with the same piece across them become one seam.
      const same = (x: (typeof across)[number], y: (typeof across)[number]) =>
        !!x && !!y && x.other === y.other && x.kind === y.kind
      let start = 0
      if (across.every((x) => same(x, across[0]))) start = 0
      else while (same(across[start], across[(start + n - 1) % n])) start = (start + 1) % n
      let i = 0
      while (i < n) {
        const k = (start + i) % n
        const x = across[k]
        if (!x) {
          i++
          continue
        }
        const pts: UV[] = [ring[k] as UV]
        let j = i
        while (j < n && same(across[(start + j) % n], x)) {
          pts.push(ring[(start + j + 1) % n] as UV)
          j++
        }
        i = j
        const pair = `${p.key}|${x.other.key}`
        const c = count.get(pair) ?? 0
        count.set(pair, c + 1)
        out.push({
          id: `${x.kind}:${pair}:${c}`,
          kind: x.kind,
          pieces: [p.key, x.other.key],
          regions: [p.region, x.other.region],
          pts,
        })
      }
    }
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
