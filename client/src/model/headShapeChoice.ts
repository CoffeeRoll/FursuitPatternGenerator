import { sanitizeDesign, type Design } from './design'
import { styledPreset, type BaseStyle } from './baseStyle'
import { TOONY_BASE_PRESETS, toonyBase } from './bases'
import { PRESETS } from '../presets'

// Start › Presets › Toony head shape: what changes for the current design when the shape changes.

/** A bundled preset's design in a style, as Start › Presets loads it (on the head shape in effect). */
export function presetDesign(presetId: string, style: BaseStyle): { design: Design; name: string } | null {
  const p = PRESETS.find((x) => x.id === presetId)
  if (!p) return null
  return { design: styledPreset(sanitizeDesign(structuredClone(p.design)), style, p.variants), name: p.name }
}

/**
 * After the Toony head shape changed (call it with the new shape in effect): the current design's
 * preset loaded again on that shape, when the design is a Toony mammal preset (or the generic base)
 * on another shape and was not opened from Saved. Edits made since the preset was loaded are not
 * kept (Undo brings them back). Null for any other design: the choice then only applies to presets
 * loaded from now on.
 */
export function reloadOnHeadShape(design: Design, savedId: string | null): { design: Design; name: string } | null {
  if (savedId !== null || design.baseStyle !== 'toony') return null
  if (design.presetId === undefined || !TOONY_BASE_PRESETS.includes(design.presetId)) return null
  if ((design.base ?? 'classic') === toonyBase()) return null
  return presetDesign(design.presetId, 'toony')
}
