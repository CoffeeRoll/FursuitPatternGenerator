import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping'
import { defaultFoamLayout, emptySeamEdit, foamLayoutEdited, type Design, type FoamLayout } from '../model/design'
import { designHead } from '../model/designHead'
import { buildRegions, foamRegionsFor, type FoamContext } from '../model/regions'
import type { UV } from '../model/furSeams'
import { FOAM_NARROW_PIECE, FOAM_STRETCH_SNUG, foamMidSurface, measurePiece } from './buildPattern'

/**
 * Arrange the foam seams for less curve: moves the foam seams so that no foam piece has to curve much to lie on the
 * head, the curve shared out evenly between the pieces.
 *
 * Each try moves one handle of one seam a step (a built-in seam's middle handles, a drawn seam's points) and
 * flattens the pieces it changes, as the seam check does; a try that leaves the worst piece flatter (or the others,
 * at the same worst) is kept. The pieces stay the same pieces: a try that adds or loses one, leaves a seam end
 * loose or a piece narrower than foam can be cut is never kept. The steps get smaller as the tries stop helping.
 * The moving jaw's cut and the mouth line stay where they are.
 */

export interface ArrangeProgress {
  /** Layouts tried so far. */
  tries: number
  /** The worst piece's stretch before (0.13 = 13%) and in the best layout so far. */
  startWorst: number
  worst: number
  /** The best layout so far (the starting one until a try helps). */
  layout: FoamLayout
  /** It got flatter than the layout it started from. */
  improved: boolean
  millis: number
}

export interface ArrangeOptions {
  /** Give up after this many tries (default 320) or this long (ms, default 75 s). */
  maxTries?: number
  maxMillis?: number
  /** Stop once the worst piece is this flat (default 4.5%). */
  target?: number
  onProgress?: (p: ArrangeProgress) => void
}

/** A handle the search moves: a built-in seam's middle handle or a drawn seam's point, across (u) or along (v). */
interface Handle {
  seam: string
  builtin: boolean
  index: number
  dim: 0 | 1
}

/** Built-in seams that stay where they are: the mouth line is where the mouth is. */
const KEEP = new Set(['mouth', 'lip'])
/** How far a built-in seam's handle may move from its place (u in radians, v along the head). */
const MAX_OFFSET: UV = [0.8, 0.3]
/** A step across the head (u) is this many times a step along it (v), as u is an angle. */
const U_STEP = 2.5
const W_U = 0.35

interface Measured {
  stretch: number
  width: number
}

interface Tried {
  layout: FoamLayout
  ok: boolean
  cost: number
  worst: number
  /** The pieces measured (a mirrored pair once), with their outlines. */
  pieces: { poly: Polygon; stretch: number }[]
  count: number
}

function polyKey(poly: Polygon): string {
  return poly.map((ring) => ring.map(([u, v]) => `${u.toFixed(6)},${v.toFixed(6)}`).join(';')).join('|')
}

/** Distance (u weighted as along the seams) from a point to a polygon's outline. */
function toOutline(poly: Polygon, p: UV): number {
  let best = Infinity
  for (const ring of poly)
    for (let i = 1; i < ring.length; i++) {
      const a = ring[i - 1]
      const b = ring[i]
      const dx = (b[0] - a[0]) * W_U
      const dy = b[1] - a[1]
      const l2 = dx * dx + dy * dy
      const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * W_U * dx + (p[1] - a[1]) * dy) / l2)) : 0
      const d = Math.hypot((a[0] + (b[0] - a[0]) * t - p[0]) * W_U, a[1] + (b[1] - a[1]) * t - p[1])
      if (d < best) best = d
    }
  return best
}

/**
 * What the search pays for bending the built-in seams out of their smooth line: a wiggle is harder to cut and glue
 * than the curve it saves is worth. Each middle handle's move against the mean of its neighbours' (the ends stay
 * put), so a seam moved as a whole costs little, an S-bend a lot.
 */
