import type { HeadModel } from './headModel'
import { FurPatch, PATCH_BASE_OFFSET } from './furPatch'
import { sanitizeHairLocks, type HairLocks } from './hairLocks'

/**
 * A hair puff: a patch of long fur sewn on top of the head fur (a tuft, a fringe, a mohawk...).
 *
 * The hair is laid out in a "scalp" frame on the head: s runs back along the top centre line
 * from the hairline (mm along the surface, + toward the back of the head) and w runs across it
 * (mm along the surface, + toward the character's left). Each style is an outline in that frame
 * plus a comb direction and how much the fur stands up. With a puff height the middle is raised
 * into a stuffed dome, so its pattern piece comes out larger than the patch it covers.
 */
export type HairStyle = 'tuft' | 'fringe' | 'mohawk' | 'pompadour' | 'swept'

export interface HairPuff {
  /** Absent in saved designs: a hair without a kind is a puff. */
  kind?: 'puff'
  enabled: boolean
  style: HairStyle
  /** Overall scale of the style's outline (1 = as designed). */
  size: number
  /** Extra scale across the head. */
  width: number
  /** Moves the hair forward (−) or back (+) along the top of the head (mm). */
  offset: number
  /** Pile length of the hair fur (mm); may be longer than the head fur allows. */
  pile: number
  /** Height of the stuffed dome under the fur (mm); 0 = sewn flat. */
  puff: number
  /** How much the fur stands up instead of lying along its comb (0..1). */
  lift: number
  /** Fur colour; null = the head's base colour. */
  color: string | null
  /** Which way a swept style goes. */
  side: 'left' | 'right'
}

/** The hair: a puff (today's single patch, as every saved design has) or hair built from locks. */
export type Hair = HairPuff | HairLocks

/** The hair puff, when the hair is a puff and it is on. */
export const puffOf = (hair: Hair): HairPuff | null => (hair.kind !== 'locks' && hair.enabled ? hair : null)

/**
 * What a hair puff's Realistic strands grow with: its colour (the head's base colour unless it has its own), pile and
 * lift. Null without a puff (hair locks have strands of their own and never regrow the head's).
 */
export function puffFurLook(design: { hair: Hair; colors: { base: string } }): { color: string; pile: number; lift: number } | null {
  const puff = puffOf(design.hair)
  return puff ? { color: puff.color ?? design.colors.base, pile: puff.pile, lift: puff.lift } : null
}

/** The hair locks, when the hair is built from locks and it is on. */
export const locksOf = (hair: Hair): HairLocks | null => (hair.kind === 'locks' && hair.enabled ? hair : null)

export const HAIR_LIMITS = {
  size: { min: 0.5, max: 1.6, step: 0.05 },
  width: { min: 0.5, max: 1.8, step: 0.05 },
  offset: { min: -60, max: 80, step: 1 },
  pile: { min: 10, max: 150, step: 1 },
  puff: { min: 0, max: 60, step: 1 },
  lift: { min: 0, max: 1, step: 0.05 },
} as const

export interface HairStyleDef {
  id: HairStyle
  name: string
  description: string
  /** Outline centre along the top line (mm behind the hairline) and across it. */
  center: number
  /** Half-length along the top line and half-width across it (mm). */
  halfLength: number
  halfWidth: number
  /** Superellipse exponent: 2 = oval, higher = squarer. */
  squareness: number
  /** Widens the back (+) or the front (−) of the outline. */
  taper: number
  /** Turns the outline toward the swept side (degrees). */
  turn: number
  /** Comb direction in the scalp frame (back, across toward the swept side), plus a share pointing away from the centre. */
  comb: [number, number]
  radial: number
  /** The style's suggested fur settings. */
  pile: number
  puff: number
  lift: number
}

