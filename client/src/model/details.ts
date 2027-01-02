import { cross, dot, normalize, sub, type Vec3 } from '../geometry/vec'

// Details: shape on top of the sliders' head, between the base model and the fur. A detail is a
// height along the head's normal: placed shapes (a mound, a ridge or a hollow with its own size,
// turn and height, anywhere on the head) and a sculpted height map drawn with brushes.
//
// Every detail belongs to one of two layers:
//   'base'   sculpted into the base itself: it changes the printed shell or the foam base, so the
//            fit and the foam pattern see it. It raises or carves.
//   'added'  material glued on top of the base afterwards (thin foam, clay): the base stays plain
//            under it, and the fur goes over it. It only raises.
// The base surface is the head plus the 'base' layer; the fur surface is that plus 'added'.

export type DetailLayer = 'base' | 'added'

/** A placed shape. */
export interface DetailShape {
  id: string
  name: string
  layer: DetailLayer
  /** Its middle on the head: the angle round the head (u) and the place along it (v). */
  u: number
  v: number
  /** Half its length and half its width (mm), and the turn of its length (radians; 0 = round the head). */
  length: number
  width: number
  angle: number
  /** Height at its middle (mm); negative carves (base layer only). */
  height: number
  /** 0 = a soft mound, 1 = a flat top with steep sides. */
  sharp: number
  /** Also on the other side of the head. */
  mirror: boolean
}

/** A sculpted height map over the head: heights (tenths of a millimetre) at SCULPT_NU x SCULPT_NV nodes. */
export type SculptMap = number[]

export interface Details {
  shapes: DetailShape[]
  /** The brushes' height maps, one per layer (absent = untouched). */
  sculpt: Partial<Record<DetailLayer, SculptMap>>
}

/** Nodes of a sculpt map round the head (u, wrapping) and along it (v, 0 to 1). */
export const SCULPT_NU = 128
export const SCULPT_NV = 96
/** Limits (mm) of a detail's height: what still makes a buildable base. */
export const DETAIL_MIN = -25
export const DETAIL_MAX = 45

export const SHAPE_LIMITS = { length: [6, 140], width: [6, 140], height: [DETAIL_MIN, DETAIL_MAX] } as const

export function emptyDetails(): Details {
  return { shapes: [], sculpt: {} }
}

/** Whether a design has any detail at all (on a layer, when given). */
export function hasDetails(d: Details | undefined, layer?: DetailLayer): boolean {
  if (!d) return false
  const shapes = d.shapes.some((s) => (!layer || s.layer === layer) && s.height !== 0)
  const maps = (['base', 'added'] as const).some((l) => (!layer || l === layer) && !!d.sculpt[l]?.some((h) => h !== 0))
  return shapes || maps
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))
const num = (v: unknown, fallback: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : fallback)

/** The details of a saved design, or undefined when it has none. */
export function sanitizeDetails(input: unknown): Details | undefined {
  if (!input || typeof input !== 'object') return undefined
  const src = input as Record<string, unknown>
  const shapes: DetailShape[] = []
  if (Array.isArray(src.shapes)) {
    for (const raw of src.shapes.slice(0, 60)) {
      if (!raw || typeof raw !== 'object') continue
      const r = raw as Record<string, unknown>
      const layer: DetailLayer = r.layer === 'added' ? 'added' : 'base'
      shapes.push({
        id: typeof r.id === 'string' && r.id ? r.id.slice(0, 40) : `d${shapes.length + 1}`,
        name: typeof r.name === 'string' && r.name.trim() ? r.name.slice(0, 40) : 'Detail',
        layer,
        u: num(r.u, 0, -Math.PI, Math.PI),
        v: num(r.v, 0.3, 0, 1),
        length: num(r.length, 30, SHAPE_LIMITS.length[0], SHAPE_LIMITS.length[1]),
        width: num(r.width, 20, SHAPE_LIMITS.width[0], SHAPE_LIMITS.width[1]),
        angle: num(r.angle, 0, -Math.PI, Math.PI),
        height: num(r.height, 6, layer === 'added' ? 0 : DETAIL_MIN, DETAIL_MAX),
        sharp: num(r.sharp, 0.2, 0, 1),
        // Details are the same on both sides of the head for now (the base is built as two mirrored halves).
        mirror: true,
      })
    }
  }
  const sculpt: Details['sculpt'] = {}
  const maps = src.sculpt && typeof src.sculpt === 'object' ? (src.sculpt as Record<string, unknown>) : {}
  for (const layer of ['base', 'added'] as const) {
    const m = maps[layer]
    if (!Array.isArray(m) || m.length !== SCULPT_NU * SCULPT_NV) continue
    const lo = (layer === 'added' ? 0 : DETAIL_MIN) * 10
    const out = m.map((h) => Math.round(num(h, 0, lo, DETAIL_MAX * 10)))
    if (out.some((h) => h !== 0)) sculpt[layer] = out
  }
  return shapes.length || sculpt.base || sculpt.added ? { shapes, sculpt } : undefined
}

