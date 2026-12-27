import type { Polygon, Ring } from 'polygon-clipping'
import type { HeadBase } from './headBase'
import type { FurLayout, FurSeam, SeamEdit, SeamEnd } from './design'
import { PathBuilder, panelGeometry, pointInPoly, pointInRing, ringArea, type SeamKeyLike } from './paramPath'

/**
 * The fur seam layout: where the fur is divided into pieces.
 *
 * Seams are polylines in the head's parameter space (u = theta, v along the
 * head). The built-in seams follow the head shape (they are rebuilt from it on
 * every change) and the user's edits are stored as offsets on top of them, so a
 * moved seam stays moved when the head is reshaped. Seams drawn by the user are
 * control points with a smooth curve through them. An end of a seam can sit on
 * another seam (or an edge of the parameter map); it then follows that seam.
 *
 * The fur pieces are the areas the seams enclose: every seam is cut where it
 * crosses another, and the faces of the resulting planar graph are traced.
 */

export type UV = [number, number]

/** Edges of the parameter map that seam ends can sit on. */
export const BOUNDARY_SEAMS: Record<string, { name: string; pts: UV[] }> = {
  /** Top centre line (seams that meet their mirror image here). */
  '@centre': {
    name: 'Centre line',
    pts: [
      [0, 0],
      [0, 1],
    ],
  },
  /** Bottom centre line: under the chin and the back of the neck (the left side's edge). */
  '@bottom': {
    name: 'Bottom centre',
    pts: [
      [Math.PI, 0],
      [Math.PI, 1],
    ],
  },
  /** The front point (the nose tip) as a line in u. */
  '@front': {
    name: 'Nose tip',
    pts: [
      [-Math.PI, 0],
      [Math.PI, 0],
    ],
  },
  /** The back point of the head as a line in u. */
  '@back': {
    name: 'Back point',
    pts: [
      [-Math.PI, 1],
      [Math.PI, 1],
    ],
  },
}

/**
 * A seam end on the edge of a marking (a colour edge of the fur): `@mark:<marking id>`. Such an end keeps the
 * place stored with the seam (a drawn seam's end point, a built-in seam's end offset) and sits where that place
 * is nearest the marking's outline, so it stays on the edge as the marking or the head changes.
 */
export const MARK_PREFIX = '@mark:'

/** The marking id of a seam end on a colour edge, or null. */
export function markOf(seam: string): string | null {
  return seam.startsWith(MARK_PREFIX) ? seam.slice(MARK_PREFIX.length) : null
}

/** The outline of each marking on the head (as the fur regions cut it), by marking id: what colour-edge ends sit on. */
export type MarkOutlines = ReadonlyMap<string, Polygon[]>

/** Whether any seam end of a layout sits on a marking's edge (only then are the markings' outlines needed). */
export function usesMarks(layout: SeamLayoutInput): boolean {
  const on = (e: SeamEnd | null | undefined) => !!e && e.seam.startsWith(MARK_PREFIX)
  return layout.seams.some((s) => on(s.start) || on(s.end)) || Object.values(layout.edits).some((e) => on(e.start) || on(e.end))
}

export type BuiltinSeamId = 'stop' | 'muzzleBack' | 'topStrip' | 'side' | 'muzzleTop' | 'mouth' | 'jawBack' | 'eyeLine' | 'lip'

export const BUILTIN_SEAM_NAMES: Record<BuiltinSeamId, string> = {
  stop: 'Stop (muzzle to forehead)',
  muzzleBack: 'Behind the muzzle',
  topStrip: 'Head top strip',
  side: 'Side of the head',
  muzzleTop: 'Muzzle top',
  mouth: 'Mouth line',
  jawBack: 'Behind the jaw',
  eyeLine: 'Below the eye',
  lip: 'Lip line (moving jaw)',
}

/**
 * The built-in seam edits of a layout started from scratch: every built-in seam removed. The lip line of a moving
 * jaw (and, in the foam, the jaw cut) stays, as they cannot be removed.
 */
export function blankEdits(): Record<string, SeamEdit> {
  const out: Record<string, SeamEdit> = {}
  for (const id of Object.keys(BUILTIN_SEAM_NAMES) as BuiltinSeamId[])
    if (id !== 'lip') out[id] = { hidden: true, offsets: [], start: null, end: null, startOffset: null, endOffset: null }
  return out
}

/** Mid handles of a built-in seam, as fractions of its length. */
export const BUILTIN_HANDLES = [0.25, 0.5, 0.75]

/** Scale of u against v when measuring along a seam in parameter space. */
const W_U = 0.35

export type SeamKind = 'builtin' | 'custom' | 'fixed'

export interface SeamHandle {
  role: 'start' | 'mid' | 'end'
  /** Mid handle index (built-in) or control point index (custom). */
  index: number
  uv: UV
  /** Where the handle would be with no offset (built-in mid handles). */
  base?: UV
  /** The end sits on another seam: dragging slides it along that seam. */
  attached: boolean
}

export interface EvalSeam {
  id: string
  name: string
  kind: SeamKind
  /** Polyline for the character's left side (or the whole seam when not mirrored). */
  pts: UV[]
  mirror: boolean
  closed: boolean
  hidden: boolean
  edited: boolean
  start: SeamEnd | null
  end: SeamEnd | null
  handles: SeamHandle[]
}

export interface SeamLayout {
  seams: EvalSeam[]
  byId: Map<string, EvalSeam>
  /**
   * The markings that seams in use end on, with their outlines: their edges divide the pieces too (a seam
   * that ends on a colour edge splits the piece between that edge and another seam).
   */
  marks?: { id: string; geom: Polygon[] }[]
}