export const HAIR_STYLES: readonly HairStyleDef[] = [
  {
    id: 'tuft',
    name: 'Tuft',
    description: 'A small fluffy tuft standing up at the front of the head',
    center: 32,
    halfLength: 30,
    halfWidth: 26,
    squareness: 2,
    taper: -0.15,
    turn: 0,
    comb: [-0.5, 0],
    radial: 0.9,
    pile: 70,
    puff: 10,
    lift: 0.8,
  },
  {
    id: 'fringe',
    name: 'Fringe',
    description: 'A wide band of bangs at the hairline, combed forward over the forehead',
    center: 24,
    halfLength: 26,
    halfWidth: 62,
    squareness: 3.5,
    taper: 0.1,
    turn: 0,
    comb: [-1, 0],
    radial: 0.2,
    pile: 55,
    puff: 0,
    lift: 0.15,
  },
  {
    id: 'mohawk',
    name: 'Mohawk',
    description: 'A narrow crest from the forehead to the back of the head, standing up',
    center: 105,
    halfLength: 125,
    halfWidth: 17,
    squareness: 2.6,
    taper: -0.35,
    turn: 0,
    comb: [0.6, 0],
    radial: 0,
    pile: 75,
    puff: 12,
    lift: 0.9,
  },
  {
    id: 'pompadour',
    name: 'Pompadour',
    description: 'A big swept-back quiff, stuffed so it rises off the head',
    center: 55,
    halfLength: 62,
    halfWidth: 48,
    squareness: 2.2,
    taper: -0.12,
    turn: 0,
    comb: [1, 0],
    radial: 0.25,
    pile: 60,
    puff: 35,
    lift: 0.55,
  },
  {
    id: 'swept',
    name: 'Swept',
    description: 'A side-swept fringe that falls forward to one side',
    center: 40,
    halfLength: 52,
    halfWidth: 40,
    squareness: 2.2,
    taper: 0.15,
    turn: 25,
    comb: [-0.5, 0.85],
    radial: 0.15,
    pile: 90,
    puff: 8,
    lift: 0.3,
  },
]

export const hairStyle = (id: HairStyle): HairStyleDef => HAIR_STYLES.find((s) => s.id === id) ?? HAIR_STYLES[0]

export function defaultHair(): HairPuff {
  const s = hairStyle('tuft')
  return { enabled: false, style: s.id, size: 1, width: 1, offset: 0, pile: s.pile, puff: s.puff, lift: s.lift, color: null, side: 'left' }
}

/** The fur settings a style suggests, applied when it is chosen. */
export function hairStyleSettings(id: HairStyle): Pick<HairPuff, 'style' | 'pile' | 'puff' | 'lift'> {
  const s = hairStyle(id)
  return { style: s.id, pile: s.pile, puff: s.puff, lift: s.lift }
}

const HAIR_HEX = /^#[0-9a-fA-F]{6}$/

export function sanitizeHair(input: unknown): Hair {
  if (input && typeof input === 'object' && (input as { kind?: unknown }).kind === 'locks') return sanitizeHairLocks(input)
  return sanitizePuff(input)
}

