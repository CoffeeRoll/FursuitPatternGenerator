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
  r: number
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
}

export interface PawShape {
  bodyWidth: number
  wristWidth: number
  /** Top of the body (centre line) under the toes. */
  bodyTop: number
  /** Where the body's top starts rounding in. */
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

function ellipsoid(x: number, y: number, z: number, rx: number, ry: number, rz: number): number {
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
    cx: t.x + t.dir[0] * t.r * 0.12 - t.x * 0.1,
    cy: t.y + t.dir[1] * t.r * 0.12,
    ru: t.r * 0.84 * beanSize,
    rv: t.r * 0.68 * beanSize,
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
  const base: Omit<Toe, 'dir'>[] = [
    { id: 'thumb', x: -54, y: 146, r: 22, thick: 44 },
    { id: 'second', x: pairing === 'middleRing' ? -26 : -24, y: 181, r: wide === 'second' ? 28 : 26, thick: wide === 'second' ? 49 : 47 },
    { id: 'third', x: pairing === 'middleRing' ? 24 : 26, y: 181, r: wide === 'third' ? 28 : 26, thick: wide === 'third' ? 49 : 47 },
    { id: 'fourth', x: 54, y: 147, r: 22, thick: 44 },
  ]
  const palmPad = { x: 0, y: 111 * sy, w: 64 * sx * d.padSize, h: 37 * sy * d.padSize }
  const fanY = 60 * sy
  const toes: Toe[] = base.map((t) => {
    const x = t.x * sx
    const y = t.y * sy
    const l = Math.hypot(x - palmPad.x, y - fanY)
    return { id: t.id, x, y, r: t.r * sr, thick: t.thick * sz * d.toeSize, dir: [(x - palmPad.x) / l, (y - fanY) / l] }
  })
  const core = {
    bodyWidth: 134 * sx,
    wristWidth: 100 * sx,
    bodyTop: 176 * sy,
    shoulderY: 108 * sy,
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
    top = Math.max(top, t.y + t.r * 1.1)
    side = Math.max(side, Math.abs(t.x) + t.r * 1.1)
  }
  const zMax = Math.max(core.thick, ...toes.map((t) => t.thick)) / 2
  return {
    ...core,
    pads,
    lo: [-side - 8, -core.cuffLength - 4, -zMax * 1.05 - core.padRaise - 6],
    hi: [side + 8, top + 8, zMax + 6],
  }
}

function body2D(p: PawShape, x: number, y: number): number {
  const t = smoothstep(-5, p.shoulderY, y)
  const hw = p.wristWidth / 2 + (p.bodyWidth / 2 - p.wristWidth / 2) * t
  const rc = 14
  const qx = Math.abs(x) - hw + rc
  const qy = Math.max(-p.cuffLength - 30 - y, y - p.shoulderY) + rc
  const lower = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rc
  const cy = p.shoulderY - 12
  const rx = p.bodyWidth / 2
  const ry = p.bodyTop - cy
  const upper = (Math.hypot(x / rx, (y - cy) / ry) - 1) * Math.min(rx, ry)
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
    const td = ellipsoid(x - t.x, y - t.y, zs, t.r, t.r * 1.06, rz)
    if (tu === Infinity) {
      tu = td
      tr = rz
    } else {
      const [m, w] = smin(tu, td, 4)
      tu = m
      tr = tr * (1 - w) + rz * w
    }
  }
  const [m, w] = smin(d, tu, 16)
  d = m
  r = r * (1 - w) + tr * w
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
  for (const t of p.toes) {
    const [ux, uy] = t.dir
    // a circle shifted out along the toe: reaches half a radius below the toe's centre and well past its tip
    const R = 0.75 * t.r + 18
    const a = 0.25 * t.r + 18
    const e = Math.hypot(x - t.x - ux * a, y - t.y - uy * a) - R
    back = back === Infinity ? e : smin(back, e, 16)[0]
    if (palm) {
      const q = Math.min(e, ellipse(x - t.x, y - t.y, t.r, t.r * 1.06) - 16)
      own = own === Infinity ? q : smin(own, q, 16)[0]
    }
  }
  // Between two neighbouring toes, everything out past the line through the toes' centres is toe as well: where the toes
  // sit far apart (a wide hand with small toes) or the rim's valley between them reaches past their circles (a big,
  // plump paw), the body fur would otherwise reach the rim between them and cut the toe piece in two.
  const [fx, fy] = p.fan
  const ang = Math.atan2(x - fx, y - fy)
  const rho = Math.hypot(x - fx, y - fy)
  for (let k = 0; k + 1 < p.toes.length; k++) {
    const a = p.toes[k]
    const b = p.toes[k + 1]
    const aa = Math.atan2(a.dir[0], a.dir[1])
    const ab = Math.atan2(b.dir[0], b.dir[1])
    const t = (ang - aa) / (ab - aa)
    if (!(t >= 0 && t <= 1)) continue
    const ra = Math.hypot(a.x - fx, a.y - fy) + 0.1 * a.r
    const rb = Math.hypot(b.x - fx, b.y - fy) + 0.1 * b.r
    back = Math.min(back, ra + (rb - ra) * t - rho)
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

/** Where each claw sits and points: on the toe's tip, tipped a little toward the back. */
export function clawPlacements(p: PawShape): { toe: ToeId; base: V3; dir: V3 }[] {
  return p.toes.map((t) => {
    const [ux, uy] = t.dir
    const d: V3 = [ux * 0.4, uy * 0.4 + 0.65, 0.15]
    const l = Math.hypot(...d)
    return { toe: t.id, base: [t.x + ux * t.r * 0.8, t.y + uy * t.r * 0.86, 6 * (t.thick / 44)], dir: [d[0] / l, d[1] / l, d[2] / l] }
  })
}

/** Length of a claw that shows through fur of this pile (mm). */
export function clawLength(pile: number): number {
  return 14 + 0.7 * pile
}
