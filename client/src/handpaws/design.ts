import { PILE_MAX, PILE_MIN, type Design } from '../model/design'

/**
 * Handpaws: toony paws sewn over a stretchy glove, after an off-the-shelf style. A broad plump paw with four ball
 * toes around the top: the thumb in the low toe on one side, the little finger in the low toe on the other, and
 * the index, middle and ring fingers in the two tall centre toes, two of them sharing one. Dark toe fur, a puffy
 * palm pad and toe beans, plastic claws and a cuff band. Escapes let the wearer's fingers out to grab things.
 */

/** The toes from the thumb side: the low thumb toe, the two tall centre toes and the low toe on the far side. */
export type ToeId = 'thumb' | 'second' | 'third' | 'fourth'
/** The wearer's fingers. */
export type FingerName = 'thumb' | 'index' | 'middle' | 'ring' | 'little'
export const FINGER_NAMES: FingerName[] = ['thumb', 'index', 'middle', 'ring', 'little']
export const TOE_IDS: ToeId[] = ['thumb', 'second', 'third', 'fourth']

/** Which two fingers share a centre toe: middle and ring (they're joined by tendons and move together anyway), or index and middle. */
export type Pairing = 'middleRing' | 'indexMiddle'

/**
 * How the paw is worn: a full paw (a mitten over the whole hand), or a paw on the back of the hand, the palm side
 * the wearer's own hand, each toe riding on its finger: held by little elastic loops round the fingers (with straps
 * across the palm and round the wrist), or sewn to a fingerless glove with a cap over each fingertip.
 */
export type PawStyle = 'mitten' | 'loops' | 'glove'

export interface HandpawColors {
  /** The body fur. */
  fur: string
  /** The toe fur (when `toeFur` is on). */
  toes: string
  pads: string
  claws: string
  /** The cuff band; on a paw worn on the back of the hand, the elastic or the glove. */
  cuff: string
}

export interface HandpawEscapes {
  /** The wearer's fingers with a buttonhole in the palm, just below their toe's bean, for the fingertip to poke out through. */
  holes: FingerName[]
  /** The palm opens across under the toes and the toes fold back (flip-top mittens). */
  flip: boolean
  /**
   * A flip-top with toe fur of its own colour: the toe fur keeps its own border on the palm, a seam above the opening
   * (more sewing), instead of starting at the opening.
   */
  toeBorder: boolean
}

export interface HandpawDesign {
  style: PawStyle
  /** The wearer's hand: wrist crease to the tip of the middle finger, and across the knuckles (mm). */
  hand: { length: number; width: number }
  pairing: Pairing
  /** Room around the hand: how broad and thick the paw is (1 = as the reference). */
  plump: number
  /** Cuff length below the wrist crease (mm). */
  cuffLength: number
  /** Toe size (1 = as the reference). */
  toeSize: number
  /** Toe length along each toe, for long fingers (1 = default). */
  toeLength: number
  /** The low side toes' size, for the thumb and little finger (1 = default). */
  sideToes: number
  /** Palm pad size (1 = default). */
  padSize: number
  /** Toe bean size (1 = default). */
  beanSize: number
  /** How far the pads puff out (mm). */
  padPuff: number
  /** Plastic claws at the toe tips. */
  claws: boolean
  /** The toes in a fur colour of their own (separate toe pieces). */
  toeFur: boolean
  /** A ribbing band at the cuff (else the fur is hemmed). */
  cuffBand: boolean
  colors: HandpawColors
  /** Fur pile (mm). */
  pile: number
  escapes: HandpawEscapes
}

export interface PawRange {
  min: number
  max: number
  step: number
  default: number
}

