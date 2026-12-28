import polygonClipping, { type MultiPolygon, type Polygon } from 'polygon-clipping'
import {
  defaultFoamLayout,
  emptySeamEdit,
  foamLayoutEdited,
  newSeamId,
  type Design,
  type FoamDart,
  type FoamLayout,
  type SeamEnd,
} from '../model/design'
import { designHead } from '../model/designHead'
import { buildRegions, foamRegionsFor, type FoamContext } from '../model/regions'
import { seamEndAt, type SeamLayout, type UV } from '../model/furSeams'
import { cutDarts, dartSideAt, evaluateDarts, DART_EDGE_TOL, MIN_DART_LENGTH, type DartCut } from '../model/darts'
import type { HeadBase } from '../model/headBase'
import { dot, len, scale, sub, type Vec3 } from '../geometry/vec'
import { FOAM_NARROW_PIECE, FOAM_STRETCH_SNUG, foamMidSurface, measurePiece, stretchHotspot } from './buildPattern'

/**
 * Auto seams for the foam base (Seams › Foam seams): lays out the foam seams so that no foam piece has to curve
 * much to lie on the head, then adds darts to the pieces that are still more curved than foam takes easily.
 *
 * 1. Seams. From the built-in foam seams (or, keeping the design's own, from those), each try moves one handle of
 *    one seam a step (a built-in seam's middle handles, a drawn seam's points) and flattens the pieces it changes,
 *    as the seam check does; a try that leaves the worst piece flatter (or the others, at the same worst) is kept.
 *    The pieces stay the same pieces: a try that adds or loses one, leaves a seam end loose or a piece narrower
 *    than foam can be cut is never kept, and bending a seam into a wiggle costs more than the curve it saves. The
 *    steps get smaller as the tries stop helping. The moving jaw's cut and the mouth line stay where they are.
 * 2. Darts. The most curved piece over the snug limit gets a dart from its edge towards the spot where it is most
 *    strained (the seam check's red dot): a few starts on different sides of that spot and two lengths are tried,
 *    each flattened, and the one that leaves the piece flattest is kept, when it helps by a point or more. A pair
 *    of pieces gets a mirrored dart. Up to three darts a piece, until every piece is snug or no dart helps.
 */

export type AutoPhase = 'seams' | 'darts' | 'done'

export interface ArrangeProgress {
  phase: AutoPhase
  /** Layouts tried so far. */
  tries: number
  /** The worst piece's stretch before (0.13 = 13%, as the seam check reads the design) and in the best layout so far. */
  startWorst: number
  worst: number
  /** The best layout so far. */
  layout: FoamLayout
  /** The best layout so far is flatter than the design's (by a fifth of a point or more). */
  improved: boolean
  millis: number
  /** Foam pieces to cut (each piece of a pair counts) before and in the best layout so far. */
  startPieces: number
  pieces: number
  /** Darts cut before and in the best layout so far (each side of a mirrored dart counts). */
  startDarts: number
  darts: number
}

export interface AutoOptions {
  /**
   * 'standard' (default): lay the foam seams out afresh from the built-in ones (the design's foam seams and darts
   * are replaced). 'mine': move the design's own foam seams (its darts stay, and new ones are added to them).
   */
  from?: 'standard' | 'mine'
  /** Add darts where a piece is still more curved than snug (default true). */
  darts?: boolean
  /** Seam moves to try at most (default 260), and how long the whole run may take (ms, default 90 s). */
  maxTries?: number
  maxMillis?: number
  /** Stop moving seams once the worst piece is this flat (default 4.5%). */
  target?: number
  onProgress?: (p: ArrangeProgress) => void
}

/** The options of the seam step alone (Arrange seams for less curve: the design's own seams, no darts). */
export type ArrangeOptions = Omit<AutoOptions, 'from' | 'darts'>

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
/** Darts go into pieces more curved than this, and each must take a point or more off its piece. */
const DART_ABOVE = FOAM_STRETCH_SNUG
const DART_GAIN = 0.01
const MAX_DARTS_PER_PIECE = 3
/** Between darts that help a piece about as much, a fifth of a point of stretch for each 100 mm of dart. */
const DART_LENGTH_COST = 0.00002
/** A little for each dart cut, so that of two layouts about as flat the one with fewer darts wins. */
const DART_COST = 0.002

interface Measured {
  stretch: number
  width: number
  hotspot: UV
}

