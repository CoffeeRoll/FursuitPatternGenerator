import type { Design } from '../model/design'
import { PARAM_DEF_MAP, type ParamKey } from '../model/params'
import { PAW_RANGES, type HandpawDesign, type PawRange } from '../handpaws/design'

/**
 * The wearer's body measurements (mm). A project has one set: the head and the paws keep their own copies (the head
 * in its fit sliders, the paws in their hand), and the store keeps them all equal, so a new piece, a preset or another
 * head shape is sized for the same person.
 */
export interface Wearer {
  headCircumference: number
  eyeSpacing: number
  handLength: number
  handWidth: number
}

export type WearerKey = keyof Wearer

const HEAD_KEYS: Record<'headCircumference' | 'eyeSpacing', ParamKey> = {
  headCircumference: 'wearerCircumference',
  eyeSpacing: 'wearerEyeSpacing',
}

function paramRange(k: ParamKey): PawRange {
  const d = PARAM_DEF_MAP[k]
  return { min: d.min, max: d.max, step: d.step, default: d.default }
}

export const WEARER_RANGES: Record<WearerKey, PawRange> = {
  headCircumference: paramRange('wearerCircumference'),
  eyeSpacing: paramRange('wearerEyeSpacing'),
  handLength: PAW_RANGES.handLength,
  handWidth: PAW_RANGES.handWidth,
}

export const WEARER_KEYS = Object.keys(WEARER_RANGES) as WearerKey[]

export function defaultWearer(): Wearer {
  return {
    headCircumference: WEARER_RANGES.headCircumference.default,
    eyeSpacing: WEARER_RANGES.eyeSpacing.default,
    handLength: WEARER_RANGES.handLength.default,
    handWidth: WEARER_RANGES.handWidth.default,
  }
}

function clampTo(r: PawRange, v: number): number {
  const s = Math.round((v - r.min) / r.step) * r.step + r.min
  return Math.min(r.max, Math.max(r.min, Math.round(s * 1000) / 1000))
}

/** Measurements from a file (missing or bad values from `fallback`), or null when there are none. */
export function sanitizeWearer(raw: unknown, fallback: Wearer = defaultWearer()): Wearer | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const s = raw as Record<string, unknown>
  const out = { ...fallback }
  for (const k of WEARER_KEYS) {
    const v = s[k]
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = clampTo(WEARER_RANGES[k], v)
  }
  return out
}

/** The measurements a head and paws hold (defaults for a piece that isn't there). */
export function wearerOf(head: Design | null | undefined, paws: HandpawDesign | null | undefined): Wearer {
  const d = defaultWearer()
  return {
    headCircumference: head?.params.wearerCircumference ?? d.headCircumference,
    eyeSpacing: head?.params.wearerEyeSpacing ?? d.eyeSpacing,
    handLength: paws?.hand.length ?? d.handLength,
    handWidth: paws?.hand.width ?? d.handWidth,
  }
}

/** The head sized for these measurements (the same object when it already is). */
export function withWearer(d: Design, w: Wearer): Design {
  const p = d.params
  if (p[HEAD_KEYS.headCircumference] === w.headCircumference && p[HEAD_KEYS.eyeSpacing] === w.eyeSpacing) return d
  return { ...d, params: { ...p, [HEAD_KEYS.headCircumference]: w.headCircumference, [HEAD_KEYS.eyeSpacing]: w.eyeSpacing } }
}

/** The paws sized for these measurements (the same object when they already are). */
export function pawsWithWearer(p: HandpawDesign, w: Wearer): HandpawDesign {
  if (p.hand.length === w.handLength && p.hand.width === w.handWidth) return p
  return { ...p, hand: { ...p.hand, length: w.handLength, width: w.handWidth } }
}