interface EndSpec {
  target: string
  t?: number
}

interface BuiltinDef {
  id: BuiltinSeamId
  pts: UV[]
  start: EndSpec | null
  end: EndSpec | null
  fixed?: boolean
}

// ------------------------------------------------------------------ polyline helpers

function segLen(a: UV, b: UV): number {
  return Math.hypot((b[0] - a[0]) * W_U, b[1] - a[1])
}

/** Cumulative length fractions of a polyline (0..1). */
export function fractions(pts: UV[]): number[] {
  const out = [0]
  let acc = 0
  for (let i = 1; i < pts.length; i++) {
    acc += segLen(pts[i - 1], pts[i])
    out.push(acc)
  }
  return acc > 0 ? out.map((x) => x / acc) : out.map((_, i) => i / Math.max(1, pts.length - 1))
}

/** Point a fraction t of the way along a polyline. */
export function polyAt(pts: UV[], t: number, fr = fractions(pts)): UV {
  if (pts.length === 1) return [pts[0][0], pts[0][1]]
  if (t <= 0) return [pts[0][0], pts[0][1]]
  if (t >= 1) return [pts[pts.length - 1][0], pts[pts.length - 1][1]]
  let lo = 0
  let hi = fr.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (fr[mid] <= t) lo = mid
    else hi = mid
  }
  const span = fr[hi] - fr[lo]
  const s = span > 0 ? (t - fr[lo]) / span : 0
  return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * s, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * s]
}

/** Nearest point on a polyline: its fraction along it and the distance (parameter metric). */
export function polyProject(pts: UV[], p: UV): { t: number; dist: number; uv: UV } {
  const fr = fractions(pts)
  let best = { t: 0, dist: Infinity, uv: pts[0] as UV }
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]
    const b = pts[i]
    const dx = (b[0] - a[0]) * W_U
    const dy = b[1] - a[1]
    const l2 = dx * dx + dy * dy
    const s = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * W_U * dx + (p[1] - a[1]) * dy) / l2)) : 0
    const q: UV = [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]
    const d = Math.hypot((p[0] - q[0]) * W_U, p[1] - q[1])
    if (d < best.dist) best = { t: fr[i - 1] + (fr[i] - fr[i - 1]) * s, dist: d, uv: q }
  }
  return best
}

const mirrorUV = (p: UV): UV => [-p[0], p[1]]

/** Uniform Catmull-Rom through values at evenly spaced knots, evaluated at s in 0..1. */
function crInterp(values: UV[], s: number): UV {
  const n = values.length - 1
  if (n <= 0) return values[0] ?? [0, 0]
  const f = Math.max(0, Math.min(n, s * n))
  const i = Math.min(n - 1, Math.floor(f))
  const t = f - i
  const p0 = values[Math.max(0, i - 1)]
  const p1 = values[i]
  const p2 = values[i + 1]
  const p3 = values[Math.min(n, i + 2)]
  const c = (a: number, b: number, cc: number, d: number) =>
    0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t * t + (-a + 3 * b - 3 * cc + d) * t * t * t)
  return [c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])]
}

/** Smooth curve through control points (centripetal-ish, sampled densely). */
export function splineThrough(ctrl: UV[], closed: boolean): UV[] {
  const n = ctrl.length
  if (n < 2) return ctrl.slice()
  const out: UV[] = []
  const get = (i: number): UV => (closed ? ctrl[((i % n) + n) % n] : ctrl[Math.max(0, Math.min(n - 1, i))])
  const spans = closed ? n : n - 1
  for (let i = 0; i < spans; i++) {
    const p0 = get(i - 1)
    const p1 = get(i)
    const p2 = get(i + 1)
    const p3 = get(i + 2)
    const steps = Math.max(4, Math.min(40, Math.ceil(segLen(p1, p2) / 0.006)))
    for (let k = 0; k < steps; k++) {
      const t = k / steps
      const c = (a: number, b: number, cc: number, d: number) =>
        0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t * t + (-a + 3 * b - 3 * cc + d) * t * t * t)
      out.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])])
    }
  }
  out.push(closed ? [ctrl[0][0], ctrl[0][1]] : [ctrl[n - 1][0], ctrl[n - 1][1]])
  return out
}

export function clampUV(p: UV): UV {
  return [Math.max(-Math.PI, Math.min(Math.PI, p[0])), Math.max(0, Math.min(1, p[1]))]
}

// ------------------------------------------------------------------ built-in seams

