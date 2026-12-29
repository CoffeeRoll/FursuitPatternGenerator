import polylabel from 'polylabel'
import type { PatternLabel, PatternNotch, PatternPiece, SeamInfo } from '../pattern/buildPattern'
import { colorName } from '../pattern/colorNames'
import { pileText } from '../model/fur'
import { isBackPaw, toeColor, toeName, type HandpawDesign } from './design'
import { buildBackPawPattern } from './backPattern'
import { flipHinge } from './escapes'
import { evalPaw, palmPadLobes, pawShape, toeField, toeReach, type PawShape, type V2 } from './shape'
import { fingerFit, TIGHT_ROOM, wearerHand } from './hand'
import { BOX_HALF, buttonholes, keepsToeBorder, openingField, openingFor, palmToeField } from './opening'

/**
 * The paw's pattern: a back and a palm (each split at the toes when the toe fur has its own colour), puffy pads with
 * darts, and a ribbing cuff band. The back and palm are the paw's outline grown by how far the fabric wraps around
 * its rounded edge, so the seam runs around the paw's rim. Pieces are drawn fur side up; the palm is seen from the
 * palm side, so it is the back's mirror image. Every piece is cut once per paw.
 *
 * The finger escapes: buttonholes are marked on the palm under their beans; a flip-top's palm is cut across along its
 * opening, the flap above it faced, and the holds marked (the hand strap's ends, the thumb loop, the flap's magnets).
 */

export interface HandpawPattern {
  pieces: PatternPiece[]
  seams: SeamInfo[]
  /** Sewn edge lengths (mm) by "letter piece-id", to check that both sides of each seam match. */
  edges: Record<string, number>
  notes: string[]
  /** The finished paw (mm). */
  dimensions: { width: number; length: number; thickness: number }
  millis: number
}

type Poly = V2[]

/** How far the flat pieces reach around the paw's rounded edge, as a share of its half-thickness. */
const WRAP = Math.PI / 2 - 1
/** Grid step for the piece outlines (mm). */
const GRID = 0.6

// ------------------------------------------------------------------ 2D helpers

/** Marching squares on a grid of values; closed loops of value 0, the inside on the left, longest first. */
export function contourGrid(v: Float64Array, nx: number, ny: number, lo: V2, h: number): Poly[] {
  const segs = new Map<number, number>()
  const pts = new Map<number, V2>()
  // an edge's id: its lower node and whether it runs along x (0) or y (1)
  const edge = (i: number, j: number, alongY: number): number => {
    const key = (i + nx * j) * 2 + alongY
    if (!pts.has(key)) {
      const a = v[i + nx * j]
      const b = alongY ? v[i + nx * (j + 1)] : v[i + 1 + nx * j]
      const t = a / (a - b)
      pts.set(key, alongY ? [lo[0] + i * h, lo[1] + (j + t) * h] : [lo[0] + (i + t) * h, lo[1] + j * h])
    }
    return key
  }
  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const m =
        (v[i + nx * j] < 0 ? 1 : 0) | (v[i + 1 + nx * j] < 0 ? 2 : 0) | (v[i + 1 + nx * (j + 1)] < 0 ? 4 : 0) | (v[i + nx * (j + 1)] < 0 ? 8 : 0)
      if (m === 0 || m === 15) continue
      const B = () => edge(i, j, 0)
      const R = () => edge(i + 1, j, 1)
      const T = () => edge(i, j + 1, 0)
      const L = () => edge(i, j, 1)
      const link = (from: () => number, to: () => number) => segs.set(to(), from())
      switch (m) {
        case 1: link(B, L); break
        case 2: link(R, B); break
        case 3: link(R, L); break
        case 4: link(T, R); break
        case 5: link(B, L); link(T, R); break
        case 6: link(T, B); break
        case 7: link(T, L); break
        case 8: link(L, T); break
        case 9: link(B, T); break
        case 10: link(R, B); link(L, T); break
        case 11: link(R, T); break
        case 12: link(L, R); break
        case 13: link(B, R); break
        case 14: link(L, B); break
      }
    }
  const loops: Poly[] = []
  const seen = new Set<number>()
  for (const start of segs.keys()) {
    if (seen.has(start)) continue
    const loop: Poly = []
    let k: number | undefined = start
    while (k !== undefined && !seen.has(k)) {
      seen.add(k)
      loop.push(pts.get(k)!)
      k = segs.get(k)
    }
    if (loop.length > 8) loops.push(loop)
  }
  return loops.sort((a, b) => Math.abs(signedArea(b)) - Math.abs(signedArea(a)))
}