const BEND = 0.12
function bendOf(layout: FoamLayout): number {
  let bend = 0
  for (const e of Object.values(layout.edits)) {
    const o = [[0, 0], ...[0, 1, 2].map((k) => e.offsets[k] ?? [0, 0]), [0, 0]]
    for (let k = 1; k <= 3; k++) {
      const du = (o[k][0] - (o[k - 1][0] + o[k + 1][0]) / 2) * W_U
      const dv = o[k][1] - (o[k - 1][1] + o[k + 1][1]) / 2
      bend += du * du + dv * dv
    }
  }
  return BEND * bend
}

export function arrangeFoamSeams(design: Design, opts: ArrangeOptions = {}): ArrangeProgress {
  const t0 = performance.now()
  const maxTries = opts.maxTries ?? 320
  const maxMillis = opts.maxMillis ?? 75000
  const target = opts.target ?? 0.045
  const model = designHead(design)
  const base = buildRegions(model, design)
  const eyes: MultiPolygon = [[base.eyes.L], [base.eyes.R]]
  const ctx: FoamContext = {
    model,
    key: base.seamKey,
    panels: base.panels,
    holes: polygonClipping.union(eyes, ...(base.neck.length ? [base.neck] : [])),
    lip: design.features.movingJaw ? (base.lip as UV[]) : null,
  }
  const surface = foamMidSurface(model, design.params.foamThickness)
  const cache = new Map<string, Measured | null>()
  const measure = (poly: Polygon): Measured | null => {
    const k = polyKey(poly)
    if (cache.has(k)) return cache.get(k)!
    let m: Measured | null = null
    try {
      const r = measurePiece(surface, poly)
      m = { stretch: r.stretch, width: r.width }
    } catch {
      m = null
    }
    cache.set(k, m)
    return m
  }

  let tries = 0
  let startDangling = 0
  let startCount = 0
  const evaluate = (layout: FoamLayout, traced = true): Tried => {
    tries++
    const r = foamRegionsFor(ctx, layout, traced)
    const out: Tried = { layout, ok: !r.failed, cost: Infinity, worst: Infinity, pieces: [], count: 0 }
    if (r.failed) return out
    if (r.dangling.length > startDangling) out.ok = false
    let worst = 0
    let excess = 0
    let narrow = 0
    for (const reg of r.foam) {
      out.count += reg.geom.length
      // a right-hand piece with a left twin is its mirror image: measured once
      if (reg.side === 'R' && r.foam.some((o) => o.side === 'L' && o.panelId === reg.panelId && o.geom.length === reg.geom.length)) continue
      for (const poly of reg.geom) {
        const m = measure(poly)
        if (!m) {
          out.ok = false
          continue
        }
        out.pieces.push({ poly, stretch: m.stretch })
        worst = Math.max(worst, m.stretch)
        excess += Math.max(0, m.stretch - FOAM_STRETCH_SNUG) ** 2
        if (m.width < FOAM_NARROW_PIECE) narrow += (FOAM_NARROW_PIECE - m.width) / FOAM_NARROW_PIECE
      }
    }
    if (startCount && out.count !== startCount) out.ok = false
    out.worst = worst
    out.cost = worst + 2 * excess + 0.5 * narrow + bendOf(layout)
    return out
  }

  const start = structuredClone(design.foamLayout ?? defaultFoamLayout())
  const first = foamRegionsFor(ctx, start, true)
  startDangling = first.dangling.length
  let best = evaluate(start)
  startCount = best.count
  // As the seam check reads it: a layout never edited is the built-in panels, not the pieces traced from its seams
  const startWorst = foamLayoutEdited(start) ? best.worst : evaluate(start, false).worst
  const report = () =>
    opts.onProgress?.({ tries, startWorst, worst: best.worst, layout: best.layout, improved: best.layout !== start, millis: performance.now() - t0 })
  if (!best.ok || !Number.isFinite(best.worst) || !Number.isFinite(startWorst))
    return { tries, startWorst, worst: startWorst, layout: start, improved: false, millis: performance.now() - t0 }

  // the handles: every built-in seam in use (bar the mouth and the jaw cut), and each drawn seam's points that are
  // not on another seam
  const handles: Handle[] = []
  for (const s of first.seams.seams) {
    if (s.hidden) continue
    if (s.kind === 'builtin' && !KEEP.has(s.id)) {
      for (let k = 0; k < 3; k++) for (const dim of [0, 1] as const) handles.push({ seam: s.id, builtin: true, index: k, dim })
    } else if (s.kind === 'custom') {
      s.handles.forEach((h, i) => {
        if (h.attached) return
        for (const dim of [0, 1] as const) handles.push({ seam: s.id, builtin: false, index: i, dim })
      })
    }
  }
  const lines = new Map(first.seams.seams.map((s) => [s.id, s.mirror ? [...s.pts, ...s.pts.map(([u, v]) => [-u, v] as UV)] : s.pts]))

  /** The layout with one handle moved by `d`, or null when that takes it too far. */
  const moved = (layout: FoamLayout, h: Handle, d: number): FoamLayout | null => {
    const out = structuredClone(layout)
    if (h.builtin) {
      const e = out.edits[h.seam] ?? emptySeamEdit()
      const offsets = [0, 1, 2].map((k) => e.offsets[k] ?? [0, 0]) as [number, number][]
      const o = offsets[h.index].slice() as [number, number]
      o[h.dim] += d
      if (Math.abs(o[h.dim]) > MAX_OFFSET[h.dim]) return null
      offsets[h.index] = o
      out.edits[h.seam] = { ...e, offsets }
    } else {
      const s = out.seams.find((x) => x.id === h.seam)
      if (!s) return null
      const p = s.points[h.index].slice() as [number, number]
      p[h.dim] += d
      if (p[1] < 0 || p[1] > 1 || Math.abs(p[0]) > Math.PI) return null
      s.points[h.index] = p
    }
    return out
  }

  /** How curved the pieces next to a seam are: the handles of seams beside the worst pieces are tried first. */
  const order = (t: Tried): Handle[] => {
    const near = new Map<string, number>()
    for (const [id, pts] of lines) {
      let m = 0
      for (const pc of t.pieces) {
        if (pc.stretch <= m) continue
        for (let i = 0; i < pts.length; i += 4)
          if (toOutline(pc.poly, pts[i]) < 0.01) {
            m = pc.stretch
            break
          }
      }
      near.set(id, m)
    }
    return handles.slice().sort((a, b) => (near.get(b.seam) ?? 0) - (near.get(a.seam) ?? 0))
  }

  let step = 0.06
  const out = () => performance.now() - t0 > maxMillis || tries >= maxTries
  while (step >= 0.015 && !out() && best.worst > target) {
    let improved = false
    for (const h of order(best)) {
      for (const sign of [1, -1]) {
        const layout = moved(best.layout, h, sign * step * (h.dim === 0 ? U_STEP : 1))
        if (!layout) continue
        const t = evaluate(layout)
        if (tries % 8 === 0) report()
        if (t.ok && t.cost < best.cost - 1e-4) {
          best = t
          improved = true
          report()
          break
        }
        if (out()) break
      }
      if (improved || out()) break
    }
    if (!improved) step /= 2
    // the seams' lines move with them
    if (improved) {
      const now = foamRegionsFor(ctx, best.layout, true)
      for (const s of now.seams.seams) lines.set(s.id, s.mirror ? [...s.pts, ...s.pts.map(([u, v]) => [-u, v] as UV)] : s.pts)
    }
  }
  const result = { tries, startWorst, worst: best.worst, layout: best.layout, improved: best.layout !== start, millis: performance.now() - t0 }
  opts.onProgress?.(result)
  return result
}