function builtinDefs(model: HeadBase, key: SeamKeyLike, lip: UV[] | null): BuiltinDef[] {
  const zT = model.zFront
  const zB = model.zBack
  const zS = key.zStopSeam
  const zMC = model.zMouthCorner
  const zSC = model.zSeamCorner
  const { thetaMuzzleTop: tMT, thetaMouth: tMo, thetaEyeLine: tEL, zSide } = key
  const { tts, seam, zSeamEL } = panelGeometry(model, key)
  const P = () => new PathBuilder(model)
  const defs: BuiltinDef[] = []
  // The mouth seam starts where the seam behind the muzzle comes down and follows the upper lip
  // to where it splits under the nose. With a moving jaw it is the lip line, cut open from the
  // mouth corner on.
  const lead = zSC < zMC - 0.5 ? P().alongZ(() => tMo, zSC, zMC).pts.slice(0, -1) : []
  if (lip) defs.push({ id: 'lip', pts: [...lead, ...lip], start: null, end: { target: '@bottom' }, fixed: true })
  else {
    const line = model.lip.params.map((q) => [q.theta, model.vOfZ(q.z)] as UV)
    defs.push({ id: 'mouth', pts: [...lead, ...line], start: null, end: { target: '@bottom' } })
  }
  defs.push(
    { id: 'stop', pts: P().alongTheta(zS, 0, tMT).pts, start: { target: '@centre' }, end: null },
    {
      id: 'muzzleBack',
      pts: P().curve(seam, 40).pts,
      start: { target: 'stop', t: 1 },
      end: { target: lip ? 'lip' : 'mouth', t: 0 },
    },
    { id: 'topStrip', pts: P().alongZ(tts, zS, zB).pts, start: { target: 'stop' }, end: { target: '@back' } },
    { id: 'side', pts: P().alongTheta(zSide, tts(zSide), Math.PI).pts, start: { target: 'topStrip' }, end: { target: '@bottom' } },
    { id: 'muzzleTop', pts: P().alongZ(() => tMT, zT, zS).pts, start: { target: '@front' }, end: { target: 'stop', t: 1 } },
  )
  defs.push(
    { id: 'jawBack', pts: P().alongTheta(zMC, tMo, Math.PI).pts, start: { target: lip ? 'lip' : 'mouth' }, end: { target: '@bottom' } },
    { id: 'eyeLine', pts: P().alongZ(() => tEL, zSide, zSeamEL).pts, start: { target: 'side' }, end: { target: 'muzzleBack' } },
  )
  return defs
}

// ------------------------------------------------------------------ evaluation

/** What the seam engine reads from a fur or foam layout: the edits to the built-in seams and the drawn seams. */
export type SeamLayoutInput = Pick<FurLayout, 'edits' | 'seams'>

/**
 * Evaluates every seam (built-in plus the user's) of a layout (the fur's or the foam's) for a head. `lip` is
 * the moving jaw's lip line (left side), which then replaces the mouth seam: a fixed seam, the lip line in the
 * fur and the top of the jaw cut in the foam. `fixed` names more built-in seams that the layout cannot move or
 * hide (the foam's jaw back, the hinge side of the jaw cut, with a moving jaw).
 */