/** Drops points closer than `tol` to the last one kept. */
export function thin(poly: Poly, tol: number): Poly {
  const out: Poly = [poly[0]]
  for (const p of poly) {
    const q = out[out.length - 1]
    if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= tol) out.push(p)
  }
  const a = out[0]
  const b = out[out.length - 1]
  if (out.length > 3 && Math.hypot(a[0] - b[0], a[1] - b[1]) < tol) out.pop()
  return out
}

export function signedArea(poly: Poly): number {
  let a = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    a += p[0] * q[1] - q[0] * p[1]
  }
  return a / 2
}

export const ccw = (poly: Poly): Poly => (signedArea(poly) < 0 ? [...poly].reverse() : poly)

export function pathLength(poly: Poly, closed: boolean): number {
  let s = 0
  for (let i = 0; i < poly.length - (closed ? 0 : 1); i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    s += Math.hypot(q[0] - p[0], q[1] - p[1])
  }
  return s
}

/** The point halfway along an open polyline. */
export function midpoint(run: Poly): V2 {
  const half = pathLength(run, false) / 2
  let s = 0
  for (let i = 0; i < run.length - 1; i++) {
    const p = run[i]
    const q = run[i + 1]
    const l = Math.hypot(q[0] - p[0], q[1] - p[1])
    if (s + l >= half) {
      const t = l > 0 ? (half - s) / l : 0
      return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
    }
    s += l
  }
  return run[run.length - 1]
}

/** Where a ray from the origin first leaves a polygon around it. */
function rayHit(poly: Poly, dir: V2): V2 | null {
  let best: V2 | null = null
  let bt = Infinity
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i]
    const b = poly[(i + 1) % poly.length]
    const ex = b[0] - a[0]
    const ey = b[1] - a[1]
    const den = dir[0] * ey - dir[1] * ex
    if (Math.abs(den) < 1e-9) continue
    const t = (a[0] * ey - a[1] * ex) / den
    const u = (a[0] * dir[1] - a[1] * dir[0]) / den
    if (t > 0 && u >= 0 && u <= 1 && t < bt) {
      bt = t
      best = [dir[0] * t, dir[1] * t]
    }
  }
  return best
}

/** Runs of a closed polygon's points with the same tag, each as an open polyline (with its tag). */
export function tagRuns<T>(poly: Poly, tag: (p: V2) => T): { tag: T; pts: Poly }[] {
  const tags = poly.map(tag)
  const n = poly.length
  const start = tags.findIndex((t, i) => t !== tags[(i + n - 1) % n])
  if (start < 0) return [{ tag: tags[0], pts: [...poly, poly[0]] }]
  const out: { tag: T; pts: Poly }[] = []
  let cur: { tag: T; pts: Poly } | null = null
  for (let k = 0; k <= n; k++) {
    const i = (start + k) % n
    if (k < n && cur && tags[i] === cur.tag) {
      cur.pts.push(poly[i])
      continue
    }
    // the run ends on the next run's first point, so runs share their ends
    if (cur) {
      cur.pts.push(poly[i])
      out.push(cur)
    }
    if (k < n) cur = { tag: tags[i], pts: [poly[i]] }
  }
  return out
}

function gradient(f: (x: number, y: number) => number, x: number, y: number): V2 {
  const e = 0.3
  const gx = f(x + e, y) - f(x - e, y)
  const gy = f(x, y + e) - f(x, y - e)
  const l = Math.hypot(gx, gy) || 1
  return [gx / l, gy / l]
}

export function saText(mm: number): string {
  const frac = Math.round((mm / 25.4) * 16)
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a)
  const d = g(frac, 16) || 1
  return `Seam allowance ${mm.toFixed(1)} mm (${frac / d}/${16 / d}") included`
}

// ------------------------------------------------------------------ pieces

export interface Draft {
  id: string
  name: string
  material: string
  color: string
  quantity: number
  mirrored: boolean
  outline: Poly
  notches: PatternNotch[]
  labels: PatternLabel[]
  guides: Poly[]
  napUp: boolean
  info: string[]
}

export interface HandpawPatternOptions {
  seamAllowance: number
}

