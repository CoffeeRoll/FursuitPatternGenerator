import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defaultDesign, sanitizeDesign, type Design } from '../src/model/design'

const PRESET_DIR = fileURLToPath(new URL('../../src/FursuitDesigner.Api/Presets/', import.meta.url))

/** Load the server's preset files the same way the API + client merge them. */
export function loadPresets(): { id: string; design: Design }[] {
  return readdirSync(PRESET_DIR)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => {
      const p = JSON.parse(readFileSync(PRESET_DIR + f, 'utf8'))
      const base = defaultDesign()
      const design = sanitizeDesign({
        ...base,
        ...p.design,
        name: p.name,
        presetId: p.id,
        colors: { ...base.colors, ...(p.design.colors ?? {}) },
        params: { ...base.params, ...(p.design.params ?? {}) },
      })
      return { id: p.id as string, design }
    })
}