export function evaluateSeams(
  model: HeadBase,
  key: SeamKeyLike,
  layout: SeamLayoutInput,
  lip: UV[] | null,
  fixed: readonly BuiltinSeamId[] = [],
  marks?: MarkOutlines,
): SeamLayout {
  const defs = builtinDefs(model, key, lip).map((d) => (fixed.includes(d.id) ? { ...d, fixed: true } : d))
  const defMap = new Map(defs.map((d) => [d.id as string, d]))
  const customMap = new Map(layout.seams.map((s) => [s.id, s]))
  const done = new Map<string, EvalSeam>()
  const busy = new Set<string>()
  const boundary = (id: string): EvalSeam | null => {
    const b = BOUNDARY_SEAMS[id]
    if (!b) return null
    return {
      id,
      name: b.name,
      kind: 'fixed',
      pts: b.pts,
      mirror: false,
      closed: false,
      hidden: true,
      edited: false,
      start: null,
      end: null,
      handles: [],
    }
  }

  const resolve = (id: string): EvalSeam | null => {
    const b = boundary(id)
    if (b) return b
    const got = done.get(id)
    if (got) return got
    if (busy.has(id)) return null // a loop of attachments: treat the end as free
    busy.add(id)
    const def = defMap.get(id)
    const custom = customMap.get(id)
    const out = def ? evalBuiltin(def, layout.edits[id]) : custom ? evalCustom(custom) : null
    busy.delete(id)
    if (out) done.set(id, out)
    return out
  }

  /**
   * Position of an end that sits on another seam, or null when that seam is gone. An end on a marking's edge
   * sits where `hint` (the end's own stored place) is nearest that edge.
   */
  const endPos = (end: SeamEnd, hint: UV): UV | null => {
    const mark = markOf(end.seam)
    if (mark !== null) {
      const geom = marks?.get(mark)
      if (!geom?.length) return null
      const q = end.flip ? mirrorUV(hint) : hint
      let best: { dist: number; uv: UV } | null = null
      for (const poly of geom)
        for (const ring of poly) {
          const pr = polyProject(ring as UV[], q)
          if (!best || pr.dist < best.dist) best = pr
        }
      if (!best) return null
      return end.flip ? mirrorUV(best.uv) : best.uv
    }
    const target = resolve(end.seam)
    if (!target) return null
    let pts = target.pts
    if (target.closed) pts = [...pts, pts[0]]
    const p = polyAt(pts, end.t)
    return end.flip ? mirrorUV(p) : p
  }

  function evalBuiltin(def: BuiltinDef, edit: SeamEdit | undefined): EvalSeam {
    const base = def.pts
    const fr = fractions(base)
    const specEnd = (spec: EndSpec | null, at: UV): SeamEnd | null => {
      if (!spec) return null
      if (spec.t !== undefined) return { seam: spec.target, t: spec.t }
      const target = resolve(spec.target)
      if (!target) return null
      return { seam: spec.target, t: polyProject(target.pts, at).t }
    }
    const fixed = !!def.fixed
    const start = (!fixed && edit?.start) || specEnd(def.start, base[0])
    const end = (!fixed && edit?.end) || specEnd(def.end, base[base.length - 1])
    const last0 = base[base.length - 1]
    // (an end on a colour edge keeps its own place in the free end's offset)
    const hint = (p: UV, off: UV | null | undefined): UV => (off ? [p[0] + off[0], p[1] + off[1]] : p)
    const s0 = start ? endPos(start, hint(base[0], edit?.startOffset)) : null
    const s1 = end ? endPos(end, hint(last0, edit?.endOffset)) : null
    const so = !fixed && !start && edit?.startOffset ? edit.startOffset : ([0, 0] as UV)
    const eo = !fixed && !end && edit?.endOffset ? edit.endOffset : ([0, 0] as UV)
    const dStart: UV = s0 ? [s0[0] - base[0][0], s0[1] - base[0][1]] : so
    const last = base[base.length - 1]
    const dEnd: UV = s1 ? [s1[0] - last[0], s1[1] - last[1]] : eo
    const mids = BUILTIN_HANDLES.map((_, k) => (!fixed && edit?.offsets[k]) || ([0, 0] as UV))
    const knots: UV[] = [dStart, ...mids, dEnd]
    const pts: UV[] = base.map((p, i) => {
      const d = crInterp(knots, fr[i])
      return clampUV([p[0] + d[0], p[1] + d[1]])
    })
    if (s0) pts[0] = s0
    if (s1) pts[pts.length - 1] = s1
    const handles: SeamHandle[] = []
    if (!fixed) {
      handles.push({ role: 'start', index: 0, uv: pts[0], base: base[0], attached: !!start })
      BUILTIN_HANDLES.forEach((f, k) => {
        const b = polyAt(base, f, fr)
        handles.push({ role: 'mid', index: k, uv: [b[0] + mids[k][0], b[1] + mids[k][1]], base: b, attached: false })
      })
      handles.push({ role: 'end', index: 0, uv: pts[pts.length - 1], base: last, attached: !!end })
    }
    const edited =
      !!edit &&
      (edit.hidden ||
        !!edit.start ||
        !!edit.end ||
        !!edit.startOffset ||
        !!edit.endOffset ||
        edit.offsets.some((o) => o && (o[0] !== 0 || o[1] !== 0)))
    return {
      id: def.id,
      name: BUILTIN_SEAM_NAMES[def.id],
      kind: fixed ? 'fixed' : 'builtin',
      pts,
      mirror: true,
      closed: false,
      hidden: !fixed && !!edit?.hidden,
      edited,
      start,
      end,
      handles,
    }
  }

  function evalCustom(s: FurSeam): EvalSeam {
    const ctrl = s.points.map((p) => [p[0], p[1]] as UV)
    const start = !s.closed && s.start ? s.start : null
    const end = !s.closed && s.end ? s.end : null
    const p0 = start ? endPos(start, ctrl[0]) : null
    const p1 = end ? endPos(end, ctrl[ctrl.length - 1]) : null
    if (p0) ctrl[0] = p0
    if (p1) ctrl[ctrl.length - 1] = p1
    const pts = splineThrough(ctrl, s.closed).map(clampUV)
    if (!s.closed) {
      if (p0) pts[0] = p0
      if (p1) pts[pts.length - 1] = p1
    } else pts.pop()
    const handles: SeamHandle[] = ctrl.map((p, i) => ({
      role: s.closed ? 'mid' : i === 0 ? 'start' : i === ctrl.length - 1 ? 'end' : 'mid',
      index: i,
      uv: p,
      attached: (i === 0 && !!p0) || (i === ctrl.length - 1 && !!p1),
    }))
    return {
      id: s.id,
      name: 'Seam',
      kind: 'custom',
      pts,
      mirror: s.mirror,
      closed: s.closed,
      hidden: false,
      edited: true,
      start: p0 ? start : null,
      end: p1 ? end : null,
      handles,
    }
  }

  const seams: EvalSeam[] = []
  for (const d of defs) {
    const e = resolve(d.id)
    if (e) seams.push(e)
  }
  layout.seams.forEach((s, i) => {
    const e = resolve(s.id)
    if (e) seams.push({ ...e, name: s.name?.trim() || `Seam ${i + 1}` })
  })
  // the markings whose edges seams in use end on
  const used = new Set<string>()
  for (const s of seams) {
    if (s.hidden) continue
    for (const e of [s.start, s.end]) {
      const m = e ? markOf(e.seam) : null
      if (m !== null) used.add(m)
    }
  }
  const out: SeamLayout = { seams, byId: new Map(seams.map((s) => [s.id, s])) }
  if (used.size) out.marks = [...used].map((id) => ({ id, geom: marks!.get(id)! }))
  return out
}

/** The seam's polylines as they lie on the head: the left one and, when mirrored, its mirror image. */
export function seamLines(s: EvalSeam): UV[][] {
  const pts = s.closed ? [...s.pts, s.pts[0]] : s.pts
  return s.mirror ? [pts, pts.map(mirrorUV)] : [pts]
}

// ------------------------------------------------------------------ planar faces

const EPS = 1e-7

interface Seg {
  ax: number
  ay: number
  bx: number
  by: number
  line: number
  splits: number[]
}

export interface FaceResult {
  faces: Polygon[]
  /** Seams with a part that does not separate any pieces (an end that meets nothing). */
  dangling: Set<string>
}

/**
 * Splits the parameter map [-pi, pi] x [0, 1] along every visible seam and
 * returns the pieces (as polygons with holes for closed loops inside them).
 */
