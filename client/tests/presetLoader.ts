import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { sanitizeDesign, type Design } from '../src/model/design'
import { styledPreset, type BaseStyle, type PresetVariants } from '../src/model/baseStyle'

const PRESET_DIR = fileURLToPath(new URL('../../src/FursuitDesigner.Api/Presets/', import.meta.url))

/**
 * Load the server's preset files the way the Presets panel does: the preset's design (the
 * server adds its id and name), sanitized, so anything a preset leaves out takes the
 * slider default. This is the realistic set; see loadStyledPresets for either set.
 */
export function loadPresets(): { id: string; design: Design; variants?: PresetVariants }[] {
  return readdirSync(PRESET_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      const p = JSON.parse(readFileSync(PRESET_DIR + f, 'utf8'))
      const design = sanitizeDesign({ ...p.design, name: p.design?.name ?? p.name, presetId: p.id })
      return { id: p.id as string, design, variants: p.variants as PresetVariants | undefined }
    })
}

/** Every preset in one set of base models, as the Presets panel loads it. */
export function loadStyledPresets(style: BaseStyle): { id: string; design: Design }[] {
  return loadPresets().map(({ id, design, variants }) => ({ id, design: styledPreset(design, style, variants) }))
}