/** A foam piece as measured (one of a mirrored pair stands for both). */
interface PieceInfo {
  regionId: string
  side: 'L' | 'R' | 'C'
  /** A left piece whose mirror image is the right one. */
  pair: boolean
  poly: Polygon
  stretch: number
  width: number
  hotspot: UV
}

interface Tried {
  layout: FoamLayout
  ok: boolean
  cost: number
  worst: number
  pieces: PieceInfo[]
  /** Foam pieces to cut, darts cut and not cut, seams with a loose end. */
  count: number
  darts: number
  badDarts: number
  dangling: number
  seams: SeamLayout
  cuts: DartCut[]
}

/** What a kept try must not do: change the number of pieces, leave more seam ends loose or more darts uncut. */
interface Rules {
  count: number
  dangling: number
  badDarts: number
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

/** Builds and measures the foam pieces of a foam layout on the design's head, each piece flattened once. */
function foamEvaluator(design: Design) {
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
      m = { stretch: r.stretch, width: r.width, hotspot: stretchHotspot(r.pm, r.flat) }
    } catch {
      m = null
    }
    cache.set(k, m)
    return m
  }
  let tries = 0
  /** `traced` false: a layout never edited is the built-in panels, as the seam check reads it. */
  const evaluate = (layout: FoamLayout, traced = true, rules?: Rules): Tried => {
    tries++
    const r = foamRegionsFor(ctx, layout, traced)
    const out: Tried = {
      layout,
      ok: !r.failed,
      cost: Infinity,
      worst: Infinity,
      pieces: [],
      count: 0,
      darts: 0,
      badDarts: 0,
      dangling: r.dangling.length,
      seams: r.seams,
      cuts: [],
    }
    if (r.failed) return out
    if (layout.darts.length) {
      out.cuts = cutDarts(model, r.foam, evaluateDarts(r.seams, layout.darts))
      out.darts = out.cuts.filter((c) => c.regionId).length
      out.badDarts = out.cuts.length - out.darts
    }
    let worst = 0
    let excess = 0
    let narrow = 0
    const twin = (reg: (typeof r.foam)[number], side: 'L' | 'R') =>
      r.foam.some((o) => o.side === side && o.panelId === reg.panelId && o.geom.length === reg.geom.length)
    for (const reg of r.foam) {
      out.count += reg.geom.length
      // a right-hand piece with a left twin is its mirror image: measured once
      if (reg.side === 'R' && twin(reg, 'L')) continue
      const pair = reg.side === 'L' && twin(reg, 'R')
      for (const poly of reg.geom) {
        const m = measure(poly)
        if (!m) {
          out.ok = false
          continue
        }
        out.pieces.push({ regionId: reg.id, side: reg.side, pair, poly, ...m })
        worst = Math.max(worst, m.stretch)
        excess += Math.max(0, m.stretch - FOAM_STRETCH_SNUG) ** 2
        if (m.width < FOAM_NARROW_PIECE) narrow += (FOAM_NARROW_PIECE - m.width) / FOAM_NARROW_PIECE
      }
    }
    if (rules && (out.count !== rules.count || out.dangling > rules.dangling || out.badDarts > rules.badDarts)) out.ok = false
    out.worst = worst
    out.cost = worst + 2 * excess + 0.5 * narrow + bendOf(layout) + DART_COST * out.darts
    return out
  }
  return { model, ctx, evaluate, tries: () => tries }
}

type Evaluator = ReturnType<typeof foamEvaluator>

const mirrorLines = (pts: UV[], mirror: boolean): UV[] => (mirror ? [...pts, ...pts.map(([u, v]) => [-u, v] as UV)] : pts)

