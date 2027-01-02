import { sanitizeDesign, type Design } from './design'
import { saveHeadShape, styledPreset, type BaseStyle } from './baseStyle'
import { BIRD_PRESET_IDS, TOONY_BASE_PRESETS, baseClass, baseDef, chosenShape, presetClass, setShapeChoice, setToonyBase, toonyBaseOverride } from './bases'
import type { BaseId } from './headBase'
import { sizedForWearer, type WearerSize } from './wearerSize'
import { PRESETS } from '../presets'

// Start › Presets › Toony head shape: what changes for the current design when the shape changes.

/**
 * A bundled preset's design in a style, as Start › Presets loads it: on the head shape in effect
 * (or on `onBase` when given), sized for the wearer when given (see `sizedForWearer`).
 */
export function presetDesign(presetId: string, style: BaseStyle, onBase?: BaseId, wearer?: WearerSize): { design: Design; name: string } | null {
  const p = PRESETS.find((x) => x.id === presetId)
  if (!p) return null
  const design = styledPreset(sanitizeDesign(structuredClone(p.design)), style, p.variants, onBase)
  return { design: wearer ? sizedForWearer(design, wearer) : design, name: p.name }
}

/** The wearer a design is fitted to. */
export function designWearer(design: Design): WearerSize {
  return { circumference: design.params.wearerCircumference, eyeSpacing: design.params.wearerEyeSpacing }
}

/** A new head: the generic Toony head, sized for the wearer. */
export function newHeadDesign(wearer: WearerSize, name: string): Design {
  const fresh = presetDesign('base', 'toony', undefined, wearer)
  return fresh ? { ...fresh.design, name } : sanitizeDesign({ name })
}

/** A design as text to compare with another: sanitized, generated ids left out, keys sorted. */
function designKey(design: Design): string {
  const d = sanitizeDesign(JSON.parse(JSON.stringify(design)))
  return JSON.stringify(d, (k, v: unknown) => {
    if (k === 'id') return undefined
    if (v && typeof v === 'object' && !Array.isArray(v)) return Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
    return v
  })
}

/** Whether a Toony preset design is still exactly as Start › Presets loads it on the design's own base (nothing edited). */
export function isUntouchedToonyPreset(design: Design): boolean {
  if (design.baseStyle !== 'toony' || design.presetId === undefined) return false
  const fresh = presetDesign(design.presetId, 'toony', design.base ?? 'classic', designWearer(design))
  return fresh !== null && designKey(fresh.design) === designKey(design)
}

/**
 * After the Toony head shape changed (call it with the new shape in effect): the current design's
 * preset loaded again on that shape, when the design is a Toony mammal preset (or the generic base)
 * on another shape, unedited, and not opened from Saved in this session. Null for any other design
 * (an edited, saved, imported, Realistic or dragon design keeps its shape; the choice then only
 * applies to presets loaded from now on).
 */
export function reloadOnHeadShape(design: Design, savedId: string | null): { design: Design; name: string } | null {
  if (savedId !== null || design.baseStyle !== 'toony') return null
  // The Toony mammal presets and the bird presets follow their kind's head shape.
  const cls = presetClass(design.presetId)
  const follows = cls === 'bird' ? BIRD_PRESET_IDS : cls === 'mammal' ? TOONY_BASE_PRESETS : []
  if (design.presetId === undefined || !follows.includes(design.presetId)) return null
  if ((design.base ?? 'classic') === chosenShape(cls)) return null
  if (!isUntouchedToonyPreset(design)) return null
  return presetDesign(design.presetId, 'toony', undefined, designWearer(design))
}

/** What picking a head shape does: the design to load (one undo step; null keeps the current one) and the toast. */
export interface HeadShapePick {
  load: Design | null
  toast: string
}

/**
 * Start › Presets › Head shape: pick a shape for the Toony presets. Stores the choice and replaces a
 * `?toonyBase=` override (the caller takes it out of the address). Returns what to load and say, or
 * null when nothing changes (the shape was already in effect and the current design stays as it is).
 */
export function chooseHeadShape(id: BaseId, design: Design, savedId: string | null): HeadShapePick | null {
  const cls = baseClass(id)
  const before = chosenShape(cls)
  const hadOverride = toonyBaseOverride() !== null
  setShapeChoice(cls, id)
  setToonyBase(null)
  const now = chosenShape(cls)
  const again = reloadOnHeadShape(design, savedId)
  if (!again && now === before && !hadOverride) return null
  saveHeadShape(cls, now)
  const label = baseDef(now).label
  if (again) return { load: again.design, toast: `Loaded ${again.name} on ${label}. Undo (Ctrl+Z) to go back.` }
  const on = design.base ?? 'classic'
  const stays = on === now ? '' : `This design stays on ${baseDef(on).label}. `
  const which = cls === 'bird' ? 'Bird' : 'Toony'
  return { load: null, toast: `${stays}${which} presets will load on ${label}: pick one below to see it.` }
}
