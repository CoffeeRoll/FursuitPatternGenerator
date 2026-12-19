import { EAR_MODEL_KEYS, EarModel } from './earModel'
import type { HeadParams } from './params'

/**
 * The front of an ear, split into zones: a border of the back fur that wraps round the edge onto
 * the front (the wrap band, or rim), the smaller inner ear inside it, and an optional ear fluff
 * tuft growing from the lower part of the inner ear.
 *
 * Everything is in the ear's own (w, s) frame (see EarModel): w runs across the ear from −1 (the
 * edge nearer the middle of the head) to +1 (the outer edge), s from 0 at the base to 1 at the
 * tip. The band's width is measured in mm from the nearest point of the ear's edge (up the sides
 * and round the top), so the back fur curls round a round top as it does round the sides; it
 * changes linearly from `earWrap` at the base to `earWrapTip` at the tip, and the inner ear ends
 * where the bands from the two sides and over the top meet. The 3D view, the pattern, picking and
 * the 2D editor all use these zones.
 */

/** On the lower part of the ear (s ≤ this), the inner ear keeps at least … */
const KEEP_UP_TO = 0.5
/** … this share of the front's width: narrower bands on small ears (Nubs) instead of no inner ear. */
const KEEP_SHARE = 0.3
/** Samples across the front when measuring along it. */
const NW = 48
/** Rows up the ear when looking for the top of the inner ear. */
const NS = 200
/** Points up each side of the ear's edge when measuring the distance to it. */
const NE = 160
/** Points across the top row (s = 1), also part of the edge. */
const NT = 16

export interface EarWrap {
  /** Whether there is a band at all; with none the inner ear is the whole front, as before. */
  wrapped: boolean
  /** Band widths in use at the base and at the tip (mm), after narrowing on small ears. */
  base: number
  tip: number
  /** The widths asked for were narrowed so the ear keeps an inner ear. */
  narrowed: boolean
  /** Top of the inner ear (fraction of the ear's height); 1 with no band. */
  top: number
  /** The inner ear's edges (w) at height s; below the base as at the base, above the top both at the meeting point. */
  span(s: number): [number, number]
}