export function seamFaces(layout: SeamLayout): FaceResult {
  const lines: { pts: UV[]; owner: string }[] = [
    {
      owner: '@edge',
      pts: [
        [-Math.PI, 0],
        [Math.PI, 0],
        [Math.PI, 1],
        [-Math.PI, 1],
        [-Math.PI, 0],
      ],
    },
  ]
  for (const s of layout.seams) {
    if (s.hidden || s.pts.length < 2) continue
    for (const l of seamLines(s)) lines.push({ pts: l.map(clampUV), owner: s.id })
  }
  // the edges of the markings that seams end on
  for (const m of layout.marks ?? [])
    for (const poly of m.geom) for (const ring of poly) if (ring.length > 2) lines.push({ pts: (ring as UV[]).map(clampUV), owner: `${MARK_PREFIX}${m.id}` })
  const segs: Seg[] = []
  lines.forEach((l, li) => {
    for (let i = 1; i < l.pts.length; i++) {
      const [ax, ay] = l.pts[i - 1]
      const [bx, by] = l.pts[i]
      if (Math.abs(ax - bx) < 1e-12 && Math.abs(ay - by) < 1e-12) continue
      segs.push({ ax, ay, bx, by, line: li, splits: [0, 1] })
    }
  })
  intersectAll(segs)

  // nodes, merged within EPS
  const nodeX: number[] = []
  const nodeY: number[] = []
  const grid = new Map<string, number[]>()
  const cell = 1e-5
  const nodeOf = (x: number, y: number): number => {
    const cx = Math.floor(x / cell)
    const cy = Math.floor(y / cell)
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const list = grid.get(`${cx + dx},${cy + dy}`)
        if (!list) continue
        for (const n of list) if (Math.abs(nodeX[n] - x) < 2 * EPS && Math.abs(nodeY[n] - y) < 2 * EPS) return n
      }
    const id = nodeX.length
    nodeX.push(x)
    nodeY.push(y)
    const k = `${cx},${cy}`
    const list = grid.get(k)
    if (list) list.push(id)
    else grid.set(k, [id])
    return id
  }
  const edgeOwner = new Map<string, Set<number>>()
  const adj = new Map<number, Set<number>>()
  const addEdge = (a: number, b: number, line: number) => {
    if (a === b) return
    const k = a < b ? `${a}|${b}` : `${b}|${a}`
    let o = edgeOwner.get(k)
    if (!o) {
      edgeOwner.set(k, (o = new Set()))
      if (!adj.has(a)) adj.set(a, new Set())
      if (!adj.has(b)) adj.set(b, new Set())
      adj.get(a)!.add(b)
      adj.get(b)!.add(a)
    }
    o.add(line)
  }
  for (const s of segs) {
    const ts = Array.from(new Set(s.splits.map((t) => Math.max(0, Math.min(1, t))))).sort((a, b) => a - b)
    let prev = -1
    for (const t of ts) {
      const n = nodeOf(s.ax + (s.bx - s.ax) * t, s.ay + (s.by - s.ay) * t)
      if (prev >= 0) addEdge(prev, n, s.line)
      prev = n
    }
  }

  // prune dangling ends
  const dangling = new Set<string>()
  const stack = [...adj.keys()].filter((n) => adj.get(n)!.size <= 1)
  while (stack.length) {
    const n = stack.pop()!
    const nb = adj.get(n)
    if (!nb) continue
    for (const m of nb) {
      const k = n < m ? `${n}|${m}` : `${m}|${n}`
      const owners = edgeOwner.get(k)
      if (owners) {
        const len = Math.hypot((nodeX[n] - nodeX[m]) * W_U, nodeY[n] - nodeY[m])
        if (len > 1e-4) for (const li of owners) dangling.add(lines[li].owner)
      }
      const set = adj.get(m)
      if (set) {
        set.delete(n)
        if (set.size <= 1) stack.push(m)
      }
    }
    adj.delete(n)
  }
  for (const o of [...dangling]) if (o.startsWith('@')) dangling.delete(o)

  // trace faces (interior on the left)
  const order = new Map<number, number[]>()
  for (const [n, nb] of adj) {
    const list = [...nb].sort(
      (a, b) => Math.atan2(nodeY[a] - nodeY[n], nodeX[a] - nodeX[n]) - Math.atan2(nodeY[b] - nodeY[n], nodeX[b] - nodeX[n]),
    )
    order.set(n, list)
  }
  const used = new Set<string>()
  const rings: { ring: Ring; area: number }[] = []
  for (const [a, list] of order) {
    for (const b of list) {
      if (used.has(`${a}>${b}`)) continue
      const ring: Ring = []
      let u = a
      let v = b
      let guard = 0
      while (!used.has(`${u}>${v}`) && guard++ < 200000) {
        used.add(`${u}>${v}`)
        ring.push([nodeX[u], nodeY[u]])
        const around = order.get(v)!
        const i = around.indexOf(u)
        const w = around[(i - 1 + around.length) % around.length]
        u = v
        v = w
      }
      ring.push([ring[0][0], ring[0][1]])
      rings.push({ ring, area: ringArea(ring) })
    }
  }
  const outer = rings.filter((r) => r.area > 1e-10).map((r) => ({ ...r, holes: [] as Ring[] }))
  const inner = rings.filter((r) => r.area < -1e-10)
  // the most negative ring is the outside of the whole map; others are holes
  inner.sort((a, b) => a.area - b.area)
  for (const h of inner.slice(1)) {
    const p = h.ring[0]
    let best: (typeof outer)[number] | null = null
    for (const o of outer) {
      if (o.ring === h.ring) continue
      if (!pointInRingStrict(p[0], p[1], o.ring)) continue
      if (!best || o.area < best.area) best = o
    }
    if (best) best.holes.push(h.ring)
  }
  return { faces: outer.map((o) => [o.ring, ...o.holes]), dangling }
}

function pointInRingStrict(x: number, y: number, r: Ring): boolean {
  // nudge off the vertex so the test is not on the boundary
  return pointInRing(x + 3e-7, y + 2e-7, r) && pointInRing(x - 2e-7, y - 3e-7, r)
}