export const PAW_RANGES = {
  handLength: { min: 150, max: 230, step: 1, default: 190 },
  handWidth: { min: 65, max: 110, step: 1, default: 85 },
  plump: { min: 0.85, max: 1.25, step: 0.01, default: 1 },
  cuffLength: { min: 15, max: 110, step: 1, default: 42 },
  toeSize: { min: 0.8, max: 1.2, step: 0.01, default: 1 },
  toeLength: { min: 0.85, max: 1.3, step: 0.01, default: 1 },
  sideToes: { min: 0.8, max: 1.15, step: 0.01, default: 1 },
  padSize: { min: 0.6, max: 1.35, step: 0.01, default: 1 },
  beanSize: { min: 0.75, max: 1.2, step: 0.01, default: 1 },
  padPuff: { min: 0, max: 12, step: 0.5, default: 6 },
  pile: { min: PILE_MIN, max: 60, step: 0.5, default: 22 },
} satisfies Record<string, PawRange>

export function toeFingers(pairing: Pairing): Record<ToeId, FingerName[]> {
  return pairing === 'middleRing'
    ? { thumb: ['thumb'], second: ['index'], third: ['middle', 'ring'], fourth: ['little'] }
    : { thumb: ['thumb'], second: ['index', 'middle'], third: ['ring'], fourth: ['little'] }
}

/** “Thumb”, “Index”, “Middle & ring”… */
export function toeName(pairing: Pairing, id: ToeId): string {
  const f = toeFingers(pairing)[id].join(' & ')
  return f[0].toUpperCase() + f.slice(1)
}

const HEX = /^#[0-9a-f]{6}$/i

