import { toeName, type HandpawDesign, type Pairing, type ToeId } from './design'

/**
 * The paw's shape as a distance field, for the right paw seen from the back: x across (thumb side −x), y along the
 * hand (wrist crease 0, toes +y), z through it (back +z, palm −z), millimetres. The body is a rounded 2D outline
 * given a pill-shaped cross-section, flatter on the palm; the toes are ellipsoids blended into its top, and the pads
 * stand off the palm. The reference paw fits a hand 190 mm long and 85 mm across; other hands scale it.
 */

export type V2 = [number, number]
export type V3 = [number, number, number]

export interface Toe {
  id: ToeId
  x: number
  y: number
  /** Half-width across the toe. */
  r: number
  /** Half-length along the toe (its direction). */
  len: number
  thick: number
  /** Outward direction (the toes fan out from a point low in the palm). */
  dir: V2
}

/** A toe bean or the palm pad, in the palm plane (negative inside). */
export interface PadPart {
  name: string
  toe?: ToeId
  f: (x: number, y: number) => number
  /** Centre and a radius that holds the whole pad, to skip far-away samples. */
  cx: number
  cy: number
  reach: number
  /** A bean's oval: its long axis (along the toe) and its half-length and half-width. */
  oval?: { u: V2; ru: number; rv: number }
}

export interface PawShape {
  /** The body's width where its sides end, under the side toes (its widest). */
  bodyWidth: number
  wristWidth: number
  /** Top of the body (centre line) under the toes. */
  bodyTop: number
  /** Where the body's straight sides end and its top starts rounding in, under the side toes. */
  shoulderY: number
  thick: number
  wristThick: number
  cuffLength: number
  /** Height of the ribbing band at the cuff (0: the fur is hemmed). */
  bandHeight: number
  pairing: Pairing
  toes: Toe[]
  /** The point low in the palm the toes fan out from. */
  fan: V2
  palmPad: { x: number; y: number; w: number; h: number }
  padRaise: number
  beanRaise: number
  /** The palm pad first, then the beans in toe order. */
  pads: PadPart[]
  /** Box that holds the paw with its pads. */
  lo: V3
  hi: V3
}

/** Reference hand the base proportions are drawn for. */
export const REF_HAND = { length: 190, width: 85 }

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Smooth minimum and the blend weight toward b (0: all a, 1: all b). */
export function smin(a: number, b: number, k: number): [number, number] {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1)
  return [b * (1 - h) + a * h - k * h * (1 - h), 1 - h]
}

/** Ellipse distance (approximate: good near the curve, reasonable away from it). */
export function ellipse(x: number, y: number, rx: number, ry: number): number {
  const k0 = Math.hypot(x / rx, y / ry)
  const k1 = Math.hypot(x / (rx * rx), y / (ry * ry))
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry)
}

export function ellipsoid(x: number, y: number, z: number, rx: number, ry: number, rz: number): number {
  const k0 = Math.hypot(x / rx, y / ry, z / rz)
  const k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz))
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz)
}

/** An ellipse in the palm plane. */
export interface PadLobe {
  x: number
  y: number
  rx: number
  ry: number
}

/**
 * The palm pad's lobes, like an upside-down Mickey Mouse head: a big round lobe toward the toes and two smaller ones
 * below it, toward the wrist, spread out to the sides. Together they fill the pad's box (w across, h along the hand).
 */
export function palmPadLobes(pad: PawShape['palmPad']): PadLobe[] {
  const { x, y, w, h } = pad
  // the big lobe's bottom sits a little above the small lobes', so the edge toward the wrist dips between them
  return [
    { x, y: y + h * 0.03, rx: w * 0.31, ry: h * 0.47 },
    { x: x - w * 0.34, y: y - h * 0.24, rx: w * 0.16, ry: h * 0.26 },
    { x: x + w * 0.34, y: y - h * 0.24, rx: w * 0.16, ry: h * 0.26 },
  ]
}

/** How far the palm pad's lobes blend into each other (mm, for a pad w across). */
export const palmPadBlend = (w: number) => w * 0.05