/** One strip of the front between two curves w = from(s) … to(s), for s0 ≤ s ≤ s1. */
export interface FrontStrip {
  zone: 'rim' | 'inner'
  s0: number
  s1: number
  from: (s: number) => number
  to: (s: number) => number
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

const FULL: [number, number] = [-1, 1]

const NO_BAND: EarWrap = { wrapped: false, base: 0, tip: 0, narrowed: false, top: 1, span: () => FULL }

/**
 * The last few results, by the ear's shape and the two widths: the ear editor, the style
 * thumbnails, the 3D ears (both of them when they match) and the pattern ask for the same zones
 * over and over, and edits that do not touch the ears' shape or the band find them here.
 */
const recent = new Map<string, EarWrap>()
const RECENT_MAX = 16

/** The wrap band and inner ear of an ear with these (one side's) parameters. */
export function earWrap(p: HeadParams): EarWrap {
  const askBase = Math.max(0, p.earWrap ?? 0)
  const askTip = Math.max(0, p.earWrapTip ?? 0)
  if (askBase <= 0 && askTip <= 0) return NO_BAND
  const key = JSON.stringify([askBase, askTip, ...EAR_MODEL_KEYS.map((k) => p[k])])
  let wrap = recent.get(key)
  if (wrap) recent.delete(key)
  else wrap = bandZones(p, askBase, askTip)
  recent.set(key, wrap)
  if (recent.size > RECENT_MAX) recent.delete(recent.keys().next().value!)
  return wrap
}

function bandZones(p: HeadParams, askBase: number, askTip: number): EarWrap {
  // The unfitted ear: the zones must not depend on where the ear sits on the head, so the 3D ear,
  // the pattern and the flat drawings agree.
  const ear = new EarModel(p)
  // Unfitted, a point at height s sits H·s above the base, so an edge point further up or down
  // than a distance d cannot be nearer than d.
  const H = Math.max(1e-6, ear.H)
  // The edge of the front: both sides from the base up (round the top to the tip), then the top row.
  const edge = new Float64Array(6 * (NE + 1) + 3 * (NT - 1))
  for (let j = 0; j <= NE; j++) {
    edge.set(ear.inner(-1, j / NE), 6 * j)
    edge.set(ear.inner(1, j / NE), 6 * j + 3)
  }
  for (let k = 1; k < NT; k++) edge.set(ear.inner(-1 + (2 * k) / NT, 1), 6 * (NE + 1) + 3 * (k - 1))
  /**
   * Distance from the point (x, y, z) at height s to the nearest point of the edge, looking no
   * further up or down than `reach`; it stops as soon as it finds an edge point nearer than `stop`.
   */
  const edgeDist = (x: number, y: number, z: number, s: number, reach: number, stop: number): number => {
    const j0 = Math.max(0, Math.floor((s - reach / H) * NE))
    const j1 = Math.min(NE, Math.ceil((s + reach / H) * NE))
    const end = j1 >= NE ? edge.length : 6 * j1 + 6
    const stop2 = stop * stop
    let m = Infinity
    for (let o = 6 * j0; o < end; o += 3) {
      const dx = edge[o] - x
      const dy = edge[o + 1] - y
      const dz = edge[o + 2] - z
      const d = dx * dx + dy * dy + dz * dz
      if (d < m) {
        m = d
        if (m < stop2) break
      }
    }
    return Math.sqrt(m)
  }
  interface Row {
    /** Distance along the front from the inner edge (w = −1) to each of NW + 1 points across it. */
    L: Float64Array
    /** Those points. */
    P: Float64Array
    span?: [number, number]
  }
  const rows = new Map<number, Row>()
  const row = (s: number): Row => {
    const key = clamp(s, 0, 1)
    let R = rows.get(key)
    if (R) return R
    const L = new Float64Array(NW + 1)
    const P = new Float64Array(3 * (NW + 1))
    let prev = ear.inner(-1, key)
    P.set(prev, 0)
    for (let i = 1; i <= NW; i++) {
      const q = ear.inner(-1 + (2 * i) / NW, key)
      L[i] = L[i - 1] + Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2])
      P.set(q, 3 * i)
      prev = q
    }
    if (rows.size > 4096) rows.clear()
    R = { L, P }
    rows.set(key, R)
    return R
  }
  // Narrow both widths together where the bands would leave too little inner ear on the lower ear.
  let k = 1
  for (let j = 0; j <= NS * KEEP_UP_TO; j++) {
    const s = j / NS
    const b = lerp(askBase, askTip, s)
    if (b > 0) k = Math.min(k, ((1 - KEEP_SHARE) * row(s).L[NW]) / (2 * b))
  }
  const base = askBase * k
  const tip = askTip * k
  const band = (s: number) => lerp(base, tip, clamp(s, 0, 1))
  /** Distance from the edge of point i of row R (at height s), exact up to a little over b. */
  const dist = (R: Row, s: number, i: number, b: number, stop = 0) =>
    edgeDist(R.P[3 * i], R.P[3 * i + 1], R.P[3 * i + 2], s, 1.25 * b + 1, stop)
  /** Whether point i of row R is in the inner ear: at least the band's width b from the edge. */
  const inside = (R: Row, s: number, i: number, b: number) => dist(R, s, i, b, b) >= b
  /** Whether the row at height s has any inner ear (looking from its middle outwards). */
  const hasInner = (s: number) => {
    const R = row(s)
    const b = band(s)
    for (let j = 0; j <= NW / 2; j++) {
      if (inside(R, s, NW / 2 + j, b) || (j > 0 && inside(R, s, NW / 2 - j, b))) return true
    }
    return false
  }
  /** w at which the distance from the inner edge along row L is d. */
  const at = (L: Float64Array, d: number) => {
    if (d <= 0) return -1
    if (d >= L[NW]) return 1
    let i = 1
    while (i < NW && L[i] < d) i++
    const t = (d - L[i - 1]) / (L[i] - L[i - 1] || 1)
    return -1 + (2 * (i - 1 + t)) / NW
  }
  /** w between row points i (outside) and j (inside) where the distance from the edge reaches b. */
  const cross = (R: Row, s: number, i: number, j: number, b: number) => {
    const di = dist(R, s, i, b)
    const dj = dist(R, s, j, b)
    const t = clamp((b - di) / (dj - di || 1), 0, 1)
    return -1 + (2 * (i + (j - i) * t)) / NW
  }
  /** The inner ear across the row at height s: from the first to the last point a band's width from the edge. */
  const spanAt = (s: number): [number, number] => {
    const R = row(s)
    if (R.span) return R.span
    const b = band(s)
    let i = 0
    while (i <= NW && !inside(R, s, i, b)) i++
    if (i > NW) {
      const m = at(R.L, R.L[NW] / 2)
      R.span = [m, m]
      return R.span
    }
    let j = NW
    while (j > i && !inside(R, s, j, b)) j--
    R.span = [i > 0 ? cross(R, s, i - 1, i, b) : -1, j < NW ? cross(R, s, j + 1, j, b) : 1]
    return R.span
  }
  // The top of the inner ear: the first height where no point of the front is a band's width from
  // the edge, i.e. where the bands from the sides and over the top meet.
  let top = 1
  for (let j = 1; j <= NS; j++) {
    if (hasInner(j / NS)) continue
    let lo = (j - 1) / NS
    let hi = j / NS
    for (let it = 0; it < 30; it++) {
      const mid = (lo + hi) / 2
      if (hasInner(mid)) lo = mid
      else hi = mid
    }
    top = lo
    break
  }
  const tipSpan = spanAt(top)
  const apex = (tipSpan[0] + tipSpan[1]) / 2
  const span = (sIn: number): [number, number] => {
    const s = clamp(sIn, 0, top)
    if (s >= top) return [apex, apex]
    return spanAt(s)
  }
  return { wrapped: true, base, tip, narrowed: k < 1 - 1e-9, top, span }
}

