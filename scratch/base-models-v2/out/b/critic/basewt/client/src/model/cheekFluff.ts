import type { HeadModel } from './headModel'
import { FurPatch } from './furPatch'

/**
 * Cheek fluff: a pair of long-fur patches sewn over the head fur on the cheeks, mirrored left and
 * right (the soft fluff of a cat, the swept-back ruff of a fox, toony spiky cheeks).
 *
 * Each patch is laid out in a frame on the side of the head: s runs back from the middle of the
 * cheek (mm along the surface, + toward the back of the head) and w runs down the side (mm, +
 * toward the jaw). The left patch is modelled; the right one is its mirror image.
 */
export type CheekFluffStyle = 'soft' | 'swept' | 'spiky' | 'ruff'

export interface CheekFluff {
  enabled: boolean
  style: CheekFluffStyle
  /** Overall scale of the style's outline (1 = as designed). */
  size: number
  /** Extra scale along the patch, toward the back of the head. */
  length: number
  /** Moves the patches up (+) or down (−) the side of the head (mm). */
  height: number
  /** Moves the patches toward the front (−) or the back (+) of the head (mm). */
  offset: number
  /** Pile length of the fluff (mm); may be longer than the head fur allows. */
  pile: number
  /** Height of the stuffing under the fluff (mm); 0 = sewn flat. */
  puff: number
  /** How much the fur stands out from the head instead of lying along its comb (0..1). */
  lift: number
  /** Fur colour; null = the head's base colour. */
  color: string | null
}

export const CHEEK_FLUFF_LIMITS = {
  size: { min: 0.5, max: 1.6, step: 0.05 },
  length: { min: 0.6, max: 1.8, step: 0.05 },
  height: { min: -40, max: 40, step: 1 },
  offset: { min: -30, max: 60, step: 1 },
  pile: { min: 10, max: 150, step: 1 },
  puff: { min: 0, max: 40, step: 1 },
  lift: { min: 0, max: 1, step: 0.05 },
} as const

export interface CheekFluffStyleDef {
  id: CheekFluffStyle
  name: string
  description: string
  /** Outline centre in the cheek frame (mm: back from the middle of the cheek, down the side). */
  center: [number, number]
  /** Half-length (back) and half-width (down) of the outline (mm). */
  halfLength: number
  halfWidth: number
  /** Superellipse exponent: 2 = oval, higher = squarer. */
  squareness: number
  /** Widens the back (+) or narrows it (−). */
  taper: number
  /** Tips the back of the outline down the side (degrees). */
  turn: number
  /** Points cut along the back edge, and how deep the notches between them go (0..1). */
  points: number
  pointDepth: number
  /** Comb direction in the cheek frame (back, down), plus a share pointing away from the centre. */
  comb: [number, number]
  radial: number
  /** The style's suggested fur settings. */
  pile: number
  puff: number
  lift: number
}

export const CHEEK_FLUFF_STYLES: readonly CheekFluffStyleDef[] = [
  {
    id: 'soft',
    name: 'Soft',
    description: 'A small rounded puff of longer fur on each cheek (cats, toony canines)',
    center: [10, -10],
    halfLength: 36,
    halfWidth: 30,
    squareness: 2,
    taper: 0,
    turn: 10,
    points: 0,
    pointDepth: 0,
    comb: [1, 0.45],
    radial: 0.35,
    pile: 45,
    puff: 6,
    lift: 0.5,
  },
  {
    id: 'swept',
    name: 'Swept back',
    description: 'Fluff swept back along the jaw toward the ears, ending in two points (foxes, wolves)',
    center: [34, -6],
    halfLength: 60,
    halfWidth: 30,
    squareness: 2.2,
    taper: -0.45,
    turn: 12,
    points: 2,
    pointDepth: 0.3,
    comb: [1, 0.25],
    radial: 0.1,
    pile: 70,
    puff: 4,
    lift: 0.35,
  },
  {
    id: 'spiky',
    name: 'Spiky',
    description: 'Toony cheek fluff cut into three points at the back',
    center: [22, -8],
    halfLength: 46,
    halfWidth: 38,
    squareness: 2.2,
    taper: 0,
    turn: 10,
    points: 3,
    pointDepth: 0.42,
    comb: [1, 0.35],
    radial: 0.15,
    pile: 60,
    puff: 6,
    lift: 0.45,
  },
  {
    id: 'ruff',
    name: 'Ruff',
    description: 'A big ruff from the cheeks down along the jaw (lions, lynx, big cats)',
    center: [28, 12],
    halfLength: 66,
    halfWidth: 54,
    squareness: 2.4,
    taper: 0.1,
    turn: 30,
    points: 0,
    pointDepth: 0,
    comb: [0.75, 0.65],
    radial: 0.25,
    pile: 100,
    puff: 10,
    lift: 0.55,
  },
]

export const cheekFluffStyle = (id: CheekFluffStyle): CheekFluffStyleDef => CHEEK_FLUFF_STYLES.find((s) => s.id === id) ?? CHEEK_FLUFF_STYLES[0]

export function defaultCheekFluff(): CheekFluff {
  const s = cheekFluffStyle('soft')
  return { enabled: false, style: s.id, size: 1, length: 1, height: 0, offset: 0, pile: s.pile, puff: s.puff, lift: s.lift, color: null }
}