function padParts(p: Omit<PawShape, 'pads' | 'lo' | 'hi'>, beanSize: number): PadPart[] {
  const { x: px, y: py, w, h } = p.palmPad
  const lobes = palmPadLobes(p.palmPad)
  const k = palmPadBlend(w)
  const palm: PadPart = {
    name: 'Palm pad',
    // a big lobe toward the toes, two smaller ones toward the wrist, blended
    f: (x, y) => {
      let d = Infinity
      for (const l of lobes) {
        const e = ellipse(x - l.x, y - l.y, l.rx, l.ry)
        d = d === Infinity ? e : smin(d, e, k)[0]
      }
      return d
    },
    cx: px,
    cy: py,
    reach: Math.max(w, h) * 0.75,
  }
  // the outer toes' beans sit in from the edge so they stay on the palm face
  const beans = p.toes.map((t) => ({
    t,
    cx: t.x + t.dir[0] * t.len * 0.1 - t.x * 0.1,
    cy: t.y + t.dir[1] * t.len * 0.1,
    // oval, longer along the toe
    ru: t.len * 0.72 * beanSize,
    rv: t.r * 0.62 * beanSize,
  }))
  // big beans on big toes (or a big palm pad) would run into each other: shrink a bean to keep a gap around it
  const GAP = 7
  const reachToward = (b: (typeof beans)[number], dx: number, dy: number) => {
    const l = Math.hypot(dx, dy) || 1
    const u = (dx * b.t.dir[0] + dy * b.t.dir[1]) / l
    const v = (-dx * b.t.dir[1] + dy * b.t.dir[0]) / l
    return 1 / Math.hypot(u / b.ru, v / b.rv)
  }
  const scale = beans.map(() => 1)
  for (let k = 0; k < beans.length; k++) {
    const b = beans[k]
    const toPad = palm.f(b.cx, b.cy) - GAP
    const own = reachToward(b, px - b.cx, py - b.cy)
    if (own > toPad) scale[k] = Math.min(scale[k], Math.max(0.4, toPad / own))
    const n = beans[k + 1]
    if (!n) continue
    const dist = Math.hypot(n.cx - b.cx, n.cy - b.cy) - GAP
    const both = reachToward(b, n.cx - b.cx, n.cy - b.cy) + reachToward(n, b.cx - n.cx, b.cy - n.cy)
    if (both > dist) {
      const s = Math.max(0.4, dist / both)
      scale[k] = Math.min(scale[k], s)
      scale[k + 1] = Math.min(scale[k + 1], s)
    }
  }
  // the palm pad has lobes, so its nearest point may not lie toward its centre: check the bean's whole outline
  const nearestOnOutline = (b: (typeof beans)[number], s: number, f: (x: number, y: number) => number) => {
    const [ux, uy] = b.t.dir
    let m = Infinity
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2
      const u = b.ru * s * Math.cos(a)
      const v = b.rv * s * Math.sin(a)
      m = Math.min(m, f(b.cx + u * ux - v * uy, b.cy + u * uy + v * ux))
    }
    return m
  }
  for (let k = 0; k < beans.length; k++) {
    if (nearestOnOutline(beans[k], scale[k], palm.f) >= GAP) continue
    let lo = 0.4
    let hi = scale[k]
    for (let it = 0; it < 12; it++) {
      const mid = (lo + hi) / 2
      if (nearestOnOutline(beans[k], mid, palm.f) >= GAP) lo = mid
      else hi = mid
    }
    scale[k] = lo
  }
  return [
    palm,
    ...beans.map(({ t, cx, cy, ru: ru0, rv: rv0 }, k): PadPart => {
      const [ux, uy] = t.dir
      const ru = ru0 * scale[k]
      const rv = rv0 * scale[k]
      return {
        name: `${toeName(p.pairing, t.id)} bean`,
        toe: t.id,
        f: (x, y) => {
          const u = (x - cx) * ux + (y - cy) * uy
          const v = -(x - cx) * uy + (y - cy) * ux
          return ellipse(u, v, ru, rv)
        },
        cx,
        cy,
        reach: ru * 1.1,
        oval: { u: [ux, uy], ru, rv },
      }
    }),
  ]
}