/** The zones of the front between heights sLo and sHi, as strips to mesh or test against. */
export function frontStrips(wrap: EarWrap, sLo: number, sHi: number): FrontStrip[] {
  if (sHi - sLo <= 0) return []
  if (!wrap.wrapped) return [{ zone: 'inner', s0: sLo, s1: sHi, from: () => -1, to: () => 1 }]
  const out: FrontStrip[] = []
  const m = Math.min(sHi, wrap.top)
  if (m > sLo) {
    out.push({ zone: 'rim', s0: sLo, s1: m, from: () => -1, to: (s) => wrap.span(s)[0] })
    out.push({ zone: 'inner', s0: sLo, s1: m, from: (s) => wrap.span(s)[0], to: (s) => wrap.span(s)[1] })
    out.push({ zone: 'rim', s0: sLo, s1: m, from: (s) => wrap.span(s)[1], to: () => 1 })
  }
  const a = Math.max(sLo, wrap.top)
  if (sHi > a) out.push({ zone: 'rim', s0: a, s1: sHi, from: () => -1, to: () => 1 })
  return out
}

/** Which zone of the front the point (w, s) is in. */
export function frontZone(wrap: EarWrap, w: number, s: number): 'rim' | 'inner' {
  if (!wrap.wrapped) return 'inner'
  if (s >= wrap.top) return 'rim'
  const [l, r] = wrap.span(s)
  return w >= l && w <= r ? 'inner' : 'rim'
}

/** The least height (fraction of the ear's) of inner ear above a tip marking's start for it to take the tip colour there. */
const INNER_TIP_MIN = 0.03

/**
 * With a wrap band and a tip marking that covers the inner ear too ("Inner too"), whether the inner
 * ear reaches far enough above the marking's start to take the tip colour there; a sliver below
 * INNER_TIP_MIN stays the inner ear's colour (no tiny extra piece).
 */
export function innerTipSplits(wrap: EarWrap, tipStart: number): boolean {
  return wrap.top > tipStart + INNER_TIP_MIN
}

/** Heights from s0 to s1, closer together toward s1 (where the inner ear's edges turn in to meet). */
function heights(s0: number, s1: number, n: number): number[] {
  const out: number[] = []
  for (let k = 0; k <= n; k++) out.push(s0 + (s1 - s0) * (1 - (1 - k / n) ** 2))
  return out
}

/**
 * The inner ear between heights s0 and s1 (clipped to its top) as a closed, counter-clockwise ring
 * in (w, s); null when there is none there.
 */
export function insetRing(wrap: EarWrap, s0: number, s1: number, n = 48): [number, number][] | null {
  const hi = Math.min(s1, wrap.top)
  if (hi - s0 < 1e-4) return null
  const hs = heights(s0, hi, n)
  const right: [number, number][] = hs.map((s) => [wrap.span(s)[1], s])
  const left: [number, number][] = hs.map((s) => [wrap.span(s)[0], s])
  const ring: [number, number][] = [left[0], ...right]
  // A flat top where the ring is clipped below the inner ear's top; a point where the bands meet.
  if (hi < wrap.top) ring.push(left[left.length - 1])
  ring.push(...left.slice(1, -1).reverse(), left[0])
  return ring
}

// ---------------------------------------------------------------- ear fluff tuft

/** An optional long-fur tuft growing from the lower part of each inner ear and spilling forward over it. */
export interface EarFluff {
  enabled: boolean
  /** Fur colour of the tuft. */
  color: string
  /** Pile length of the tuft (mm). */
  pile: number
  /** How far up the inner ear the tuft reaches (fraction of the inner ear's height). */
  size: number
}

export const EAR_FLUFF_LIMITS = {
  pile: { min: 15, max: 150, step: 1 },
  size: { min: 0.2, max: 1, step: 0.05 },
} as const

export function defaultEarFluff(): EarFluff {
  return { enabled: false, color: '#f3ede4', pile: 40, size: 0.3 }
}

export function sanitizeEarFluff(input: unknown): EarFluff {
  const d = defaultEarFluff()
  const o = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const num = (v: unknown, lim: { min: number; max: number }, def: number) =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(v, lim.min, lim.max) : def
  return {
    enabled: o.enabled === true,
    color: typeof o.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.color) ? o.color.toLowerCase() : d.color,
    pile: num(o.pile, EAR_FLUFF_LIMITS.pile, d.pile),
    size: num(o.size, EAR_FLUFF_LIMITS.size, d.size),
  }
}

