import polylabel from 'polylabel'
import type { Polygon } from 'polygon-clipping'
import type { FurFill } from './design'
import { pointInPoly } from './paramPath'
import type { Region } from './regions'
import type { UV } from './furSeams'

/**
 * The fur pieces as the seams tab lists them, and the names given to them.
 *
 * A piece's own name is kept on a fill (`FurFill.name`), the paint bucket's record for the piece under a point, so
 * it follows the piece as seams move and the head changes, and goes wherever the piece's name goes: the pattern,
 * the sewing guide and the piece lists.
 */

/** One row of the Pieces list: a fur piece, or a left and right pair cut as mirror images. */
export interface FurPieceRow {
  /** `${region.id}#${polygon index}` of the piece (the left one of a pair). */
  key: string
  name: string
  side: Region['side']
  /** Cut twice: the left piece and its mirror image on the right. */
  pair: boolean
  color: string
  /** A point well inside the piece (the left one of a pair), in head parameter space. */
  at: UV
  poly: Polygon
  /** The name was given to it (not the one it gets from the panels and markings it covers). */
  named: boolean
}

/** A point well inside a polygon in (u, v), u weighted as along the seams. */
export function insidePoint(poly: Polygon): UV {
  const W = 0.35
  const scaled = poly.map((ring) => ring.map(([u, v]) => [u * W, v] as [number, number]))
  const p = polylabel(scaled, 0.002) as unknown as [number, number]
  const at: UV = [p[0] / W, p[1]]
  return pointInPoly(at[0], at[1], poly) ? at : [poly[0][0][0], poly[0][0][1]]
}

/**
 * The fur pieces, front to back, a left piece and its mirror image (the same panel, marking, fill and colour) as
 * one row, as the seam check pairs them.
 */
export function furPieceRows(fur: readonly Region[]): FurPieceRow[] {
  const rows: FurPieceRow[] = []
  for (const r of fur) {
    let pair = false
    if (r.side === 'R') {
      const twin = fur.find(
        (o) =>
          o.side === 'L' &&
          o.panelId === r.panelId &&
          (o.marking?.id ?? '') === (r.marking?.id ?? '') &&
          (o.fill?.id ?? '') === (r.fill?.id ?? '') &&
          o.color === r.color &&
          o.geom.length === r.geom.length,
      )
      if (twin) continue
    } else if (r.side === 'L') {
      pair = fur.some((o) => o.side === 'R' && o.panelId === r.panelId && (o.fill?.id ?? '') === (r.fill?.id ?? '') && o.color === r.color)
    }
    r.geom.forEach((poly, i) => {
      rows.push({
        key: `${r.id}#${i}`,
        name: r.name + (r.geom.length > 1 ? ` (${i + 1})` : ''),
        side: r.side,
        pair,
        color: r.color,
        at: insidePoint(poly),
        poly,
        named: !!r.fill?.name,
      })
    })
  }
  return rows.sort((a, b) => a.at[1] - b.at[1] || b.at[0] - a.at[0])
}

/** The fills on a piece: those whose point (or its mirror image, for a fill of both sides) lies in it. */
export function fillsOn(fills: readonly FurFill[], poly: Polygon): FurFill[] {
  return fills.filter((f) => pointInPoly(f.u, f.v, poly) || (f.mirror && pointInPoly(-f.u, f.v, poly)))
}

/**
 * The fills after naming the piece `poly` (`name` null: it goes back to the name it gets from the seams). The name
 * goes on the piece's own fill, the last one on it, as that is the one that decides the piece; a piece with no fill
 * gets one that only names it (`mirror`: both sides). A fill left with no colour, pile or name goes.
 */
export function withPieceName(fills: readonly FurFill[], poly: Polygon, at: UV, name: string | null, mirror: boolean, newId: () => string): FurFill[] {
  const on = fillsOn(fills, poly)
  const own = on[on.length - 1]
  const others = new Set(on.slice(0, -1).map((f) => f.id))
  const strip = (f: FurFill): FurFill | null => {
    const out = { ...f }
    delete out.name
    return out.color === null && out.pile === null ? null : out
  }
  if (!own) return name ? [...fills, { id: newId(), u: at[0], v: at[1], color: null, mirror, pile: null, name }] : [...fills]
  const out: FurFill[] = []
  for (const f of fills) {
    if (f.id === own.id) {
      const g = name ? { ...f, name } : strip(f)
      if (g) out.push(g)
    } else if (others.has(f.id) && f.name) {
      const g = strip(f)
      if (g) out.push(g)
    } else out.push(f)
  }
  return out
}

/** The name a piece painted afresh keeps: the name on the fills it replaces (the last one that has one). */
export function keptName(replaced: readonly FurFill[]): string | undefined {
  for (let i = replaced.length - 1; i >= 0; i--) if (replaced[i].name) return replaced[i].name
  return undefined
}