/** The pattern pieces for a paw design. */
export function buildHandpawPattern(design: HandpawDesign, opts: HandpawPatternOptions): HandpawPattern {
  if (isBackPaw(design)) return buildBackPawPattern(design, opts)
  const t0 = performance.now()
  const p = pawShape(design)
  const SA = opts.seamAllowance
  const flip = design.escapes.flip
  const split = design.toeFur
  const cuffEnd = -p.cuffLength + p.bandHeight

  // the escapes' openings in the palm
  const holes = buttonholes(p, design)
  const opening = flip ? openingFor(p, design) : null
  const border = keepsToeBorder(design)
  const palmToe = (x: number, y: number) => (holes.length ? palmToeField(p, holes, x, y) : toeField(p, x, y, true))
  const openAt = (x: number, y: number) => (opening ? openingField(opening, x, y) : 1)

  // the flat pieces' fields on one grid: the rim, the toe patch on each side and the flip-top's opening
  const side = Math.max(p.bodyWidth / 2, ...p.toes.map((t) => Math.abs(t.x) + toeReach(t)[0])) + 30
  const top = Math.max(p.bodyTop, ...p.toes.map((t) => t.y + toeReach(t)[1])) + 40
  const lo: V2 = [-side, cuffEnd - 6]
  const nx = Math.ceil((2 * side) / GRID) + 1
  const ny = Math.ceil((top - lo[1]) / GRID) + 1
  const rimAt = (x: number, y: number) => {
    const s = evalPaw(p, x, y, 0, true)
    return s.d - WRAP * s.r
  }
  const flatAt = (x: number, y: number) => Math.max(rimAt(x, y), cuffEnd - y)
  const F = new Float64Array(nx * ny)
  const TB = new Float64Array(nx * ny)
  const TP = new Float64Array(nx * ny)
  const OP = new Float64Array(nx * ny)
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = lo[0] + i * GRID
      const y = lo[1] + j * GRID
      const k = i + nx * j
      F[k] = flatAt(x, y)
      // the toe patch and the opening only matter inside the outline
      if (split) {
        TB[k] = F[k] > 3 ? 1 : toeField(p, x, y, false)
        TP[k] = F[k] > 3 ? 1 : palmToe(x, y)
      }
      if (opening) OP[k] = F[k] > 3 ? 1 : openAt(x, y)
    }
  const outlineOf = (combine: (k: number) => number): Poly | null => {
    const g = new Float64Array(nx * ny)
    for (let k = 0; k < g.length; k++) g[k] = combine(k)
    const loops = contourGrid(g, nx, ny, lo, GRID)
    return loops.length ? ccw(thin(loops[0], 0.8)) : null
  }

  const pieces: Draft[] = []
  const seams: SeamInfo[] = []
  const notes: string[] = []
  const furInfo = (color: string) => `Faux fur: ${colorName(color)} · ${pileText(design.pile)}`
  const toeCol = toeColor(design)

  /** The nearest point of a closed outline to q, and the distance. */
  const nearest = (poly: Poly, q: V2): { at: V2; d: number } => {
    let best = Infinity
    let at = poly[0]
    for (const v of poly) {
      const d = Math.hypot(v[0] - q[0], v[1] - q[1])
      if (d < best) {
        best = d
        at = v
      }
    }
    return { at, d: best }
  }

  /** A pad's outline from its field, on a small grid around it. */
  function padOutline(f: (x: number, y: number) => number, cx: number, cy: number, reach: number): Poly | null {
    const h = 0.5
    const r = reach + 4
    const n = Math.ceil((2 * r) / h) + 1
    const g = new Float64Array(n * n)
    const plo: V2 = [cx - r, cy - r]
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) g[i + n * j] = f(plo[0] + i * h, plo[1] + j * h)
    const loops = contourGrid(g, n, n, plo, h)
    return loops.length ? ccw(thin(loops[0], 0.8)) : null
  }

  /** Where the seams between the toes meet the rim, for notches. */
  const valleys: V2[] = []
  for (let k = 0; k < p.toes.length - 1; k++) {
    const a = p.toes[k]
    const b = p.toes[k + 1]
    const dx = a.dir[0] + b.dir[0]
    const dy = a.dir[1] + b.dir[1]
    const l = Math.hypot(dx, dy)
    valleys.push(marchOut([(a.x + b.x) / 2, (a.y + b.y) / 2], [dx / l, dy / l]))
  }
  /** The toe tips on the rim. */
  const tips = p.toes.map((t) => ({ toe: t, at: marchOut([t.x, t.y], t.dir) }))
  /** From a point inside the rim, the last point inside along a direction. */
  function marchOut(from: V2, dir: V2): V2 {
    let q = from
    for (let s = 0; s < 120; s += 0.25) {
      const x = from[0] + dir[0] * s
      const y = from[1] + dir[1] * s
      if (rimAt(x, y) > 0) break
      q = [x, y]
    }
    return q
  }

  /** A piece of the back or the palm: the flat outline, cut by the toe fur's border and by the opening. */
  interface Part {
    id: string
    name: string
    color: string
    /** Where it is cut: it keeps the side where the field times `sign` is negative, and its edge there is tagged `tag`. */
    cuts: { tag: 'toes' | 'open'; f: (x: number, y: number) => number; g: Float64Array; sign: 1 | -1 }[]
  }
  const toeB = { tag: 'toes' as const, f: (x: number, y: number) => toeField(p, x, y, false), g: TB }
  const toeP = { tag: 'toes' as const, f: palmToe, g: TP }
  const opened = { tag: 'open' as const, f: openAt, g: OP }
  const fur = design.colors.fur
  const backParts: Part[] = split
    ? [
        { id: 'paw-back', name: 'Back', color: fur, cuts: [{ ...toeB, sign: -1 }] },
        { id: 'paw-back-toes', name: 'Back toes', color: toeCol, cuts: [{ ...toeB, sign: 1 }] },
      ]
    : [{ id: 'paw-back', name: 'Back', color: fur, cuts: [] }]
  const palmParts: Part[] = !flip
    ? split
      ? [
          { id: 'paw-palm', name: 'Palm', color: fur, cuts: [{ ...toeP, sign: -1 }] },
          { id: 'paw-palm-toes', name: 'Palm toes', color: toeCol, cuts: [{ ...toeP, sign: 1 }] },
        ]
      : [{ id: 'paw-palm', name: 'Palm', color: fur, cuts: [] }]
    : border
      ? [
          { id: 'paw-palm', name: 'Palm', color: fur, cuts: [{ ...opened, sign: -1 }] },
          { id: 'paw-palm-flap', name: 'Palm flap', color: fur, cuts: [{ ...opened, sign: 1 }, { ...toeP, sign: -1 }] },
          { id: 'paw-palm-toes', name: 'Palm toes', color: toeCol, cuts: [{ ...toeP, sign: 1 }, { ...opened, sign: 1 }] },
        ]
      : [
          { id: 'paw-palm', name: 'Palm', color: fur, cuts: [{ ...opened, sign: -1 }] },
          { id: 'paw-palm-toes', name: 'Palm toe flap', color: toeCol, cuts: [{ ...opened, sign: 1 }] },
        ]
  const cutsAt = (part: Part, x: number, y: number) => (part.cuts.length ? Math.max(...part.cuts.map((c) => c.sign * c.f(x, y))) : -Infinity)
  /** Which of a side's pieces a point of the rim belongs to. */
  const ownerOf = (parts: Part[], x: number, y: number): Part => {
    let best = parts[0]
    let least = Infinity
    for (const part of parts) {
      const v = cutsAt(part, x, y)
      if (v < least) {
        least = v
        best = part
      }
    }
    return best
  }
  const pairAt = (x: number, y: number) => `${ownerOf(backParts, x, y).id}|${ownerOf(palmParts, x, y).id}`

  // seam letters, in sewing order: round the rim, one for each pair of back and palm pieces that meet along it (the
  // sides first, then round the toe tips, then any short stretches where the two sides' pieces end at different
  // heights), then the toe seams and the cuff
  let next = 0
  const letter = () => String.fromCharCode(65 + next++)
  const flat = outlineOf((k) => F[k])!
  const pairs = new Set<string>()
  for (const run of tagRuns(flat, ([x, y]) => (rimAt(x, y) >= cuffEnd - y ? pairAt(x, y) : ''))) if (run.tag && pathLength(run.pts, false) >= 10) pairs.add(run.tag)
  const RIM = new Map<string, string>()
  for (const k of ['paw-back|paw-palm', `${backParts[backParts.length - 1].id}|paw-palm-toes`, ...pairs]) if (pairs.has(k) && !RIM.has(k)) RIM.set(k, letter())
  const LETTER = {
    toesBack: split ? letter() : '',
    toesPalm: split && (!flip || border) ? letter() : '',
    cuff: p.bandHeight > 0 ? letter() : '',
  }
  /** Edge lengths by seam letter and piece. */
  const edgeLength = new Map<string, number>()
  const addEdge = (letter: string, id: string, len: number) => edgeLength.set(`${letter} ${id}`, (edgeLength.get(`${letter} ${id}`) ?? 0) + len)

  // a flip-top's holds: the hand strap's ends on the palm's sides, the thumb loop inside the palm, and magnets in the
  // two middle toe tips with their partners on the back where the tips land when the toes fold back
  const hinge = flip ? flipHinge(p, design) : null
  const strapY = opening ? Math.min(opening.h - 15, 0.4 * design.hand.length) : 0
  const thumbBone = flip ? wearerHand(design, p).fingers.find((f) => f.name === 'thumb')!.bones[0].b : null
  const magnets: { toe: V2; back: V2 }[] = []
  if (hinge)
    for (const t of p.toes.slice(1, 3)) {
      const tip = marchOut([t.x, t.y], t.dir)
      const inToe: V2 = [tip[0] - t.dir[0] * 16, tip[1] - t.dir[1] * 16]
      // folded flat about the fold line, the tip lands as far below it as it was above; never on the cuff
      const land = Math.max(2 * hinge.y - inToe[1], cuffEnd + 14)
      magnets.push({ toe: [inToe[0], 2 * hinge.y - land], back: [inToe[0], land] })
    }

  const makeSide = (palm: boolean) => {
    const parts = palm ? palmParts : backParts
    for (const part of parts) {
      const f = (x: number, y: number) => Math.max(flatAt(x, y), cutsAt(part, x, y))
      const outline = outlineOf((k) => Math.max(F[k], ...part.cuts.map((c) => c.sign * c.g[k])))
      if (!outline || Math.abs(signedArea(outline)) < 200) continue
      const labels: PatternLabel[] = []
      const notches: PatternNotch[] = []
      const guides: Poly[] = []
      const info: string[] = []
      const inside = (q: V2) => f(q[0], q[1]) < 0
      const normal = (q: V2): V2 => gradient(f, q[0], q[1])
      const notchAt = (q: V2) => {
        const hit = nearest(outline, q)
        if (hit.d > 1.5) return
        const n = normal(hit.at)
        notches.push({ x: hit.at[0], y: hit.at[1], nx: n[0], ny: n[1] })
      }
      const ring = (c: V2, r: number): Poly => Array.from({ length: 17 }, (_, a) => [c[0] + r * Math.cos((a / 16) * Math.PI * 2), c[1] + r * Math.sin((a / 16) * Math.PI * 2)] as V2)
      const edgeOf = ([x, y]: V2): string => {
        let tag = ''
        let cut = -Infinity
        for (const c of part.cuts) {
          const v = c.sign * c.f(x, y)
          if (v > cut) {
            cut = v
            tag = c.tag
          }
        }
        const rim = rimAt(x, y)
        const cuff = cuffEnd - y
        if (cut >= rim && cut >= cuff) return tag
        if (cuff >= rim) return 'cuff'
        return `rim ${pairAt(x, y)}`
      }
      for (const run of tagRuns(outline, edgeOf)) {
        const len = pathLength(run.pts, false)
        if (len < 10) continue
        const mid = midpoint(run.pts)
        const n = normal(mid)
        const label = (text: string, size: number) => labels.push({ x: mid[0] - n[0] * 7, y: mid[1] - n[1] * 7, text, size })
        if (run.tag === 'open') {
          if (part.id === 'paw-palm') {
            label('open: hem', 6)
            for (const end of [run.pts[0], run.pts[run.pts.length - 1]]) notchAt(end)
          } else label('faced edge', 6)
          continue
        }
        const text = run.tag.startsWith('rim ') ? (RIM.get(run.tag.slice(4)) ?? '') : run.tag === 'cuff' ? LETTER.cuff : palm ? LETTER.toesPalm : LETTER.toesBack
        if (!text) continue
        if (len > 25) label(text, 9)
        addEdge(text, part.id, len)
      }
      // notches: between the toes on the rim, at each toe's middle on the toe line, the cuff's centre
      for (const v of valleys) notchAt(v)
      const toeCut = part.cuts.find((c) => c.tag === 'toes')
      if (toeCut)
        for (const t of p.toes) {
          // where the toe line crosses the toe's centre line, coming up from the palm
          for (let s = -t.r * 2; s < t.r * 2; s += 0.25) {
            const q: V2 = [t.x + t.dir[0] * s, t.y + t.dir[1] * s]
            if (toeCut.f(q[0], q[1]) < 0) {
              if (flatAt(q[0], q[1]) < 0) notchAt(q)
              break
            }
          }
        }
      if (part.id === 'paw-back' || part.id === 'paw-palm') notchAt([0, cuffEnd])
      // claws, at the toe tips on the back
      if (design.claws && !palm) {
        let any = false
        for (const tip of tips) {
          const c: V2 = [tip.at[0] - tip.toe.dir[0] * 5, tip.at[1] - tip.toe.dir[1] * 5]
          if (!inside(c)) continue
          guides.push(ring(c, 2.5))
          any = true
        }
        if (any) info.push('Small circles: where the claws go')
      }
      // a flip-top's magnets
      if (!palm && magnets.length) {
        let any = false
        for (const m of magnets)
          for (const c of [m.toe, m.back]) {
            if (!inside(c)) continue
            guides.push(ring(c, 6))
            labels.push({ x: c[0], y: c[1] - 10, text: 'magnet', size: 5 })
            any = true
          }
        if (any) info.push('Circles marked magnet: a magnet on the back of the fur')
      }
      if (palm) {
        // the pads' places
        let any = false
        for (const q of p.pads) {
          if (!inside([q.cx, q.cy])) continue
          const l = padOutline(q.f, q.cx, q.cy, q.reach)
          if (l) guides.push([...l, l[0]])
          any = true
        }
        if (any) info.push('Dotted outlines: where the pads go')
        // buttonholes: a box across each toe under its bean, and the slit along its middle
        let boxes = false
        for (const h of holes) {
          if (!inside(h.c)) continue
          const at = (a: number, b: number): V2 => [h.c[0] + h.u[0] * a + h.across[0] * b, h.c[1] + h.u[1] * a + h.across[1] * b]
          guides.push([at(-BOX_HALF, -h.half), at(BOX_HALF, -h.half), at(BOX_HALF, h.half), at(-BOX_HALF, h.half), at(-BOX_HALF, -h.half)])
          guides.push([at(0, -h.half + 2), at(0, h.half - 2)])
          const l = at(-BOX_HALF - 5, 0)
          labels.push({ x: l[0], y: l[1], text: 'slit', size: 6 })
          boxes = true
        }
        if (boxes) info.push('Boxes under the beans: buttonholes')
        // a flip-top's hand strap and thumb loop
        if (part.id === 'paw-palm' && opening) {
          for (const sx of [-1, 1]) {
            let edge: V2 | null = null
            for (const q of outline) if (Math.sign(q[0]) === sx && Math.abs(q[1] - strapY) < 1.5 && (!edge || Math.abs(q[0]) > Math.abs(edge[0]))) edge = q
            if (!edge) continue
            notchAt(edge)
            labels.push({ x: edge[0] - sx * 12, y: edge[1], text: 'strap', size: 5 })
          }
          if (thumbBone && inside([thumbBone[0], thumbBone[1]])) {
            guides.push(ring([thumbBone[0], thumbBone[1]], 3))
            labels.push({ x: thumbBone[0], y: thumbBone[1] - 8, text: 'thumb loop', size: 5 })
          }
          info.push('The top edge stays open: hem it over a strip of elastic')
        }
      }
      if (part.cuts.some((c) => c.tag === 'open' && c.sign === 1) && part.cuts.every((c) => c.tag !== 'toes' || c.sign === -1))
        info.push('The lower edge is faced with the flap facing')
      pieces.push({
        id: part.id,
        name: part.name,
        material: 'Faux fur',
        color: part.color,
        quantity: 2,
        mirrored: true,
        outline,
        notches,
        labels,
        guides,
        napUp: true,
        info: [furInfo(part.color), ...info],
      })
    }
  }
  makeSide(false)
  makeSide(true)
  // the flip-top's flap, faced: a lining as big as everything above the opening
  if (opening) {
    const outline = outlineOf((k) => Math.max(F[k], OP[k]))
    if (outline)
      pieces.push({
        id: 'paw-flap-facing',
        name: 'Flap facing',
        material: 'Lining',
        color: '#d8d2c8',
        quantity: 2,
        mirrored: true,
        outline,
        notches: [],
        labels: [],
        guides: [],
        napUp: false,
        info: ['Lining or fleece', 'Sew it to the flap along the lower edge, fur side to the right side, then turn it inside'],
      })
  }

  // pads, domed: cut a little bigger than they sit, with darts to cup them
  const puff = design.padPuff
  const grow = 1 + 0.022 * puff
  for (const q of p.pads) {
    const l = padOutline(q.f, q.cx, q.cy, q.reach)
    if (!l) continue
    // seen from the palm side (mirrored), centred
    const mirrored = ccw(l.map(([x, y]) => [-(x - q.cx) * grow, (y - q.cy) * grow] as V2))
    const guides: Poly[] = []
    if (puff >= 2) {
      // a bean: three darts evenly round it; the palm pad: one into each lobe, out from the lobe's middle, and one
      // into the dip between the lower two
      const at = (x: number, y: number): V2 => [-(x - q.cx) * grow, (y - q.cy) * grow]
      const darts: { from: V2; ang: number }[] = q.toe
        ? [0, 1, 2].map((k) => ({ from: [0, 0] as V2, ang: (k / 3) * Math.PI * 2 + Math.PI / 2 }))
        : palmPadLobes(p.palmPad).flatMap((lobe, k): { from: V2; ang: number }[] => {
            const from = at(lobe.x, lobe.y)
            return k === 0 ? [{ from, ang: Math.PI / 2 }, { from, ang: -Math.PI / 2 }] : [{ from, ang: Math.atan2(from[1], from[0]) }]
          })
      for (const { from, ang } of darts) {
        const ux = Math.cos(ang)
        const uy = Math.sin(ang)
        const hit = rayHit(
          mirrored.map(([x, y]) => [x - from[0], y - from[1]] as V2),
          [ux, uy],
        )
        if (!hit) continue
        const edge: V2 = [hit[0] + from[0], hit[1] + from[1]]
        const len = Math.hypot(hit[0], hit[1]) * 0.3 * Math.min(1, puff / 6)
        const half = len * 0.26
        guides.push([
          [edge[0] - uy * half, edge[1] + ux * half],
          [edge[0] - ux * len, edge[1] - uy * len],
          [edge[0] + uy * half, edge[1] - ux * half],
        ])
      }
    }
    const info = [`Minky: ${colorName(design.colors.pads)}`]
    if (guides.length) info.push('Sew the darts (V marks) first to cup the pad')
    if (puff >= 2) info.push('Stuff lightly with fiberfill as you sew it down')
    pieces.push({
      id: q.toe ? `paw-bean-${q.toe}` : 'paw-pad',
      name: q.name,
      material: 'Minky',
      color: design.colors.pads,
      quantity: 2,
      mirrored: false,
      outline: mirrored,
      notches: [],
      labels: [],
      guides,
      napUp: false,
      info,
    })
  }

  // cuff band: a tube of ribbing, folded in half lengthwise
  if (p.bandHeight > 0) {
    const perim = 2 * (p.wristWidth - p.wristThick) + Math.PI * p.wristThick
    const len = perim * 0.92
    const bh = p.bandHeight * 2
    pieces.push({
      id: 'paw-cuff',
      name: 'Cuff band',
      material: 'Ribbing',
      color: design.colors.cuff,
      quantity: 2,
      mirrored: false,
      outline: [
        [0, 0],
        [len, 0],
        [len, bh],
        [0, bh],
      ],
      notches: [
        { x: len / 4, y: 0, nx: 0, ny: -1 },
        { x: (3 * len) / 4, y: 0, nx: 0, ny: -1 },
      ],
      labels: [
        { x: len / 2, y: bh / 2 + 3, text: 'fold', size: 6 },
        { x: len / 2, y: 7, text: LETTER.cuff, size: 9 },
      ],
      guides: [
        [
          [0, bh / 2],
          [len, bh / 2],
        ],
      ],
      napUp: false,
      info: [`Ribbing: ${colorName(design.colors.cuff)}`, 'Stretch runs along the length', 'Sew the short ends into a tube, fold it in half lengthwise'],
    })
  }

  // the seam key
  const seamLen = (l: string, id: string) => Math.round(edgeLength.get(`${l} ${id}`) ?? 0)
  const partName = (id: string) => [...backParts, ...palmParts].find((q) => q.id === id)!.name
  for (const [pair, l] of RIM) {
    const [a, b] = pair.split('|')
    seams.push({ group: 'fur', label: l, a: partName(a), b: partName(b), ids: [a, b], length: seamLen(l, b) })
  }
  if (LETTER.toesBack) seams.push({ group: 'fur', label: LETTER.toesBack, a: 'Back', b: 'Back toes', ids: ['paw-back', 'paw-back-toes'], length: seamLen(LETTER.toesBack, 'paw-back') })
  if (LETTER.toesPalm) {
    const a = border ? 'paw-palm-flap' : 'paw-palm'
    seams.push({ group: 'fur', label: LETTER.toesPalm, a: partName(a), b: 'Palm toes', ids: [a, 'paw-palm-toes'], length: seamLen(LETTER.toesPalm, a) })
  }
  if (LETTER.cuff) seams.push({ group: 'fur', label: LETTER.cuff, a: 'Back and palm', b: 'Cuff band', ids: ['paw-back', 'paw-cuff'], length: seamLen(LETTER.cuff, 'paw-back') + seamLen(LETTER.cuff, 'paw-palm') })

  // will the hand go in?
  const cuffRound = 2 * (p.wristWidth - p.wristThick) + Math.PI * p.wristThick
  const needs = design.hand.width * 2.75
  if (cuffRound < needs)
    notes.push(
      `The cuff opening (${Math.round(cuffRound)} mm around) is tight for a ${Math.round(design.hand.width)} mm wide hand: make the paw plumper or the hand measurements a little bigger.`,
    )
  // and the fingers, without escapes?
  const tight = fingerFit(design, p).filter((f) => f.room < TIGHT_ROOM)
  if (tight.length)
    notes.push(
      `Little room for the ${tight.map((f) => f.name).join(', ').replace(/, ([^,]*)$/, ' and $1')} finger${tight.length > 1 ? 's' : ''} inside the paw: make the toes bigger or longer, or the paw plumper.`,
    )
  // and the escapes' openings: room round them to sew their edges
  const cramped = holes.filter((h) => h.room < 1)
  if (cramped.length)
    notes.push(
      `Little room round the ${cramped.map((h) => toeName(design.pairing, h.toe).toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' and $1')} buttonhole${cramped.length > 1 ? 's' : ''}: make the pads or the beans smaller.`,
    )
  if (opening && opening.clearance < 3)
    notes.push(`The flip-top's opening passes close to the pads${border ? ' or the toe border' : ''}: make the pads or the beans smaller.`)

  let width = 0
  let length = 0
  for (const t of p.toes) {
    width = Math.max(width, Math.abs(t.x) + toeReach(t)[0])
    length = Math.max(length, t.y + toeReach(t)[1])
  }
  width = Math.max(width, p.bodyWidth / 2) * 2
  const result: PatternPiece[] = pieces.map((d) => finish(d, SA))
  return {
    pieces: result,
    seams,
    edges: Object.fromEntries(edgeLength),
    notes,
    dimensions: { width, length: length + p.cuffLength, thickness: p.thick },
    millis: performance.now() - t0,
  }
}

