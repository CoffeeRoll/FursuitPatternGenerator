import type { PresetVariants } from '../model/baseStyle'
import { presetClass, type AnimalClass } from '../model/bases'

export interface Preset {
  id: string
  name: string
  species: string
  /** The kind of animal: Start › Presets lists a kind's presets together. */
  animalClass: AnimalClass
  description: string
  baseColor: string
  /** A partial design: the app fills in defaults for anything it leaves out. */
  design: Record<string, unknown>
  /** Per-style changes for the toony / realistic set of base models. */
  variants?: PresetVariants
}

interface PresetFile {
  id?: string
  name?: string
  species?: string
  description?: string
  order?: number
  design?: Record<string, unknown>
  variants?: PresetVariants
}

const files = import.meta.glob<PresetFile>('./*.json', { eager: true, import: 'default' })

/**
 * The species presets in `src/presets/*.json`, in menu order. Each file holds an id, display
 * name, species, description, a (partial) design and optional per-style variants.
 */
export const PRESETS: readonly Preset[] = Object.keys(files)
  .sort()
  .map((path) => {
    const f = files[path]
    const id = f.id ?? path.replace(/^.*\/|\.json$/g, '')
    const name = f.name ?? id
    const design: Record<string, unknown> = { ...(f.design ?? {}), presetId: id }
    design.name ??= name
    const colors = design.colors as { base?: unknown } | undefined
    return {
      order: f.order ?? 100,
      preset: {
        id,
        name,
        species: f.species ?? '',
        animalClass: presetClass(id),
        description: f.description ?? '',
        baseColor: typeof colors?.base === 'string' ? colors.base : '#888888',
        design,
        variants: f.variants,
      },
    }
  })
  .sort((a, b) => a.order - b.order || a.preset.name.localeCompare(b.preset.name, undefined, { sensitivity: 'base' }))
  .map((p) => p.preset)

export const findPreset = (id: string) => PRESETS.find((p) => p.id.toLowerCase() === id.toLowerCase())