/** The plain head a detail field is built on: its surface without any details, by (u, v). */
export interface PlainSurface {
  at(u: number, v: number): Vec3
}

/** A placed shape's frame on the plain head: its middle, the normal there, and its two axes. */
export interface ShapeFrame {
  c: Vec3
  n: Vec3
  t1: Vec3
  t2: Vec3
}

export function shapeFrame(surface: PlainSurface, s: Pick<DetailShape, 'u' | 'v' | 'angle'>): ShapeFrame {
  const v = clamp(s.v, 0.004, 0.996)
  const c = surface.at(s.u, v)
  const ft = sub(surface.at(s.u + 0.01, v), c)
  // The outward normal: (round the head) x (towards the back), as the head's own normal is built.
  const fv = sub(surface.at(s.u, v + 0.002), surface.at(s.u, v - 0.002))
  const n = normalize(cross(ft, fv), [0, 1, 0])
  const e1 = normalize(sub(ft, [n[0] * dot(ft, n), n[1] * dot(ft, n), n[2] * dot(ft, n)]), [1, 0, 0])
  const e2 = cross(n, e1)
  const ca = Math.cos(s.angle)
  const sa = Math.sin(s.angle)
  return {
    c,
    n,
    t1: [ca * e1[0] + sa * e2[0], ca * e1[1] + sa * e2[1], ca * e1[2] + sa * e2[2]],
    t2: [-sa * e1[0] + ca * e2[0], -sa * e1[1] + ca * e2[1], -sa * e1[2] + ca * e2[2]],
  }
}

/** A shape's profile: 1 at the middle, 0 at its edge (r = 1); `sharp` flattens the top and steepens the sides. */
export function shapeProfile(r: number, sharp: number): number {
  if (r >= 1) return 0
  const e0 = 0.8 * sharp
  if (r <= e0) return 1
  const t = (r - e0) / (1 - e0)
  const q = 1 - t * t
  return q * q
}

/** The height (mm) of one placed shape at a point of the plain head. */
function shapeHeight(s: DetailShape, f: ShapeFrame, b: Vec3): number {
  // The other side of the head sees the same shape through the mirror: a shape on the middle line
  // is its own mirror image there (a ridge turned on the forehead makes a chevron).
  const x = s.mirror ? (f.c[0] < 0 ? -Math.abs(b[0]) : Math.abs(b[0])) : b[0]
  const d: Vec3 = [x - f.c[0], b[1] - f.c[1], b[2] - f.c[2]]
  const a = dot(d, f.t1) / s.length
  const w = dot(d, f.t2) / s.width
  const r = Math.hypot(a, w)
  if (r >= 1) return 0
  // Only the surface near the shape's own: not the far side of a thin part (an ear of the snout).
  const reach = 0.8 * Math.max(s.length, s.width) + 12
  const depth = Math.abs(dot(d, f.n)) / reach
  if (depth >= 1) return 0
  const fade = depth < 0.6 ? 1 : 1 - ((depth - 0.6) / 0.4) ** 2
  return s.height * shapeProfile(r, s.sharp) * fade
}

/**
 * Where on the head a point of a shape is: the (u, v) whose place on the plain head lies at
 * (x, y) mm along the shape's two axes from its middle. u is not wrapped, so a run of points
 * stays a line round the back of the head.
 */