/** The paw's shape for a design. */
export function pawShape(d: HandpawDesign): PawShape {
  const sx = (d.hand.width / REF_HAND.width) * d.plump
  const sy = d.hand.length / REF_HAND.length
  const sz = d.plump * (0.6 + (0.4 * d.hand.width) / REF_HAND.width)
  const sr = Math.sqrt(sx * sy) * d.toeSize
  const pairing = d.pairing
  // the centre toe that holds two fingers is a little wider
  const wide: ToeId = pairing === 'middleRing' ? 'third' : 'second'
  // The side toes sit low at the top corners, on the ends of the body's straight sides, and nearly as big as the centre
  // ones; every toe is a little longer (along its own direction) than it is wide.
  const base: Omit<Toe, 'dir'>[] = [
    { id: 'thumb', x: -56, y: 134, r: 25, len: 30, thick: 46 },
    { id: 'second', x: pairing === 'middleRing' ? -24 : -22, y: 182, r: wide === 'second' ? 27 : 25, len: wide === 'second' ? 34 : 33, thick: wide === 'second' ? 49 : 47 },
    { id: 'third', x: pairing === 'middleRing' ? 22 : 24, y: 182, r: wide === 'third' ? 27 : 25, len: wide === 'third' ? 34 : 33, thick: wide === 'third' ? 49 : 47 },
    { id: 'fourth', x: 56, y: 135, r: 25, len: 30, thick: 46 },
  ]
  const palmPad = { x: 0, y: 111 * sy, w: 64 * sx * d.padSize, h: 37 * sy * d.padSize }
  const fanY = 60 * sy
  const toes: Toe[] = base.map((t) => {
    const side = t.id === 'thumb' || t.id === 'fourth'
    const k = side ? d.sideToes : 1
    const x0 = t.x * sx
    const y0 = t.y * sy
    const l0 = Math.hypot(x0 - palmPad.x, y0 - fanY)
    const dir: V2 = [(x0 - palmPad.x) / l0, (y0 - fanY) / l0]
    const r = t.r * sr * k
    const len0 = t.len * sr * k
    const len = len0 * d.toeLength
    // a longer toe reaches further out: its tip moves out by more than its base moves in
    const out = (len - len0) * 0.5 + (side ? (r - t.r * sr) * 0.6 : 0)
    return { id: t.id, x: x0 + dir[0] * out, y: y0 + dir[1] * out, r, len, thick: t.thick * sz * d.toeSize * Math.sqrt(k), dir }
  })
  const core = {
    bodyWidth: 148 * sx,
    wristWidth: 114 * sx,
    bodyTop: 172 * sy,
    shoulderY: 128 * sy,
    thick: 54 * sz,
    wristThick: 42 * sz,
    cuffLength: d.cuffLength,
    bandHeight: d.cuffBand ? 14 : 0,
    pairing,
    toes,
    fan: [palmPad.x, fanY] as V2,
    palmPad,
    padRaise: d.padPuff + 1,
    beanRaise: d.padPuff,
  }
  const pads = padParts(core, d.beanSize)
  let top = core.bodyTop
  let side = core.bodyWidth / 2
  for (const t of toes) {
    const [hx, hy] = toeReach(t)
    top = Math.max(top, t.y + hy * 1.05)
    side = Math.max(side, Math.abs(t.x) + hx * 1.05)
  }
  const zMax = Math.max(core.thick, ...toes.map((t) => t.thick)) / 2
  return {
    ...core,
    pads,
    lo: [-side - 8, -core.cuffLength - 4, -zMax * 1.05 - core.padRaise - 6],
    hi: [side + 8, top + 8, zMax + 6],
  }
}

/** How far a toe reaches from its centre across (x) and along (y) the paw, in the palm plane. */
export function toeReach(t: Toe): V2 {
  const [ux, uy] = t.dir
  return [Math.hypot(t.len * ux, t.r * uy), Math.hypot(t.len * uy, t.r * ux)]
}

/** Above the wrist the sides ease into a straight slant for this far (mm). */
const EASE = 30

/** Half the body's width at height y: straight up the cuff, then a straight slant out to the side toes. */
export function bodyHalfWidth(p: PawShape, y: number): number {
  const flare = (p.bodyWidth - p.wristWidth) / 2 / (p.shoulderY - EASE / 2)
  const ramp = y <= 0 ? 0 : y < EASE ? (y * y) / (2 * EASE) : y - EASE / 2
  return p.wristWidth / 2 + flare * Math.min(ramp, p.shoulderY - EASE / 2)
}

