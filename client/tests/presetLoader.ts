import { sanitizeDesign, type Design } from '../src/model/design'
import { styledPreset, type BaseStyle, type PresetVariants } from '../src/model/baseStyle'
import { PRESETS } from '../src/presets'
import { setToonyBase, toonyBaseOverride } from '../src/model/bases'
import type { BaseId } from '../src/model/headBase'

// Tests and tools can load the mammals' Toony presets on another base: TOONY_BASE=<id>.
if (process.env.TOONY_BASE) setToonyBase(process.env.TOONY_BASE)

/**
 * The bundled mammal and reptile presets as the Presets panel loads them: the preset's design,
 * sanitized, so anything a preset leaves out takes the slider default. Sorted by id. This is the
 * realistic set; see loadStyledPresets for either set. The bird presets, on their own bases, are
 * checked in birdBases.test.ts.
 */
export function loadPresets(): { id: string; design: Design; variants?: PresetVariants }[] {
  return [...PRESETS]
    .filter((p) => p.animalClass !== 'bird')
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((p) => ({ id: p.id, design: sanitizeDesign(structuredClone(p.design)), variants: p.variants }))
}

/**
 * Every preset in one set of base models, as the Presets panel loads it; the Toony mammals on
 * `toonyBase` when given (the baselines were recorded with them on the classic head).
 */
export function loadStyledPresets(style: BaseStyle, toonyBase?: BaseId): { id: string; design: Design }[] {
  const before = toonyBaseOverride('mammal')
  // Without a base the Toony mammals load on the Toony helmet (the app starts a new head as a
  // mask; the mask heads have their own tests), unless an override is already in effect.
  const base = toonyBase ?? (before ? undefined : 'toony')
  if (base) setToonyBase(base)
  try {
    return loadPresets().map(({ id, design, variants }) => ({ id, design: styledPreset(design, style, variants) }))
  } finally {
    if (base) setToonyBase(before)
  }
}