/** A darker shade of a colour (for toe fur when the head has no darker colour to borrow). */
function darker(hex: string, k = 0.35): string {
  if (!HEX.test(hex)) return '#2b2729'
  const n = parseInt(hex.slice(1), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * k))
  return `#${c.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

function luminance(hex: string): number {
  if (!HEX.test(hex)) return 0.5
  const n = parseInt(hex.slice(1), 16)
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255
}

/**
 * New paws, in the head's colours when there is a head: its base fur for the body, the ear backs for the toes when
 * they differ (or a dark shade of the fur), the inner ears for the pads, and the head's pile.
 */
export function defaultHandpaws(head?: Design | null): HandpawDesign {
  const fur = head?.colors.base ?? '#b3252e'
  const earOuter = head?.colors.earOuter
  const toes = earOuter && earOuter.toLowerCase() !== fur.toLowerCase() ? earOuter : head ? darker(fur) : '#2b2729'
  const pads = head?.colors.innerEar ?? '#f3a5b5'
  // Pads in the body colour would vanish: fall back to pink.
  const padColor = Math.abs(luminance(pads) - luminance(fur)) < 0.06 && pads.toLowerCase() === fur.toLowerCase() ? '#f3a5b5' : pads
  const pile = head ? Math.min(PAW_RANGES.pile.max, Math.max(PAW_RANGES.pile.min, head.fur.pile)) : PAW_RANGES.pile.default
  return {
    style: 'mitten',
    hand: { length: PAW_RANGES.handLength.default, width: PAW_RANGES.handWidth.default },
    pairing: 'middleRing',
    plump: PAW_RANGES.plump.default,
    cuffLength: PAW_RANGES.cuffLength.default,
    toeSize: PAW_RANGES.toeSize.default,
    toeLength: PAW_RANGES.toeLength.default,
    sideToes: PAW_RANGES.sideToes.default,
    padSize: PAW_RANGES.padSize.default,
    beanSize: PAW_RANGES.beanSize.default,
    padPuff: PAW_RANGES.padPuff.default,
    claws: true,
    toeFur: true,
    cuffBand: true,
    colors: { fur, toes, pads: padColor, claws: '#1d1c1f', cuff: '#2a2a2e' },
    pile,
    escapes: { holes: [], flip: false, toeBorder: false },
  }
}

function num(v: unknown, r: PawRange, fallback: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback
  return Math.min(r.max, Math.max(r.min, n))
}

function color(v: unknown, fallback: string): string {
  return typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : fallback
}

/** A handpaw design from a file or the browser's storage, with anything missing or out of range set to its default. */
export function sanitizeHandpaws(input: unknown): HandpawDesign {
  const d = defaultHandpaws()
  if (!input || typeof input !== 'object') return d
  const s = input as Record<string, unknown>
  const hand = (s.hand ?? {}) as Record<string, unknown>
  const colors = (s.colors ?? {}) as Record<string, unknown>
  const escapes = (s.escapes ?? {}) as Record<string, unknown>
  const R = PAW_RANGES
  return {
    style: s.style === 'loops' || s.style === 'glove' ? s.style : 'mitten',
    hand: { length: num(hand.length, R.handLength, d.hand.length), width: num(hand.width, R.handWidth, d.hand.width) },
    pairing: s.pairing === 'indexMiddle' ? 'indexMiddle' : 'middleRing',
    plump: num(s.plump, R.plump, d.plump),
    cuffLength: num(s.cuffLength, R.cuffLength, d.cuffLength),
    toeSize: num(s.toeSize, R.toeSize, d.toeSize),
    toeLength: num(s.toeLength, R.toeLength, d.toeLength),
    sideToes: num(s.sideToes, R.sideToes, d.sideToes),
    padSize: num(s.padSize, R.padSize, d.padSize),
    beanSize: num(s.beanSize, R.beanSize, d.beanSize),
    padPuff: num(s.padPuff, R.padPuff, d.padPuff),
    claws: typeof s.claws === 'boolean' ? s.claws : d.claws,
    toeFur: typeof s.toeFur === 'boolean' ? s.toeFur : d.toeFur,
    cuffBand: typeof s.cuffBand === 'boolean' ? s.cuffBand : d.cuffBand,
    colors: {
      fur: color(colors.fur, d.colors.fur),
      toes: color(colors.toes, d.colors.toes),
      pads: color(colors.pads, d.colors.pads),
      claws: color(colors.claws, d.colors.claws),
      cuff: color(colors.cuff, d.colors.cuff),
    },
    pile: Math.round(num(s.pile, { ...R.pile, max: PILE_MAX }, d.pile) * 2) / 2,
    escapes: {
      holes: holesOf(escapes, s.pairing === 'indexMiddle' ? 'indexMiddle' : 'middleRing'),
      flip: escapes.flip === true,
      toeBorder: escapes.toeBorder === true,
    },
  }
}

/** The fingers with buttonholes, from a saved design: older ones kept a buttonhole for each toe, now one for each of its fingers. */
function holesOf(escapes: Record<string, unknown>, pairing: Pairing): FingerName[] {
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
  if (Array.isArray(escapes.holes)) return FINGER_NAMES.filter((f) => list(escapes.holes).includes(f))
  const toes = TOE_IDS.filter((id) => list(escapes.beans).includes(id))
  return FINGER_NAMES.filter((f) => toes.some((id) => toeFingers(pairing)[id].includes(f)))
}

/** The toe a finger is in. */
export function toeOf(pairing: Pairing, finger: FingerName): ToeId {
  const map = toeFingers(pairing)
  return TOE_IDS.find((id) => map[id].includes(finger))!
}

/** “Thumb”, “Index”…: a finger's name, capitalised. */
export const fingerLabel = (f: FingerName): string => f[0].toUpperCase() + f.slice(1)

/** A paw worn on the back of the hand (no palm, pads or cuff; no finger escapes needed). */
export const isBackPaw = (d: HandpawDesign): boolean => d.style !== 'mitten'

/** The toe fur's colour as the paw shows it: the body fur's when the toes have no colour of their own. */
export function toeColor(d: HandpawDesign): string {
  return d.toeFur ? d.colors.toes : d.colors.fur
}

/** A back-of-hand paw's lining: a darker shade of the fur, so the underside reads as fur colour, not a pad. */
export function liningColor(d: HandpawDesign): string {
  return darker(d.colors.fur, 0.62)
}

/** Stable key for “has the paw design changed since its pattern was made”. */
export function handpawKey(d: HandpawDesign): string {
  return JSON.stringify(d)
}