function body2D(p: PawShape, x: number, y: number): number {
  const hw = bodyHalfWidth(p, y)
  const rc = 14
  const qx = Math.abs(x) - hw + rc
  const qy = Math.max(-p.cuffLength - 30 - y, y - p.shoulderY) + rc
  const lower = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rc
  const cy = p.shoulderY - 12
  const rx = p.bodyWidth / 2
  const ry = p.bodyTop - cy
  // a true-ish distance: the body's top is wider than it is tall, and the pattern lets the flat pieces out by it
  const upper = ellipse(x, y - cy, rx, ry)
  return smin(lower, upper, 14)[0]
}

/** The nearest pad at (x, y) on the palm: its distance and which pad (-1 when none is near). */
export function nearestPad(p: PawShape, x: number, y: number): { d: number; i: number } {
  let d = Infinity
  let i = -1
  for (let k = 0; k < p.pads.length; k++) {
    const q = p.pads[k]
    // a far sample can't be inside: the distance to the reach circle is a lower bound
    const far = Math.hypot(x - q.cx, y - q.cy) - q.reach
    if (far > d) continue
    const v = q.f(x, y)
    if (v < d) {
      d = v
      i = k
    }
  }
  return { d, i }
}

export interface Sample {
  /** Distance to the surface (negative inside). */
  d: number
  /** Half the thickness here: how far the flat pattern wraps around the edge. */
  r: number
}

/** The paw's distance field. `flat` leaves the pads off (the fur pieces are cut flat under them). */
export function evalPaw(p: PawShape, x: number, y: number, z: number, flat = false): Sample {
  const zs = z < 0 ? z * 1.1 : z
  const d2 = body2D(p, x, y)
  const hw = p.bodyWidth / 2
  const r0 = ((p.wristThick + (p.thick - p.wristThick) * smoothstep(-10, 80, y)) / 2) * (1 - 0.2 * Math.min(1, (x / hw) ** 2))
  let d = Math.hypot(Math.max(d2 + r0, 0), zs) - r0
  let r = r0
  let tu = Infinity
  let tr = 0
  for (const t of p.toes) {
    const rz = t.thick / 2
    // along the toe (u) and across it (v)
    const u = (x - t.x) * t.dir[0] + (y - t.y) * t.dir[1]
    const v = -(x - t.x) * t.dir[1] + (y - t.y) * t.dir[0]
    const td = ellipsoid(v, u, zs, t.r, t.len, rz)
    if (tu === Infinity) {
      tu = td
      tr = rz
    } else {
      const [m, w] = smin(tu, td, 4)
      tu = m
      tr = tr * (1 - w) + rz * w
    }
  }
  // (a paw with no toes is its body alone)
  if (tu < Infinity) {
    const [m, w] = smin(d, tu, 16)
    d = m
    r = r * (1 - w) + tr * w
  }
  if (!flat && z < 0) {
    // puffy pads stand off the palm
    const near = nearestPad(p, x, y)
    if (near.i >= 0 && near.d < 2.5) {
      const raise = near.i === 0 ? p.padRaise : p.beanRaise
      d -= raise * smoothstep(2.5, -6, near.d) * smoothstep(0, -r * 0.8, z) ** 1.5
    }
  }
  return { d, r }
}

/** How far the toe fur reaches past each toe's outline on the palm (mm): a ring round the bean, body fur between. */
const PALM_TOE_MARGIN = 10
/** Toe fur runs at least this far in from the rim between two toes (mm), so each toe piece stays in one piece. */
const RIM_BAND = 10

/**
 * The toe fur's patch (negative inside). It runs out past the seam at the toe tips, so the toe pieces take the top
 * edge. On the back it covers the toe bumps down to about their middles; on the palm it rings the beans and stops
 * halfway between them and the palm pad, and never closer than 11 mm to the pad, so the pad sits in body fur.
 * Toward the paw's rim the palm's patch turns into the back's, so the two meet the rim at the same points and the
 * toe seams on both sides line up.
 */