/** A hair puff, cleaned as saved designs always were (the result has no `kind`, so saved designs stay the same). */
export function sanitizePuff(input: unknown): HairPuff {
  const d = defaultHair()
  if (!input || typeof input !== 'object') return d
  const o = input as Record<string, unknown>
  const num = (v: unknown, lim: { min: number; max: number }, f: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(lim.max, Math.max(lim.min, v)) : f
  const style = HAIR_STYLES.find((s) => s.id === o.style)?.id ?? d.style
  return {
    enabled: o.enabled === true,
    style,
    size: num(o.size, HAIR_LIMITS.size, d.size),
    width: num(o.width, HAIR_LIMITS.width, d.width),
    offset: num(o.offset, HAIR_LIMITS.offset, d.offset),
    pile: num(o.pile, HAIR_LIMITS.pile, hairStyle(style).pile),
    puff: num(o.puff, HAIR_LIMITS.puff, hairStyle(style).puff),
    lift: num(o.lift, HAIR_LIMITS.lift, hairStyle(style).lift),
    color: typeof o.color === 'string' && HAIR_HEX.test(o.color) ? o.color.toLowerCase() : null,
    side: o.side === 'right' ? 'right' : 'left',
  }
}

// ---------------------------------------------------------------------------

/** Lift of the fur off the base, so the hair sits on the head fur's backing (mm). */
export const HAIR_BASE_OFFSET = PATCH_BASE_OFFSET

const OUTLINE_POINTS = 96

const sp = (c: number, n: number) => Math.sign(c) * Math.pow(Math.abs(c), 2 / n)

/** Outline frame of a hair: centre and turn in the scalp frame, and the outline in its own axes. */
function outlineFrame(hair: HairPuff): { cs: number; cos: number; sin: number; local: [number, number][] } {
  const st = hairStyle(hair.style)
  const side = hair.side === 'right' ? -1 : 1
  const L = st.halfLength * hair.size
  const W = st.halfWidth * hair.size * hair.width
  const turn = st.turn * side * (Math.PI / 180)
  const local: [number, number][] = []
  for (let i = 0; i < OUTLINE_POINTS; i++) {
    const t = (2 * Math.PI * i) / OUTLINE_POINTS
    const x = L * sp(Math.cos(t), st.squareness)
    const y = W * sp(Math.sin(t), st.squareness) * (1 + st.taper * (x / L))
    local.push([x, y])
  }
  return { cs: st.center * hair.size + hair.offset, cos: Math.cos(turn), sin: Math.sin(turn), local }
}

/** The hair's outline in the scalp frame (mm; s back from the hairline, w toward the left), counter-clockwise. */
export function hairOutline(hair: HairPuff): [number, number][] {
  const f = outlineFrame(hair)
  return f.local.map(([x, y]) => [f.cs + x * f.cos - y * f.sin, x * f.sin + y * f.cos])
}

/** Centre of the hair's outline in the scalp frame (mm). */
export function hairCenter(hair: HairPuff): [number, number] {
  return [outlineFrame(hair).cs, 0]
}

/** Comb direction in the scalp frame (unit; back, left) at a scalp point. */
export function hairComb(hair: HairPuff, s: number, w: number): [number, number] {
  const st = hairStyle(hair.style)
  const side = hair.side === 'right' ? -1 : 1
  let cs = st.comb[0]
  let cw = st.comb[1] * side
  if (st.radial > 0) {
    const x = s - hairCenter(hair)[0]
    const r = Math.hypot(x, w)
    const fade = Math.min(1, r / 12)
    if (r > 1e-9) {
      cs += (st.radial * fade * x) / r
      cw += (st.radial * fade * w) / r
    }
  }
  const l = Math.hypot(cs, cw)
  return l > 1e-9 ? [cs / l, cw / l] : [1, 0]
}

/**
 * The hair placed on a head: its outline, the dome surface the pattern piece is flattened from,
 * and the comb direction. The scalp frame runs along the top centre line (θ = 0) from the
 * hairline, which sits a little over halfway from the top of the head to the eyes. Parameter
 * space is the head's (u = θ, v), so the outline can also be drawn on the head fur pieces as a
 * placement line.
 */
export class HairModel extends FurPatch {
  readonly hair: HairPuff
  readonly style: HairStyleDef

  constructor(model: HeadModel, hair: HairPuff) {
    const frame = outlineFrame(hair)
    super(
      model,
      { theta0: 0, v0: model.vOfZ(0.55 * model.eye.center[2]) },
      {
        center: [frame.cs, 0],
        turn: Math.atan2(frame.sin, frame.cos),
        local: frame.local,
        puff: hair.puff,
        comb: (s, w) => hairComb(hair, s, w),
      },
    )
    this.hair = hair
    this.style = hairStyle(hair.style)
  }
}