/** The fur settings a style suggests, applied when it is chosen. */
export function cheekFluffStyleSettings(id: CheekFluffStyle): Pick<CheekFluff, 'style' | 'pile' | 'puff' | 'lift'> {
  const s = cheekFluffStyle(id)
  return { style: s.id, pile: s.pile, puff: s.puff, lift: s.lift }
}

const HEX = /^#[0-9a-fA-F]{6}$/

export function sanitizeCheekFluff(input: unknown): CheekFluff {
  const d = defaultCheekFluff()
  if (!input || typeof input !== 'object') return d
  const o = input as Record<string, unknown>
  const num = (v: unknown, lim: { min: number; max: number }, f: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(lim.max, Math.max(lim.min, v)) : f
  const L = CHEEK_FLUFF_LIMITS
  const style = CHEEK_FLUFF_STYLES.find((s) => s.id === o.style)?.id ?? d.style
  const st = cheekFluffStyle(style)
  return {
    enabled: o.enabled === true,
    style,
    size: num(o.size, L.size, d.size),
    length: num(o.length, L.length, d.length),
    height: num(o.height, L.height, d.height),
    offset: num(o.offset, L.offset, d.offset),
    pile: num(o.pile, L.pile, st.pile),
    puff: num(o.puff, L.puff, st.puff),
    lift: num(o.lift, L.lift, st.lift),
    color: typeof o.color === 'string' && HEX.test(o.color) ? o.color.toLowerCase() : null,
  }
}

// ---------------------------------------------------------------------------

const OUTLINE_POINTS = 120
const sp = (c: number, n: number) => Math.sign(c) * Math.pow(Math.abs(c), 2 / n)

/** The outline of a style in its own axes (x back, y down; mm), counter-clockwise in (x, y). */
function localOutline(fluff: CheekFluff): [number, number][] {
  const st = cheekFluffStyle(fluff.style)
  const L = st.halfLength * fluff.size * fluff.length
  const W = st.halfWidth * fluff.size
  const out: [number, number][] = []
  for (let i = 0; i < OUTLINE_POINTS; i++) {
    const t = (2 * Math.PI * i) / OUTLINE_POINTS
    const c = Math.cos(t)
    let x = L * sp(c, st.squareness)
    let y = W * sp(Math.sin(t), st.squareness) * (1 + st.taper * (x / L))
    // Points along the back edge: notches between them pull the outline in toward the centre.
    if (st.points > 0 && c > 0) {
      const q = (t <= Math.PI / 2 ? t + Math.PI / 2 : t - 1.5 * Math.PI) / Math.PI // 0 at the top, 1 at the bottom
      const f = q * st.points
      const notch = Math.abs(f - Math.floor(f) - 0.5) * 2 // 0 at a point's tip, 1 between points
      const k = 1 - st.pointDepth * Math.pow(notch, 0.75) * Math.sqrt(c)
      x *= k
      y *= k
    }
    out.push([x, y])
  }
  return out
}

/** The left patch's outline in the cheek frame (mm; s back, w down). */
export function cheekFluffOutline(fluff: CheekFluff): [number, number][] {
  const st = cheekFluffStyle(fluff.style)
  const turn = (st.turn * Math.PI) / 180
  const cx = st.center[0] * fluff.size + fluff.offset
  const cy = st.center[1] * fluff.size - fluff.height
  return localOutline(fluff).map(([x, y]) => [cx + x * Math.cos(turn) - y * Math.sin(turn), cy + x * Math.sin(turn) + y * Math.cos(turn)])
}

/** Comb direction in the cheek frame (unit; back, down) at a frame point. */
export function cheekFluffComb(fluff: CheekFluff, s: number, w: number): [number, number] {
  const st = cheekFluffStyle(fluff.style)
  let cs = st.comb[0]
  let cw = st.comb[1]
  if (st.radial > 0) {
    const x = s - (st.center[0] * fluff.size + fluff.offset)
    const y = w - (st.center[1] * fluff.size - fluff.height)
    const r = Math.hypot(x, y)
    const fade = Math.min(1, r / 12)
    if (r > 1e-9) {
      cs += (st.radial * fade * x) / r
      cw += (st.radial * fade * y) / r
    }
  }
  const l = Math.hypot(cs, cw)
  return l > 1e-9 ? [cs / l, cw / l] : [1, 0]
}

/**
 * The left cheek's fluff placed on a head: its outline, the dome surface the pattern piece is
 * flattened from, and the comb. The frame's line runs back through the middle of the cheek.
 */
export class CheekFluffModel extends FurPatch {
  readonly fluff: CheekFluff
  readonly style: CheekFluffStyleDef

  constructor(model: HeadModel, fluff: CheekFluff) {
    const st = cheekFluffStyle(fluff.style)
    const q = model.paramOf(model.cheekCenter)
    const theta0 = Math.min(Math.PI * 0.85, Math.max(Math.PI * 0.25, Math.abs(q.theta)))
    super(
      model,
      { theta0, v0: model.vOfZ(q.z) },
      {
        center: [st.center[0] * fluff.size + fluff.offset, st.center[1] * fluff.size - fluff.height],
        turn: (st.turn * Math.PI) / 180,
        local: localOutline(fluff),
        puff: fluff.puff,
        comb: (s, w) => cheekFluffComb(fluff, s, w),
      },
    )
    this.fluff = fluff
    this.style = st
  }

  /** Both outlines in the head's (u, v): the left patch and its mirror image on the right. */
  outlinesUV(): [number, number][][] {
    const right = this.outlineUV.map(([u, v]) => [-u, v] as [number, number]).reverse()
    return [this.outlineUV, right]
  }
}