/** Step 1: moves the seams (see the top of the file) from `start`; returns the best layout found. */
function arrangeSeams(
  ev: Evaluator,
  start: Tried,
  rules: Rules,
  o: { maxTries: number; deadline: number; target: number },
  report: (t: Tried) => void,
): Tried {
  let best = start
  // the handles: every built-in seam in use (bar the mouth and the jaw cut), and each drawn seam's points that are
  // not on another seam
  const handles: Handle[] = []
  for (const s of start.seams.seams) {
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
  if (!handles.length) return best

  /** The layout with one handle moved by `d`, or null when that takes it too far. */
  const moved = (layout: FoamLayout, h: Handle, d: number): FoamLayout | null => {
    const out = structuredClone(layout)
    if (h.builtin) {
      const e = out.edits[h.seam] ?? emptySeamEdit()
      const offsets = [0, 1, 2].map((k) => e.offsets[k] ?? [0, 0]) as [number, number][]
      const p = offsets[h.index].slice() as [number, number]
      p[h.dim] += d
      if (Math.abs(p[h.dim]) > MAX_OFFSET[h.dim]) return null
      offsets[h.index] = p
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

  /** The handles of seams beside the most curved pieces are tried first. */
  const order = (t: Tried): Handle[] => {
    const near = new Map<string, number>()
    for (const s of t.seams.seams) {
      const pts = mirrorLines(s.pts, s.mirror)
      let m = 0
      for (const pc of t.pieces) {
        if (pc.stretch <= m) continue
        for (let i = 0; i < pts.length; i += 4)
          if (toOutline(pc.poly, pts[i]) < 0.01) {
            m = pc.stretch
            break
          }
      }
      near.set(s.id, m)
    }
    return handles.slice().sort((a, b) => (near.get(b.seam) ?? 0) - (near.get(a.seam) ?? 0))
  }

  const first = ev.tries()
  let step = 0.06
  const out = () => performance.now() > o.deadline || ev.tries() - first >= o.maxTries
  while (step >= 0.015 && !out() && best.worst > o.target) {
    let improved = false
    for (const h of order(best)) {
      for (const sign of [1, -1]) {
        const layout = moved(best.layout, h, sign * step * (h.dim === 0 ? U_STEP : 1))
        if (!layout) continue
        const t = ev.evaluate(layout, true, rules)
        if (ev.tries() % 8 === 0) report(best)
        if (t.ok && t.cost < best.cost - 1e-4) {
          best = t
          improved = true
          report(best)
          break
        }
        if (out()) break
      }
      if (improved || out()) break
    }
    if (!improved) step /= 2
  }
  return best
}

/**
 * Darts to try in a piece: from a few points of its edge on different sides of its most strained spot (the nearest
 * first; not on another dart's slit), to that spot and on past it, at least 12 mm long. A pair of pieces gets a
 * mirrored dart, stored on the character's left as the Add dart tool stores them; so does a centre piece strained
 * off the centre line (one strained on it gets a single dart).
 */
function dartCandidates(model: HeadBase, t: Tried, p: PieceInfo): FoamDart[] {
  const P = (q: UV): Vec3 => model.point(model.zOfV(q[1]), q[0])
  const hot = p.hotspot
  const H = P(hot)
  const samples: { uv: UV; d: number; dir: Vec3 }[] = []
  for (const ring of p.poly)
    for (let i = 0; i + 1 < ring.length; i++) {
      const a = ring[i] as UV
      const b = ring[i + 1] as UV
      if (t.cuts.length && dartSideAt(t.cuts, a[0], a[1], 1e-5) && dartSideAt(t.cuts, b[0], b[1], 1e-5)) continue
      for (let k = 0; k < 4; k++) {
        const uv: UV = [a[0] + ((b[0] - a[0]) * k) / 4, a[1] + ((b[1] - a[1]) * k) / 4]
        const d3 = sub(P(uv), H)
        const d = len(d3)
        if (d > 1e-6) samples.push({ uv, d, dir: scale(d3, 1 / d) })
      }
    }
  samples.sort((a, b) => a.d - b.d)
  const starts: typeof samples = []
  const apart = Math.cos((70 * Math.PI) / 180)
  for (const s of samples) {
    if (starts.every((o) => dot(o.dir, s.dir) < apart)) starts.push(s)
    if (starts.length === 3) break
  }
  const mirror = p.pair || (p.side === 'C' && Math.abs(hot[0]) > 0.12)
  const out: FoamDart[] = []
  for (const s of starts) {
    for (const reach of [1, 1.35]) {
      const k = Math.max(reach, 12 / s.d)
      const tip: UV = [s.uv[0] + (hot[0] - s.uv[0]) * k, s.uv[1] + (hot[1] - s.uv[1]) * k]
      if (tip[1] < 0 || tip[1] > 1) continue
      const snap = seamEndAt(model, t.seams, s.uv, DART_EDGE_TOL)
      let points: [number, number][] = [snap ? [snap.uv[0], snap.uv[1]] : [s.uv[0], s.uv[1]], [tip[0], tip[1]]]
      let start: SeamEnd | null = snap?.end ?? null
      if (mirror && points[0][0] < 0) {
        points = points.map(([u, v]) => [-u, v])
        start = start ? (start.flip ? { seam: start.seam, t: start.t } : { ...start, flip: true }) : null
      }
      if (s.d * k >= MIN_DART_LENGTH) out.push({ id: newSeamId('dart'), points, mirror, start })
    }
  }
  return out
}

/** Step 2: darts where pieces are still more curved than snug (see the top of the file). */
function placeDarts(ev: Evaluator, start: Tried, rules: Rules, deadline: number, report: (t: Tried) => void): Tried {
  let best = start
  const added = new Map<string, number>()
  while (performance.now() < deadline) {
    const todo = best.pieces
      .filter((p) => p.stretch > DART_ABOVE && (added.get(p.regionId) ?? 0) < MAX_DARTS_PER_PIECE)
      .sort((a, b) => b.stretch - a.stretch)
    let kept = false
    for (const p of todo) {
      let pick: { t: Tried; after: number; score: number } | null = null
      for (const dart of dartCandidates(ev.model, best, p)) {
        const t = ev.evaluate({ ...best.layout, darts: [...best.layout.darts, dart] }, true, rules)
        // both sides of a mirrored dart must be cut, and the layout's worst piece must not get worse
        if (!t.ok || t.darts !== best.darts + (dart.mirror ? 2 : 1) || t.worst > best.worst + 1e-4) continue
        const after = Math.max(0, ...t.pieces.filter((q) => q.regionId === p.regionId).map((q) => q.stretch))
        // of two darts about as good, the shorter: a long dart is nearly as much to glue as a seam
        const length = Math.max(0, ...t.cuts.filter((c) => c.id === dart.id).map((c) => c.length))
        const score = after + DART_LENGTH_COST * length
        if (after <= p.stretch - DART_GAIN && (!pick || score < pick.score)) pick = { t, after, score }
        if (performance.now() > deadline) break
      }
      if (pick) {
        best = pick.t
        added.set(p.regionId, (added.get(p.regionId) ?? 0) + 1)
        kept = true
        report(best)
        break
      }
      // no dart helps this piece: leave it be
      added.set(p.regionId, MAX_DARTS_PER_PIECE)
    }
    if (!kept) break
  }
  return best
}

/** Auto seams (see the top of the file). Runs for up to `maxMillis`; `onProgress` gets the best layout so far. */
export function autoFoamSeams(design: Design, opts: AutoOptions = {}): ArrangeProgress {
  const t0 = performance.now()
  const total = opts.maxMillis ?? 90000
  const darts = opts.darts ?? true
  const ev = foamEvaluator(design)
  const current = structuredClone(design.foamLayout ?? defaultFoamLayout())
  // before: the design as the seam check reads it now
  const before = ev.evaluate(current, foamLayoutEdited(current))
  const startWorst = before.worst
  let phase: AutoPhase = 'seams'
  const progress = (t: Tried): ArrangeProgress => ({
    phase,
    tries: ev.tries(),
    startWorst,
    worst: t.worst,
    layout: t.layout,
    improved: Number.isFinite(t.worst) && t.worst < startWorst - 0.002,
    millis: performance.now() - t0,
    startPieces: before.count,
    pieces: t.count,
    startDarts: before.darts,
    darts: t.darts,
  })
  const report = (t: Tried) => opts.onProgress?.(progress(t))
  const done = (t: Tried) => {
    phase = 'done'
    const p = progress(t)
    opts.onProgress?.(p)
    return p
  }
  if (!before.ok || !Number.isFinite(startWorst)) return done({ ...before, worst: startWorst, layout: current })

  const start = (opts.from ?? 'standard') === 'standard' ? defaultFoamLayout() : current
  let best = ev.evaluate(start)
  if (!best.ok || !Number.isFinite(best.worst)) return done(before)
  const rules: Rules = { count: best.count, dangling: best.dangling, badDarts: best.badDarts }
  report(best)
  best = arrangeSeams(
    ev,
    best,
    rules,
    { maxTries: opts.maxTries ?? 260, deadline: t0 + (darts ? 0.75 : 1) * total, target: opts.target ?? 0.045 },
    report,
  )
  if (darts) {
    phase = 'darts'
    report(best)
    best = placeDarts(ev, best, rules, t0 + total, report)
  }
  // nothing better than what the design has: it stays as it is
  if (!(best.worst < startWorst - 0.002)) return done({ ...before, worst: startWorst, layout: current })
  return done(best)
}

/** Arrange seams for less curve: the seam step alone, on the design's own foam seams, without new darts. */
export function arrangeFoamSeams(design: Design, opts: ArrangeOptions = {}): ArrangeProgress {
  return autoFoamSeams(design, { ...opts, from: 'mine', darts: false })
}