function intersectAll(segs: Seg[]) {
  const idx = segs.map((_, i) => i).sort((a, b) => Math.min(segs[a].ax, segs[a].bx) - Math.min(segs[b].ax, segs[b].bx))
  for (let ii = 0; ii < idx.length; ii++) {
    const s = segs[idx[ii]]
    const sMaxX = Math.max(s.ax, s.bx) + EPS
    const sMinY = Math.min(s.ay, s.by) - EPS
    const sMaxY = Math.max(s.ay, s.by) + EPS
    for (let jj = ii + 1; jj < idx.length; jj++) {
      const r = segs[idx[jj]]
      if (Math.min(r.ax, r.bx) > sMaxX) break
      if (Math.max(r.ay, r.by) < sMinY || Math.min(r.ay, r.by) > sMaxY) continue
      intersectPair(s, r)
    }
  }
}

function projectParam(px: number, py: number, s: Seg): { t: number; d: number } {
  const dx = s.bx - s.ax
  const dy = s.by - s.ay
  const l2 = dx * dx + dy * dy
  const t = l2 > 0 ? ((px - s.ax) * dx + (py - s.ay) * dy) / l2 : 0
  const tc = Math.max(0, Math.min(1, t))
  return { t: tc, d: Math.hypot(s.ax + dx * tc - px, s.ay + dy * tc - py) }
}

function intersectPair(s: Seg, r: Seg) {
  // ends lying on the other segment (T-junctions, touching seams, overlaps)
  for (const [px, py] of [
    [s.ax, s.ay],
    [s.bx, s.by],
  ]) {
    const q = projectParam(px, py, r)
    if (q.d < EPS) r.splits.push(q.t)
  }
  for (const [px, py] of [
    [r.ax, r.ay],
    [r.bx, r.by],
  ]) {
    const q = projectParam(px, py, s)
    if (q.d < EPS) s.splits.push(q.t)
  }
  const ex = s.bx - s.ax
  const ey = s.by - s.ay
  const fx = r.bx - r.ax
  const fy = r.by - r.ay
  const den = ex * fy - ey * fx
  if (Math.abs(den) < 1e-18) return
  const gx = r.ax - s.ax
  const gy = r.ay - s.ay
  const t = (gx * fy - gy * fx) / den
  const u = (gx * ey - gy * ex) / den
  if (t > 0 && t < 1 && u > 0 && u < 1) {
    s.splits.push(t)
    r.splits.push(u)
  }
}

// ------------------------------------------------------------------ naming

export interface FurFace {
  /** Stable id from the panel it mostly covers, e.g. 'brow' or 'cheek.front'. */
  id: string
  name: string
  side: 'L' | 'R' | 'C'
  poly: Polygon
}

/** Points spread over a polygon (for naming and side tests). */
export function samplePoly(poly: Polygon, n = 14): UV[] {
  let minU = Infinity
  let maxU = -Infinity
  let minV = Infinity
  let maxV = -Infinity
  for (const [u, v] of poly[0]) {
    minU = Math.min(minU, u)
    maxU = Math.max(maxU, u)
    minV = Math.min(minV, v)
    maxV = Math.max(maxV, v)
  }
  const out: UV[] = []
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const u = minU + ((i + 0.5) / n) * (maxU - minU)
      const v = minV + ((j + 0.5) / n) * (maxV - minV)
      if (pointInPoly(u, v, poly)) out.push([u, v])
    }
  if (!out.length) {
    // thin piece: fall back to points along the outline's middle
    for (const p of poly[0]) out.push([p[0], p[1]])
  }
  return out
}

/**
 * Names the faces after the built-in panels they cover most, with a position
 * word when a panel is divided ("Cheek · front").
 */
export function nameFaces(
  faces: Polygon[],
  panels: { id: string; name: string; side: 'L' | 'R' | 'C'; poly: Polygon }[],
  areas: readonly { id: string; geom: Polygon[] }[] = [],
): FurFace[] {
  const named = faces.map((poly) => {
    const pts = samplePoly(poly)
    // The marking a face lies in, when seams end on that marking's edge (the face is then a piece of the marking,
    // told apart from the plain pieces of its panel by the marking's name, not by a position word).
    let area = ''
    for (const a of areas) {
      const inside = pts.filter(([u, v]) => a.geom.some((g) => pointInPoly(u, v, g))).length
      if (inside > pts.length / 2) area = a.id
    }
    const counts = new Map<string, number>()
    let left = 0
    let right = 0
    let cu = 0
    let cv = 0
    for (const [u, v] of pts) {
      if (u > 1e-6) left++
      else if (u < -1e-6) right++
      cu += Math.abs(u)
      cv += v
      const p = panels.find((q) => pointInPoly(u, v, q.poly))
      if (p) counts.set(p.id, (counts.get(p.id) ?? 0) + 1)
    }
    const total = Math.max(1, pts.length)
    const ranked = [...counts.entries()].sort((a, b) => b[1] - a[1])
    const nameOf = (id: string) => panels.find((p) => p.id === id)?.name ?? id
    let id = ranked[0]?.[0] ?? 'piece'
    let name = ranked[0] ? nameOf(id) : 'Fur piece'
    if (ranked.length >= 4 && ranked[0][1] + ranked[1][1] < 0.6 * total) {
      // most of the head (with few seams, or none): no two panels tell it
      id = 'head'
      name = 'Head'
    } else if (ranked[1] && ranked[1][1] > 0.2 * total) {
      id = `${ranked[0][0]}+${ranked[1][0]}`
      name = `${nameOf(ranked[0][0])} + ${nameOf(ranked[1][0])}`
    }
    const side: 'L' | 'R' | 'C' = left > 0.12 * total && right > 0.12 * total ? 'C' : left >= right ? 'L' : 'R'
    return { poly, id, name, side, cu: cu / total, cv: cv / total, area }
  })
  // A face inside another face's hole is a patch (a closed seam drawn on it).
  const tags = new Map<(typeof named)[number], string>()
  for (const f of named) {
    if (f.area) continue
    const [x, y] = f.poly[0][0]
    const host = named.find(
      (g) => g !== f && g.poly.slice(1).some((h) => pointInRingStrict(x, y, h) || h.some((q) => q[0] === x && q[1] === y)),
    )
    if (host) tags.set(f, 'patch')
  }
  // divided panels: tell the pieces apart by where they are
  const groups = new Map<string, typeof named>()
  for (const f of named) {
    if (tags.has(f)) continue
    const k = `${f.id}|${f.side}|${f.area}`
    const g = groups.get(k)
    if (g) g.push(f)
    else groups.set(k, [f])
  }
  for (const g of groups.values()) {
    if (g.length < 2) continue
    const du = Math.max(...g.map((f) => f.cu)) - Math.min(...g.map((f) => f.cu))
    const dv = Math.max(...g.map((f) => f.cv)) - Math.min(...g.map((f) => f.cv))
    const byV = dv >= du * W_U
    const sorted = g.slice().sort((a, b) => (byV ? a.cv - b.cv : a.cu - b.cu))
    const words =
      g.length === 2
        ? byV
          ? ['front', 'back']
          : ['upper', 'lower']
        : g.length === 3
          ? byV
            ? ['front', 'middle', 'back']
            : ['upper', 'middle', 'lower']
          : null
    sorted.forEach((f, i) => tags.set(f, words ? words[i] : `${i + 1}`))
  }
  return named.map((f) => {
    const tag = tags.get(f)
    return { id: tag ? `${f.id}.${tag}` : f.id, name: tag ? `${f.name} · ${tag}` : f.name, side: f.side, poly: f.poly }
  })
}