export function toeField(p: PawShape, x: number, y: number, palm: boolean): number {
  let back = Infinity
  let own = Infinity
  for (let k = 0; k < p.toes.length; k++) {
    const t = p.toes[k]
    const [ux, uy] = t.dir
    // a circle shifted out along the toe: reaches half a radius below the toe's centre and well past its tip, the tip's
    // side wall included (a long toe stretches it into an oval along the toe)
    const R = 0.75 * t.r + 18
    const Ru = Math.max(R, (t.len + 0.3 * t.thick + 8 + 0.5 * t.r) / 2)
    const a = Ru - 0.5 * t.r
    const dx = x - t.x - ux * a
    const dy = y - t.y - uy * a
    const e = Ru > R ? ellipse(-dx * uy + dy * ux, dx * ux + dy * uy, R, Ru) : Math.hypot(dx, dy) - R
    back = back === Infinity ? e : smin(back, e, 16)[0]
    if (palm) {
      // a ring round the toe's bean, and the toe's top
      const q = Math.min(e, p.pads[k + 1].f(x, y) - PALM_TOE_MARGIN)
      own = own === Infinity ? q : smin(own, q, 16)[0]
    }
  }
  // Between two neighbouring toes, everything out past the line through the toes' centres is toe as well: where the toes
  // sit far apart (a wide hand with small toes) or the rim's valley between them reaches past their circles (a big,
  // plump paw), the body fur would otherwise reach the rim between them and cut the toe piece in two. On the palm too,
  // where the rings round two beans would leave a gap between them.
  const [fx, fy] = p.fan
  const ang = Math.atan2(x - fx, y - fy)
  const rho = Math.hypot(x - fx, y - fy)
  // how deep inside the outline (seen from the back), worked out only between toes
  let depth = NaN
  for (let k = 0; k + 1 < p.toes.length; k++) {
    const a = p.toes[k]
    const b = p.toes[k + 1]
    const aa = Math.atan2(a.dir[0], a.dir[1])
    const ab = Math.atan2(b.dir[0], b.dir[1])
    const t = (ang - aa) / (ab - aa)
    if (!(t >= 0 && t <= 1)) continue
    const ra = Math.hypot(a.x - fx, a.y - fy) + 0.1 * a.len
    const rb = Math.hypot(b.x - fx, b.y - fy) + 0.1 * b.len
    // and along the rim between them, however deep the valley there dips below that line
    // (the band tapers off toward each toe, which covers the rim there itself)
    const band = RIM_BAND * Math.min(1, 5 * t * (1 - t))
    if (Number.isNaN(depth)) depth = rimDepth(p, x, y, band)
    const between = Math.min(ra + (rb - ra) * t - rho, depth - band)
    back = Math.min(back, between)
    if (palm) own = Math.min(own, between + 0.1 * (a.len + b.len) / 2)
  }
  if (!palm) return back
  let bean = Infinity
  for (let k = 1; k < p.pads.length; k++) bean = Math.min(bean, p.pads[k].f(x, y))
  const pad = p.pads[0].f(x, y)
  own = Math.max(own, bean - pad - 4, 11 - pad)
  // within 14 mm of the rim (the outline seen from the back) the palm follows the back
  const w = smoothstep(-14, 0, evalPaw(p, x, y, 0, true).d)
  return own + (back - own) * w
}

/**
 * How far inside the outline (seen from the back) a point is, when that is less than `near`. In the valleys between
 * the toes the paw's field is a blend that understates the distance, several times over; dividing by its slope there
 * comes much closer.
 */
function rimDepth(p: PawShape, x: number, y: number, near: number): number {
  const d = evalPaw(p, x, y, 0, true).d
  if (-d >= near) return -d
  const e = 0.5
  const g = Math.hypot(evalPaw(p, x + e, y, 0, true).d - d, evalPaw(p, x, y + e, 0, true).d - d) / e
  return -d / Math.max(0.25, Math.min(1, g))
}

/** Where each claw sits and points: on the toe's tip, tipped a little toward the back. */
export function clawPlacements(p: PawShape): { toe: ToeId; base: V3; dir: V3 }[] {
  return p.toes.map((t) => {
    const [ux, uy] = t.dir
    const d: V3 = [ux * 0.4, uy * 0.4 + 0.65, 0.15]
    const l = Math.hypot(...d)
    return { toe: t.id, base: [t.x + ux * t.len * 0.82, t.y + uy * t.len * 0.82, 6 * (t.thick / 44)], dir: [d[0] / l, d[1] / l, d[2] / l] }
  })
}

/** Length of a claw that shows through fur of this pile (mm). */
export function clawLength(pile: number): number {
  return 14 + 0.7 * pile
}
