import { sanitizeDesign, type Design } from '../src/model/design'
import { styledPreset, type BaseStyle, type PresetVariants } from '../src/model/baseStyle'
import { PRESETS } from '../src/presets'
import { setToonyBase } from '../src/model/bases'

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

/** Every preset in one set of base models, as the Presets panel loads it. */
export function loadStyledPresets(style: BaseStyle): { id: string; design: Design }[] {
  return loadPresets().map(({ id, design, variants }) => ({ id, design: styledPreset(design, style, variants) }))
}