/** Area of a polygon in parameter space (outer ring minus holes). */
export function paramArea(poly: Polygon): number {
  let a = Math.abs(ringArea(poly[0]))
  for (let i = 1; i < poly.length; i++) a -= Math.abs(ringArea(poly[i]))
  return a
}

/**
 * Where a point that lies on a seam attaches to it: the nearest seam line (a mirrored seam's copy on
 * the other side included, as `flip`), or the head's bottom or centre line, within `tol` mm on the
 * head and `maxParam` in the parameter metric (near the nose tip and the back point, where every u
 * is one place on the head, the second keeps the end where it is on the map). Null when no seam is
 * that near (the point is on an opening, say).
 */
export function seamEndAt(model: HeadBase, layout: SeamLayout, uv: UV, tol: number, maxParam = Infinity): { end: SeamEnd; uv: UV } | null {
  const at = (p: UV) => model.point(model.zOfV(p[1]), p[0])
  const P = at(uv)
  const dist = (q: UV) => {
    const Q = at(q)
    return Math.hypot(Q[0] - P[0], Q[1] - P[1], Q[2] - P[2])
  }
  let best: { end: SeamEnd; uv: UV; d: number } | null = null
  const consider = (seam: string, pts: UV[], flip: boolean) => {
    const pr = polyProject(pts, flip ? mirrorUV(uv) : uv)
    const q = flip ? mirrorUV(pr.uv) : pr.uv
    const d = dist(q)
    if (d <= tol && pr.dist <= maxParam && (!best || d < best.d)) best = { end: flip ? { seam, t: pr.t, flip: true } : { seam, t: pr.t }, uv: q, d }
  }
  for (const s of layout.seams) {
    if (s.hidden || s.pts.length < 2) continue
    const pts = s.closed ? [...s.pts, s.pts[0]] : s.pts
    consider(s.id, pts, false)
    if (s.mirror) consider(s.id, pts, true)
  }
  consider('@bottom', BOUNDARY_SEAMS['@bottom'].pts, uv[0] < 0)
  consider('@centre', BOUNDARY_SEAMS['@centre'].pts, false)
  if (!best) return null
  const { end, uv: q } = best
  return { end, uv: q }
}

/** How far (parameter metric) a kept cut's end may move to attach to the seam it lies on. */
const CUT_END_PARAM = 0.02

/**
 * The pattern's own cut across a piece (Check: the dashed lines) as drawn seams, so you keep it.
 * `lines` holds the straight stretches (u or v constant) of the cut lines inside the piece; for a
 * mirrored pair the second half mirrors the first, and such a pair becomes mirrored seams stored for
 * the character's left. Stretches of one straight cut on either side of an eye or neck opening
 * (`openings`) become one seam through the opening: the part in the opening is cut away with it.
 * Each end attaches to what it lies on: a seam, the head's edge (the nose tip, the back point, the
 * bottom centre) or another line of the same cut; an end on an opening goes on across the opening,
 * inside it, to the seam it meets there. Empty when an end meets nothing: a loose end would not
 * divide the piece as the cut does.
 */