/** Top of the tuft (s): its share of the inner ear's height. */
export function fluffTop(wrap: EarWrap, fluff: EarFluff): number {
  return clamp(fluff.size, 0, 1) * wrap.top
}

/**
 * The tuft's edges (w) at height s: as wide as the inner ear at the base, rounding in to a point at
 * its top on the inner ear's centre line.
 */
export function fluffSpan(wrap: EarWrap, fluff: EarFluff, s: number): [number, number] {
  const top = fluffTop(wrap, fluff)
  const [l, r] = wrap.span(s)
  const c = (l + r) / 2
  const h = ((r - l) / 2) * Math.sqrt(Math.max(0, 1 - (clamp(s, 0, top) / top) ** 2))
  return [c - h, c + h]
}

/** The tuft from height s0 up to its top as a closed, counter-clockwise ring in (w, s). */
export function fluffRing(wrap: EarWrap, fluff: EarFluff, s0: number, n = 40): [number, number][] | null {
  const top = fluffTop(wrap, fluff)
  if (top - s0 < 1e-3) return null
  const hs = heights(s0, top, n)
  const right: [number, number][] = hs.map((s) => [fluffSpan(wrap, fluff, s)[1], s])
  const left: [number, number][] = hs.map((s) => [fluffSpan(wrap, fluff, s)[0], s])
  return [left[0], ...right, ...left.slice(1, -1).reverse(), left[0]]
}

// ---------------------------------------------------------------- flat drawings

/** A point (w, s) of the front in the flat outline's frame (mm; see EarModel.outline). */
export function flatPoint(ear: EarModel, w: number, s: number): [number, number] {
  const e = ear.edges(s)
  return [e.x0 + (w < 0 ? e.inner : e.outer) * w, ear.H * s]
}

/** The whole front between heights s0 and s1, edge to edge, as a closed, counter-clockwise ring in (w, s). */
export function frontRing(s0: number, s1: number, n = 64): [number, number][] {
  const hs: number[] = []
  for (let k = 0; k <= n; k++) hs.push(s0 + ((s1 - s0) * k) / n)
  return [...hs.map((s): [number, number] => [1, s]), ...hs.reverse().map((s): [number, number] => [-1, s])]
}

/** A coloured shape of an ear's front drawn flat: a closed ring in the flat outline's frame (mm). */
export interface FlatLayer {
  zone: 'back' | 'tip' | 'inner' | 'fluff'
  color: string
  ring: [number, number][]
}

/** What colours the front of one ear (as in buildEarParts). */
export interface FrontLook {
  back: string
  inner: string
  /** The ear-tip marking: its colour, where it starts (s), and whether it covers the inner ear too ("Inner too"). */
  tip?: { color: string; start: number; inner: boolean } | null
  fluff?: EarFluff | null
}

/**
 * The front of an ear drawn flat as the 3D ear shows it, for the ear shape editor and the ear style
 * thumbnails: layers back to front, each covering the ones before it. The back fur (what shows of it
 * is the border), the tip marking above its start (on the border), the inner ear (the whole front
 * with no band), the inner ear's tip with "Inner too", and the ear fluff tuft.
 */
export function flatFrontLayers(ear: EarModel, wrap: EarWrap, look: FrontLook): FlatLayer[] {
  // Plenty of points so a notch keeps its point.
  const n = ear.p.earNotch ? 160 : 64
  const flat = (ring: [number, number][]) => ring.map(([w, s]) => flatPoint(ear, w, s))
  const layers: FlatLayer[] = [{ zone: 'back', color: look.back, ring: flat(frontRing(0, 1, n)) }]
  const tip = look.tip && look.tip.start < 1 ? look.tip : null
  if (tip && wrap.wrapped) layers.push({ zone: 'tip', color: tip.color, ring: flat(frontRing(tip.start, 1, n)) })
  const inner = wrap.wrapped ? insetRing(wrap, 0, 1, n) : frontRing(0, 1, n)
  if (inner) layers.push({ zone: 'inner', color: look.inner, ring: flat(inner) })
  if (tip?.inner) {
    const ring = !wrap.wrapped ? frontRing(tip.start, 1, n) : innerTipSplits(wrap, tip.start) ? insetRing(wrap, tip.start, 1, n) : null
    if (ring) layers.push({ zone: 'tip', color: tip.color, ring: flat(ring) })
  }
  const fluff = look.fluff?.enabled ? fluffRing(wrap, look.fluff, 0) : null
  if (fluff && look.fluff) layers.push({ zone: 'fluff', color: look.fluff.color, ring: flat(fluff) })
  return layers
}
