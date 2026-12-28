import polylabel from 'polylabel'
import type { PatternLabel, PatternNotch, PatternPiece, SeamInfo } from '../pattern/buildPattern'
import { colorName } from '../pattern/colorNames'
import { pileText } from '../model/fur'
import { toeColor, toeName, type HandpawDesign } from './design'
import { evalPaw, palmPadLobes, pawShape, toeField, toeReach, type PawShape, type V2 } from './shape'
import { fingerFit, TIGHT_ROOM } from './hand'

/**
 * The paw's pattern: a back and a palm (each split at the toes when the toe fur has its own colour), puffy pads with
 * darts, and a ribbing cuff band. The back and palm are the paw's outline grown by how far the fabric wraps around
 * its rounded edge, so the seam runs around the paw's rim. Pieces are drawn fur side up; the palm is seen from the
 * palm side, so it is the back's mirror image. Every piece is cut once per paw.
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
function contourGrid(v: Float64Array, nx: number, ny: number, lo: V2, h: number): Poly[] {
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
function thin(poly: Poly, tol: number): Poly {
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

function signedArea(poly: Poly): number {
  let a = 0
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    a += p[0] * q[1] - q[0] * p[1]
  }
  return a / 2
}

const ccw = (poly: Poly): Poly => (signedArea(poly) < 0 ? [...poly].reverse() : poly)

function pathLength(poly: Poly, closed: boolean): number {
  let s = 0
  for (let i = 0; i < poly.length - (closed ? 0 : 1); i++) {
    const p = poly[i]
    const q = poly[(i + 1) % poly.length]
    s += Math.hypot(q[0] - p[0], q[1] - p[1])
  }
  return s
}

/** The point halfway along an open polyline. */
function midpoint(run: Poly): V2 {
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
function tagRuns<T>(poly: Poly, tag: (p: V2) => T): { tag: T; pts: Poly }[] {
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

function saText(mm: number): string {
  const frac = Math.round((mm / 25.4) * 16)
  const g = (a: number, b: number): number => (b ? g(b, a % b) : a)
  const d = g(frac, 16) || 1
  return `Seam allowance ${mm.toFixed(1)} mm (${frac / d}/${16 / d}") included`
}

// ------------------------------------------------------------------ pieces

/** What a stretch of a fur piece's sewing line is sewn to: the other side at the rim or at the toe tips, the cuff band, or the toe piece. */
type Edge = 'rim' | 'tips' | 'cuff' | 'toes'

interface Draft {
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
  const t0 = performance.now()
  const p = pawShape(design)
  const SA = opts.seamAllowance
  const flip = design.escapes.flip
  const beans = flip ? [] : design.escapes.beans
  const split = design.toeFur
  const cuffEnd = -p.cuffLength + p.bandHeight

  // the flat pieces' fields on one grid: the rim, and the toe patch on each side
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
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const x = lo[0] + i * GRID
      const y = lo[1] + j * GRID
      const k = i + nx * j
      F[k] = flatAt(x, y)
      // the toe patch only matters inside the outline
      if (split || flip) {
        TB[k] = F[k] > 3 ? 1 : toeField(p, x, y, false)
        TP[k] = F[k] > 3 ? 1 : toeField(p, x, y, true)
      }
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

  // seam letters, in sewing order
  let next = 0
  const letter = () => String.fromCharCode(65 + next++)
  const toesSplit = split || flip
  const LETTER = {
    rim: letter(),
    tips: toesSplit ? letter() : '',
    toesBack: split ? letter() : '',
    toesPalm: split && !flip ? letter() : '',
    cuff: p.bandHeight > 0 ? letter() : '',
  }
  /** Edge lengths by seam letter and piece. */
  const edgeLength = new Map<string, number>()
  const addEdge = (letter: string, id: string, len: number) => edgeLength.set(`${letter} ${id}`, (edgeLength.get(`${letter} ${id}`) ?? 0) + len)

  /** One side, back or palm: its body piece and its toe piece when the toes are split off. */
  const makeSide = (palm: boolean) => {
    const T = palm ? TP : TB
    const tf = (x: number, y: number) => toeField(p, x, y, palm)
    const name = palm ? 'Palm' : 'Back'
    const parts: { id: string; name: string; toes: boolean; f: (x: number, y: number) => number; grid: (k: number) => number }[] = []
    const splitHere = split || (palm && flip)
    if (splitHere) {
      parts.push({ id: palm ? 'paw-palm' : 'paw-back', name, toes: false, f: (x, y) => Math.max(flatAt(x, y), -tf(x, y)), grid: (k) => Math.max(F[k], -T[k]) })
      parts.push({
        id: palm ? 'paw-palm-toes' : 'paw-back-toes',
        name: palm && flip ? 'Palm toe flap' : `${name} toes`,
        toes: true,
        f: (x, y) => Math.max(flatAt(x, y), tf(x, y)),
        grid: (k) => Math.max(F[k], T[k]),
      })
    } else parts.push({ id: palm ? 'paw-palm' : 'paw-back', name, toes: false, f: flatAt, grid: (k) => F[k] })

    for (const part of parts) {
      const outline = outlineOf(part.grid)
      if (!outline || Math.abs(signedArea(outline)) < 200) continue
      const labels: PatternLabel[] = []
      const notches: PatternNotch[] = []
      const guides: Poly[] = []
      const info: string[] = []
      const inside = (q: V2) => part.f(q[0], q[1]) < 0
      const normal = (q: V2): V2 => gradient(part.f, q[0], q[1])
      const notchAt = (q: V2) => {
        const hit = nearest(outline, q)
        if (hit.d > 1.5) return
        const n = normal(hit.at)
        notches.push({ x: hit.at[0], y: hit.at[1], nx: n[0], ny: n[1] })
      }
      const edgeOf = ([x, y]: V2): Edge => {
        const rim = rimAt(x, y)
        const cuff = cuffEnd - y
        const toe = splitHere ? (part.toes ? tf(x, y) : -tf(x, y)) : -Infinity
        if (toe >= rim && toe >= cuff) return 'toes'
        if (cuff >= rim) return 'cuff'
        // the rim at the toe tips is a seam of its own when the toes are separate pieces on either side
        return toesSplit && toeField(p, x, y, false) < 0 ? 'tips' : 'rim'
      }
      for (const run of tagRuns(outline, edgeOf)) {
        const len = pathLength(run.pts, false)
        if (len < 10) continue
        const mid = midpoint(run.pts)
        const n = normal(mid)
        const label = (text: string, size: number) => labels.push({ x: mid[0] - n[0] * 7, y: mid[1] - n[1] * 7, text, size })
        if (run.tag === 'toes' && palm && flip) {
          if (part.toes) label('faced edge', 6)
          else {
            label('open: hem', 6)
            for (const end of [run.pts[0], run.pts[run.pts.length - 1]]) notchAt(end)
          }
          continue
        }
        const text = run.tag === 'rim' ? LETTER.rim : run.tag === 'tips' ? LETTER.tips : run.tag === 'cuff' ? LETTER.cuff : palm ? LETTER.toesPalm : LETTER.toesBack
        if (!text) continue
        if (len > 25) label(text, 9)
        addEdge(text, part.id, len)
      }
      // notches: between the toes on the rim, at each toe's middle on the toe line, the cuff's centre
      for (const v of valleys) notchAt(v)
      if (splitHere && !(palm && flip))
        for (const t of p.toes) {
          // where the toe line crosses the toe's centre line, coming up from the palm
          for (let s = -t.r * 2; s < t.r * 2; s += 0.25) {
            const q: V2 = [t.x + t.dir[0] * s, t.y + t.dir[1] * s]
            if (tf(q[0], q[1]) < 0) {
              if (flatAt(q[0], q[1]) < 0) notchAt(q)
              break
            }
          }
        }
      if (!part.toes || parts.length === 1) notchAt([0, cuffEnd])
      // claws, at the toe tips on the back
      if (design.claws && !palm) {
        let any = false
        for (const tip of tips) {
          const c: V2 = [tip.at[0] - tip.toe.dir[0] * 5, tip.at[1] - tip.toe.dir[1] * 5]
          if (!inside(c)) continue
          const ring: Poly = []
          for (let a = 0; a <= 16; a++) ring.push([c[0] + 2.5 * Math.cos((a / 16) * Math.PI * 2), c[1] + 2.5 * Math.sin((a / 16) * Math.PI * 2)])
          guides.push(ring)
          any = true
        }
        if (any) info.push('Small circles: where the claws go')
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
        // bean flaps: a slit across the toe under the bean
        let slits = false
        for (const id of beans) {
          const t = p.toes.find((q) => q.id === id)!
          const bean = p.pads.find((q) => q.toe === id)!
          const [ux, uy] = t.dir
          const c: V2 = [t.x - ux * t.r * 0.05, t.y - uy * t.r * 0.05]
          if (!inside(c)) continue
          const half = t.r * 0.5
          guides.push([
            [c[0] - uy * half, c[1] + ux * half],
            [c[0] + uy * half, c[1] - ux * half],
          ])
          labels.push({ x: c[0] - ux * 5, y: c[1] - uy * 5, text: 'slit', size: 6 })
          slits = true
          // the bean's outer edge, where it is sewn down
          const l = padOutline(bean.f, bean.cx, bean.cy, bean.reach)
          if (l) {
            const run = tagRuns(l, (q) => (q[0] - c[0]) * ux + (q[1] - c[1]) * uy > t.r * 0.32)
              .filter((r) => r.tag)
              .sort((a, b) => b.pts.length - a.pts.length)[0]
            if (run && run.pts.length > 2) guides.push(run.pts)
          }
        }
        if (slits) info.push('Cut the slits under the flap beans; sew those beans down along their outer edge only')
      }
      if (palm && flip) info.push(part.toes ? 'The lower edge is faced with the flap facing' : 'The toe edge stays open: hem it over a strip of elastic')
      const color = part.toes ? toeCol : design.colors.fur
      pieces.push({
        id: part.id,
        name: part.name,
        material: 'Faux fur',
        color,
        quantity: 2,
        mirrored: true,
        outline,
        notches,
        labels,
        guides,
        napUp: true,
        info: [furInfo(color), ...info],
      })
      if (palm && flip && part.toes)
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
          info: ['Lining or fleece', 'Sew it to the toe flap along the lower edge, fur side to the right side, then turn it inside'],
        })
    }
  }
  makeSide(false)
  makeSide(true)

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
    const flap = !!q.toe && beans.includes(q.toe)
    const info = [`Minky: ${colorName(design.colors.pads)}`]
    if (guides.length) info.push('Sew the darts (V marks) first to cup the pad')
    if (puff >= 2) info.push('Stuff lightly with fiberfill as you sew it down')
    if (flap) info.push('A flap: sew two together, turn, and sew down along the outer edge only')
    pieces.push({
      id: q.toe ? `paw-bean-${q.toe}` : 'paw-pad',
      name: q.name,
      material: 'Minky',
      color: design.colors.pads,
      quantity: flap ? 4 : 2,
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
  seams.push({ group: 'fur', label: LETTER.rim, a: 'Back', b: 'Palm', ids: ['paw-back', 'paw-palm'], length: seamLen(LETTER.rim, 'paw-back') })
  if (LETTER.tips)
    seams.push({
      group: 'fur',
      label: LETTER.tips,
      a: split ? 'Back toes' : 'Back',
      b: flip ? 'Palm toe flap' : 'Palm toes',
      ids: [split ? 'paw-back-toes' : 'paw-back', 'paw-palm-toes'],
      length: seamLen(LETTER.tips, 'paw-palm-toes'),
    })
  if (LETTER.toesBack) seams.push({ group: 'fur', label: LETTER.toesBack, a: 'Back', b: 'Back toes', ids: ['paw-back', 'paw-back-toes'], length: seamLen(LETTER.toesBack, 'paw-back') })
  if (LETTER.toesPalm) seams.push({ group: 'fur', label: LETTER.toesPalm, a: 'Palm', b: 'Palm toes', ids: ['paw-palm', 'paw-palm-toes'], length: seamLen(LETTER.toesPalm, 'paw-palm') })
  if (LETTER.cuff) seams.push({ group: 'fur', label: LETTER.cuff, a: 'Back and palm', b: 'Cuff band', ids: ['paw-back', 'paw-cuff'], length: seamLen(LETTER.cuff, 'paw-back') + seamLen(LETTER.cuff, 'paw-palm') })

  // will the hand go in?
  const opening = 2 * (p.wristWidth - p.wristThick) + Math.PI * p.wristThick
  const needs = design.hand.width * 2.75
  if (opening < needs)
    notes.push(
      `The cuff opening (${Math.round(opening)} mm around) is tight for a ${Math.round(design.hand.width)} mm wide hand: make the paw plumper or the hand measurements a little bigger.`,
    )
  // and the fingers, without escapes?
  const tight = fingerFit(design, p).filter((f) => f.room < TIGHT_ROOM)
  if (tight.length)
    notes.push(
      `Little room for the ${tight.map((f) => f.name).join(', ').replace(/, ([^,]*)$/, ' and $1')} finger${tight.length > 1 ? 's' : ''} inside the paw: make the toes bigger or longer, or the paw plumper.`,
    )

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
function finish(d: Draft, SA: number): PatternPiece {
  const mirror = d.id.startsWith('paw-palm') || d.id === 'paw-flap-facing'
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