export function seamsFromCut(model: HeadBase, layout: SeamLayout, lines: UV[][], newId: () => string, openings: Polygon[] = [], tol = 3): FurSeam[] {
  const n = lines.length
  const mirrors = (a: UV[], b: UV[]) => a.length === b.length && a.every((p, i) => Math.abs(p[0] + b[i][0]) < 1e-9 && Math.abs(p[1] - b[i][1]) < 1e-9)
  const paired = n % 2 === 0 && n > 0 && lines.slice(0, n / 2).every((l, i) => mirrors(l, lines[i + n / 2]))
  const at = (p: UV) => model.point(model.zOfV(p[1]), p[0])
  const d3 = (a: UV, b: UV) => {
    const A = at(a)
    const B = at(b)
    return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2])
  }
  const inOpening = (p: UV) => openings.some((poly) => pointInPoly(p[0], p[1], poly))
  // the straight stretches, joined across the openings between them
  const runs: UV[][] = []
  for (const line of paired ? lines.slice(0, n / 2) : lines) {
    if (line.length < 2) continue
    const a = line[0]
    const b = line[line.length - 1]
    const prev = runs[runs.length - 1]
    if (prev) {
      const p = prev[0]
      const q = prev[prev.length - 1]
      const sameU = [p, q, a, b].every((x) => Math.abs(x[0] - p[0]) < 1e-9)
      const sameV = [p, q, a, b].every((x) => Math.abs(x[1] - p[1]) < 1e-9)
      const gap = [0.1, 0.3, 0.5, 0.7, 0.9].map((f): UV => [q[0] + (a[0] - q[0]) * f, q[1] + (a[1] - q[1]) * f])
      if ((sameU || sameV) && gap.every(inOpening)) {
        runs[runs.length - 1] = [p, b]
        continue
      }
    }
    runs.push([a, b])
  }
  if (!runs.length) return []
  // a handful of points along each run, about every 20 mm (the seam's spline through them is the line)
  const pts: UV[][] = runs.map(([a, b]) => {
    const k = Math.max(5, Math.min(9, Math.round(d3(a, b) / 20) + 1))
    return Array.from({ length: k }, (_, i): UV => [a[0] + ((b[0] - a[0]) * i) / (k - 1), a[1] + ((b[1] - a[1]) * i) / (k - 1)])
  })
  const ids = runs.map(() => newId())
  type Hit = { end: SeamEnd; uv: UV; own?: boolean }
  // what a point lies on: the head's edge, a seam, or (after the first pass) another run of this cut
  const onEdge = (p: UV): Hit | null =>
    p[1] <= 1e-6 ? { end: { seam: '@front', t: (p[0] + Math.PI) / (2 * Math.PI) }, uv: [p[0], 0] }
    : p[1] >= 1 - 1e-6 ? { end: { seam: '@back', t: (p[0] + Math.PI) / (2 * Math.PI) }, uv: [p[0], 1] }
    : null
  const onRun = (p: UV, self: number): Hit | null => {
    let best: (Hit & { d: number }) | null = null
    pts.forEach((q, j) => {
      if (j === self) return
      const pr = polyProject(q, p)
      const d = d3(p, pr.uv)
      if (d <= tol && pr.dist <= CUT_END_PARAM && (!best || d < best.d)) best = { end: { seam: ids[j], t: pr.t }, uv: pr.uv, own: true, d }
    })
    return best
  }
  const onAny = (p: UV, self: number, runsToo: boolean): Hit | null =>
    onEdge(p) ?? seamEndAt(model, layout, p, tol, CUT_END_PARAM) ?? (runsToo ? onRun(p, self) : null)
  // an end on an opening goes on the same way while inside it, to the seam it meets there
  const across = (p: UV, from: UV, self: number): Hit | null => {
    const d: UV = [p[0] - from[0], p[1] - from[1]]
    const l = Math.hypot(d[0], d[1])
    if (!(l > 0)) return null
    let outside = 0
    for (let i = 1; i <= 400; i++) {
      const q: UV = [p[0] + (d[0] / l) * 0.004 * i, p[1] + (d[1] / l) * 0.004 * i]
      if (q[1] < 0 || q[1] > 1 || Math.abs(q[0]) > Math.PI) return null
      const hit = onAny(q, self, true)
      if (hit) return hit
      if (!inOpening(q) && ++outside > 2) return null
    }
    return null
  }
  const ends: (Hit | null)[][] = pts.map((q) => [onAny(q[0], -1, false), onAny(q[q.length - 1], -1, false)])
  for (let i = 0; i < pts.length; i++)
    for (const k of [0, 1]) {
      if (ends[i][k]) continue
      const q = pts[i]
      const p = k ? q[q.length - 1] : q[0]
      const from = k ? q[q.length - 2] : q[1]
      ends[i][k] = onRun(p, i) ?? (inOpening(p) || openings.some((poly) => nearRing(poly, p, at, tol)) ? across(p, from, i) : null)
      if (!ends[i][k]) return []
    }
  const left = !paired || pts.flat().reduce((s, p) => s + p[0], 0) >= 0
  const flip = (x: Hit): SeamEnd => (left || x.own ? x.end : x.end.flip ? { seam: x.end.seam, t: x.end.t } : { ...x.end, flip: true })
  return pts.map((q, i) => {
    const [a, b] = ends[i] as [Hit, Hit]
    const points = [a.uv, ...q.slice(1, -1), b.uv].map((p): [number, number] => (left ? [p[0], p[1]] : [-p[0], p[1]]))
    return { id: ids[i], points, mirror: paired, closed: false, start: flip(a), end: flip(b) }
  })
}

/** Whether `p` lies within `tol` mm (on the head) of a polygon's outline. */
function nearRing(poly: Polygon, p: UV, at: (p: UV) => [number, number, number], tol: number): boolean {
  const P = at(p)
  for (const ring of poly)
    for (let i = 0; i + 1 < ring.length; i++) {
      const a = ring[i] as UV
      const b = ring[i + 1] as UV
      for (let k = 0; k <= 4; k++) {
        const Q = at([a[0] + ((b[0] - a[0]) * k) / 4, a[1] + ((b[1] - a[1]) * k) / 4])
        if (Math.hypot(Q[0] - P[0], Q[1] - P[1], Q[2] - P[2]) <= tol) return true
      }
    }
  return false
}
