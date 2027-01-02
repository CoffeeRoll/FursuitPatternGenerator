import { PARAM_DEF_MAP, type HeadParams, type ParamKey } from './params'
import type { Design } from './design'
import { DEFAULT_MAMMAL_SHAPE, isHeadShape, presetBase, presetClass, toonyPresetParams, type AnimalClass } from './bases'
import type { BaseId } from './headBase'

/**
 * Two sets of base models from one set of species presets:
 *
 * - Realistic: the species preset as written (closer to the animal's real proportions).
 * - Toony: the same species pushed toward the cartoon fursuit look: a rounder, domed head
 *   that tucks in below defined cheeks, bigger rounder eyes, and a shorter, rounder snout
 *   with a bigger nose.
 *
 * The toony set is worked out from the realistic one, so every species (and any preset
 * added later) gets both; a preset can still fine-tune its toony version with overrides.
 */
export type BaseStyle = 'toony' | 'realistic'

export const BASE_STYLES: { id: BaseStyle; label: string; hint: string }[] = [
  {
    id: 'toony',
    label: 'Toony',
    hint: 'Cartoon proportions: round domed head, defined cheeks tucking in to the base, big eyes, short round snout',
  },
  { id: 'realistic', label: 'Realistic', hint: 'Closer to the animal: longer snout, smaller eyes, fuller lower head' },
]

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

/** The toony version of a set of (realistic) shape parameters. */
export function toonify(p: HeadParams): HeadParams {
  const t: HeadParams = {
    ...p,
    // Head: round, domed crown, wide at the temples, tucking in below the cheeks.
    craniumRoundness: Math.max(p.craniumRoundness, 0.85),
    upperHeadWidth: Math.max(p.upperHeadWidth, 0.97),
    lowerHeadWidth: Math.min(p.lowerHeadWidth, 0.92),
    lowerTaper: Math.max(p.lowerTaper, 0.8),
    foreheadBulge: p.foreheadBulge + 8,
    stopSharpness: p.stopSharpness * 0.6,
    // Snout: shorter and blunter, flowing into the face, with a receding chin.
    // (Long snouts shorten the most; already short ones barely change.)
    muzzleLength: p.muzzleLength > 40 ? 40 + 0.75 * (p.muzzleLength - 40) : p.muzzleLength,
    muzzleTaper: lerp(p.muzzleTaper, 0.75, 0.3),
    muzzleTipRound: Math.max(p.muzzleTipRound, 0.6),
    muzzleBoxiness: p.muzzleBoxiness * 0.7,
    chinRecede: Math.max(p.chinRecede, 0.55),
    jawDrop: p.jawDrop * 0.5,
    // Nose: bigger and rounder.
    noseWidth: p.noseWidth * 1.12,
    noseHeight: p.noseHeight * 1.12,
    noseShape: p.noseShape * 0.8,
    // Eyes: bigger and rounder, a little further apart.
    eyeSize: p.eyeSize * 1.1,
    eyeAspect: lerp(p.eyeAspect, 1, 0.3),
    eyeAlmond: p.eyeAlmond * 0.6,
    eyeTilt: p.eyeTilt * 0.7,
    eyeSpacing: p.eyeSpacing * 1.04,
    browRidge: p.browRidge * 0.6,
    // Cheeks: higher, just under the eyes, as distinct pads over the tucked-in lower head.
    cheekSize: Math.max(p.cheekSize, 26),
    cheekHeight: lerp(p.cheekHeight, -20, 0.5),
    cheekSpread: p.cheekSpread * 0.92,
    cheekDefinition: Math.max(p.cheekDefinition, 0.5),
  }
  return clampParams(t)
}

function clampParams(p: HeadParams): HeadParams {
  const out = { ...p }
  for (const k of Object.keys(out) as ParamKey[]) {
    const d = PARAM_DEF_MAP[k]
    if (d) out[k] = Math.min(d.max, Math.max(d.min, out[k]))
  }
  return out
}

/** Per-style changes a preset can add on top: `{ toony: { params: {...} }, realistic: {...} }`. */
export type PresetVariants = Partial<Record<BaseStyle, { params?: Partial<HeadParams> }>>

/** A preset's design in one of the two styles. */
export function styledPreset(design: Design, style: BaseStyle, variants?: PresetVariants, onBase: BaseId = presetBase(design.presetId, style)): Design {
  // Birds come in Toony only (on a bird head shape).
  if (presetClass(design.presetId) === 'bird') style = 'toony'
  const base = style === 'toony' ? toonify(design.params) : design.params
  const extra = variants?.[style]?.params ?? {}
  const params = clampParams({ ...base, ...extra })
  // The mammals' Toony presets load on the Toony base when that is not classic (or on `onBase` when given).
  if (onBase === 'classic') return { ...design, params, baseStyle: style }
  return { ...design, base: onBase, params: toonyPresetParams(onBase, design.presetId, params), baseStyle: style }
}

const STYLE_KEY = 'fursuit-designer:base-style'

/** The set of base models the presets load in (remembered between visits; toony by default). */
export function loadBaseStyle(): BaseStyle {
  try {
    return localStorage.getItem(STYLE_KEY) === 'realistic' ? 'realistic' : 'toony'
  } catch {
    return 'toony'
  }
}

export function saveBaseStyle(style: BaseStyle) {
  try {
    localStorage.setItem(STYLE_KEY, style)
  } catch {
    /* ignore */
  }
}

const HEAD_SHAPE_KEYS: Record<AnimalClass, string> = {
  mammal: 'fursuit-designer:toony-head-shape',
  bird: 'fursuit-designer:bird-head-shape',
  reptile: 'fursuit-designer:reptile-head-shape',
}

/**
 * The head shape a kind of animal's presets load on (Start › Presets), remembered between visits;
 * null unless a stored value names one of that kind's head shapes.
 */
export function loadHeadShape(cls: AnimalClass): BaseId | null {
  try {
    const v = localStorage.getItem(HEAD_SHAPE_KEYS[cls])
    return isHeadShape(v, cls) ? v : null
  } catch {
    return null
  }
}

export function saveHeadShape(cls: AnimalClass, id: BaseId) {
  try {
    localStorage.setItem(HEAD_SHAPE_KEYS[cls], id)
  } catch {
    /* ignore */
  }
}

/** The head shape the Toony mammal presets load on: the first mask unless a stored value names one of `TOONY_HEAD_SHAPES`. */
export function loadToonyHeadShape(): BaseId {
  return loadHeadShape('mammal') ?? DEFAULT_MAMMAL_SHAPE
}

export function saveToonyHeadShape(id: BaseId) {
  saveHeadShape('mammal', id)
}