/** A draft as a pattern piece: the palm side mirrored, label anchor, nap arrow and info lines. */
export function finish(d: Draft, SA: number): PatternPiece {
  // the palm side, and a back-of-hand paw's lining and caps (their right side faces the hand), are seen from below
  const mirror = d.id.startsWith('paw-palm') || d.id === 'paw-flap-facing' || d.id === 'paw-lining' || d.id.startsWith('paw-cap')
  const mx = (q: V2): V2 => (mirror ? [-q[0], q[1]] : q)
  const outline = mirror ? ccw(d.outline.map(mx)) : d.outline
  const anchor = polylabel([outline], 0.5) as unknown as [number, number]
  let arrow: PatternPiece['arrow'] = null
  if (d.napUp) {
    const ys = outline.map((q) => q[1])
    const xs = outline.map((q) => q[0])
    const span = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
    const length = Math.max(18, Math.min(60, span * 0.4))
    arrow = { x: anchor[0], y: anchor[1] - 10 - length / 2, dx: 0, dy: 1, length }
  }
  const cut = d.mirrored ? `Cut ${d.quantity} (mirror pair)` : `Cut ${d.quantity}`
  return {
    id: d.id,
    name: d.name,
    group: 'fur',
    material: d.material,
    color: d.color,
    colorName: colorName(d.color),
    quantity: d.quantity,
    mirrored: d.mirrored,
    seamAllowance: SA,
    outline: outline.map(([x, y]) => [round(x), round(y)]),
    holes: [],
    notches: d.notches.map((n) => ({ x: round(mirror ? -n.x : n.x), y: round(n.y), nx: mirror ? -n.nx : n.nx, ny: n.ny })),
    labels: d.labels.map((l) => ({ ...l, x: round(mirror ? -l.x : l.x), y: round(l.y) })),
    arrow,
    guides: d.guides.map((g) => g.map((q) => mx(q)).map(([x, y]) => [round(x), round(y)] as [number, number])),
    anchor: [round(anchor[0]), round(anchor[1])],
    info: [cut, ...d.info.slice(0, 1), saText(SA), ...d.info.slice(1)],
    stats: { area: Math.abs(signedArea(outline)), meanStretch: 0, maxStretch: 0 },
  }
}

const round = (v: number) => Math.round(v * 100) / 100

/** For tests and the guide: the shape behind a pattern. */
export function shapeFor(design: HandpawDesign): PawShape {
  return pawShape(design)
}

export { toeName }