export function shapePoint(surface: PlainSurface, f: ShapeFrame, s: Pick<DetailShape, 'u' | 'v'>, x: number, y: number): [number, number] {
  let u = s.u
  let v = clamp(s.v, 0.004, 0.996)
  // Walked out from the middle in a few steps, each settled with two Newton steps: the head curves away under a large shape.
  const STEPS = 4
  for (let step = 1; step <= STEPS; step++) {
    const gx = (x * step) / STEPS
    const gy = (y * step) / STEPS
    for (let it = 0; it < 2; it++) {
      const p = surface.at(u, v)
      const d = sub(p, f.c)
      const rx = gx - dot(d, f.t1)
      const ry = gy - dot(d, f.t2)
      const dv = v > 0.99 ? -0.002 : 0.002
      const pu = sub(surface.at(u + 0.004, v), p)
      const pv = sub(surface.at(u, v + dv), p)
      const a = dot(pu, f.t1) / 0.004
      const b = dot(pv, f.t1) / dv
      const c = dot(pu, f.t2) / 0.004
      const e = dot(pv, f.t2) / dv
      const det = a * e - b * c
      if (Math.abs(det) < 1e-6) break
      u += clamp((rx * e - b * ry) / det, -0.5, 0.5)
      v = clamp(v + clamp((a * ry - rx * c) / det, -0.1, 0.1), 0.002, 0.998)
    }
  }
  return [u, v]
}

/** A shape's outline on the head: (u, v) points round its edge (`scale` 1), or round a share of its size. */
export function shapeOutline(surface: PlainSurface, s: DetailShape, n = 48, scale = 1): [number, number][] {
  const f = shapeFrame(surface, s)
  const out: [number, number][] = []
  for (let k = 0; k < n; k++) {
    const phi = (2 * Math.PI * k) / n
    out.push(shapePoint(surface, f, s, Math.cos(phi) * s.length * scale, Math.sin(phi) * s.width * scale))
  }
  return out
}

/** A sculpt map's height (mm) at (u, v): bilinear between its nodes, wrapping round the head. */
export function sculptAt(map: ArrayLike<number>, u: number, v: number): number {
  const fu = ((u + Math.PI) / (2 * Math.PI)) * SCULPT_NU
  const fv = clamp(v, 0, 1) * (SCULPT_NV - 1)
  const i0 = Math.floor(fu)
  const j0 = Math.min(SCULPT_NV - 2, Math.floor(fv))
  const a = fu - i0
  const bb = fv - j0
  const i = ((i0 % SCULPT_NU) + SCULPT_NU) % SCULPT_NU
  const i1 = (i + 1) % SCULPT_NU
  const r0 = j0 * SCULPT_NU
  const r1 = r0 + SCULPT_NU
  return ((map[r0 + i] * (1 - a) + map[r0 + i1] * a) * (1 - bb) + (map[r1 + i] * (1 - a) + map[r1 + i1] * a) * bb) / 10
}

/** The height (mm) along the normal at a point of the plain head (`b`, at (u, v)). */
export type DetailField = (b: Vec3, u: number, v: number) => number

/**
 * The height of a design's details over the plain head: the base layer alone (`'base'`: the
 * surface of the base itself), the added layer alone, or both (`'all'`: the surface under the
 * fur). Null when that has no detail.
 */
export function detailField(surface: PlainSurface, details: Details | undefined, which: DetailLayer | 'all'): DetailField | null {
  if (!details) return null
  const layers: DetailLayer[] = which === 'all' ? ['base', 'added'] : [which]
  const shapes = details.shapes.filter((s) => layers.includes(s.layer) && s.height !== 0).map((s) => ({ s, f: shapeFrame(surface, s) }))
  const maps = layers.map((l) => details.sculpt[l]).filter((m): m is SculptMap => !!m && m.some((h) => h !== 0))
  if (!shapes.length && !maps.length) return null
  return (b, u, v) => {
    let h = 0
    for (const { s, f } of shapes) h += shapeHeight(s, f, b)
    for (const m of maps) h += sculptAt(m, u, v)
    return clamp(h, DETAIL_MIN, DETAIL_MAX + 20)
  }
}

let nextId = 1
export function newDetailId(taken: Iterable<string>): string {
  const used = new Set(taken)
  let id = `d${nextId++}`
  while (used.has(id)) id = `d${nextId++}`
  return id
}

/** The shapes offered to place: a name and a starting size. */
export const SHAPE_PRESETS: { id: string; label: string; shape: Pick<DetailShape, 'length' | 'width' | 'height' | 'sharp' | 'angle'> }[] = [
  { id: 'bump', label: 'Bump', shape: { length: 26, width: 26, height: 8, sharp: 0.1, angle: 0 } },
  { id: 'ridge', label: 'Ridge', shape: { length: 48, width: 14, height: 7, sharp: 0.2, angle: 0 } },
  { id: 'pad', label: 'Pad', shape: { length: 38, width: 30, height: 6, sharp: 0.7, angle: 0 } },
  { id: 'hollow', label: 'Hollow', shape: { length: 30, width: 22, height: -6, sharp: 0.1, angle: 0 } },
]
