import { defineBase, ownKey, type BaseDef } from '../../model/baseDef'
import type { BaseId } from '../../model/headBase'
import type { HeadTables } from '../../model/headModel'
import type { HeadParams, ParamDef } from '../../model/params'
import { TOONY_PRESETS, TOONY_SHAPE_DEFS } from '../toony'
import { MaskHead } from './maskHead'

// The mask heads: a shell over the face worn against it, with a fabric hood over the rest of the
// head (see maskHead.ts). Three takes to choose between; they share the Toony head's sliders and
// differ in their proportions and in how far back the shell reaches:
//   maskCrown  a half head: over the crown and behind the ears (it carries the ears), open at the back.
//   maskFace   a slim face plate: forehead to chin, stopping in front of the ears.
//   maskToony  a face plate with full toony cheeks that wrap back under the ears.

/** The mask heads' own sliders, after the Toony head's: where the shell stops, and the padding. */
const maskDefs = (top: number, side: number, jaw: number): ParamDef[] => [
  { key: ownKey('shellTop'), label: 'Shell reach, top', group: 'head', min: 10, max: 200, default: top, step: 1, unit: 'mm', hint: 'How far back from the brow the shell reaches over the top of the head' },
  { key: ownKey('shellSide'), label: 'Shell reach, sides', group: 'head', min: 40, max: 200, default: side, step: 1, unit: 'mm', hint: 'How far back from the brow the shell reaches at eye level' },
  { key: ownKey('shellJaw'), label: 'Shell reach, jaw', group: 'head', min: 40, max: 200, default: jaw, step: 1, unit: 'mm', hint: 'How far back from the brow the shell reaches along the jaw' },
  { key: ownKey('facePad'), label: 'Face padding', group: 'fit', min: 4, max: 30, default: 12, step: 0.5, unit: 'mm', hint: 'Room between your face and the inside of the shell, for padding' },
  { key: ownKey('hoodEase'), label: 'Hood ease', group: 'fit', min: 2, max: 30, default: 8, step: 0.5, unit: 'mm', hint: 'Room between your head and the hood behind the shell' },
]

interface MaskSpec {
  id: BaseId
  label: string
  hint: string
  /** Shell reach: top, sides, jaw (mm behind the brow). */
  reach: [number, number, number]
  /** This take's defaults for the Toony head's sliders. */
  shape: Partial<Record<string, number>>
  shared: Partial<HeadParams>
  /** This take's values over the Toony presets' (by preset id; `base` applies to all). */
  presets?: Partial<Record<string, Partial<HeadParams>>>
}

function maskBase(spec: MaskSpec): BaseDef {
  const shapeDefs = TOONY_SHAPE_DEFS.map((d) => {
    const v = spec.shape[d.key]
    if (v === undefined) return d
    // A slim mask is smaller than the Toony head's range: widen the range to take its default.
    return { ...d, default: v, min: Math.min(d.min, v), max: Math.max(d.max, v) }
  })
  const toony: BaseDef['toony'] = {}
  for (const id of new Set([...Object.keys(TOONY_PRESETS), ...Object.keys(spec.presets ?? {})])) {
    toony[id] = { ...(id === 'base' ? {} : scaleSnout(TOONY_PRESETS[id] ?? {}, spec)), ...(spec.presets?.[id] ?? {}) }
  }
  return defineBase({
    id: spec.id,
    label: spec.label,
    hint: spec.hint,
    shapeDefs: [...shapeDefs, ...maskDefs(...spec.reach)],
    mainSliders: {
      head: { main: ['headWidth', 'headHeight', 'headLength'], more: 'More: crown and jowl width, shell reach' },
      muzzle: { main: ['muzzleLength', 'muzzleWidth', 'muzzleHeight'], more: 'More: height on the face, taper, chin, whisker pads' },
      cheeks: { main: ['cheekSize', 'cheekSpread', 'cheekHeight', 'cheekDefinition'], more: 'More: forward position' },
    },
    sharedDefaults: spec.shared,
    toony,
    build: (params, opts, tables) => new MaskHead(spec.id, params, opts, tables as HeadTables | undefined),
  })
}

/** Snout, nose, cheek and head sizes of a Toony preset carried to a mask of another size (by the two heads' widths). */
const SIZE_KEYS = ['headWidth', 'muzzleLength', 'muzzleWidth', 'muzzleHeight', 'noseWidth', 'noseHeight', 'cheekSize', 'cheekSpread']
const TOONY_WIDTH = TOONY_SHAPE_DEFS.find((d) => d.key === 'headWidth')!.default
const TOONY_EYE_HEIGHT = 14
const TOONY_EYE_SPACING = 145
const TOONY_MUZZLE_Y = TOONY_SHAPE_DEFS.find((d) => d.key === 'muzzleVertical')!.default
const TOONY_CHEEK_Y = TOONY_SHAPE_DEFS.find((d) => d.key === 'cheekHeight')!.default

function scaleSnout(preset: Partial<HeadParams>, spec: MaskSpec): Partial<HeadParams> {
  const s = (spec.shape.headWidth ?? TOONY_WIDTH) / TOONY_WIDTH
  const out: Partial<Record<string, number>> = {}
  for (const [k, v] of Object.entries(preset) as [string, number][]) {
    if (SIZE_KEYS.includes(k)) out[k] = Math.round(v * s)
    // Heights on the face keep their (scaled) distance from this take's own.
    else if (k === 'eyeHeight') out[k] = Math.round((spec.shared.eyeHeight ?? TOONY_EYE_HEIGHT) + s * (v - TOONY_EYE_HEIGHT))
    else if (k === 'eyeSpacing') out[k] = Math.round((spec.shared.eyeSpacing ?? TOONY_EYE_SPACING) + s * (v - TOONY_EYE_SPACING))
    else if (k === 'muzzleVertical') out[k] = Math.round((spec.shape.muzzleVertical ?? TOONY_MUZZLE_Y) + s * (v - TOONY_MUZZLE_Y))
    else if (k === 'cheekHeight') out[k] = Math.round((spec.shape.cheekHeight ?? TOONY_CHEEK_Y) + s * (v - TOONY_CHEEK_Y))
    else out[k] = v
  }
  return out as Partial<HeadParams>
}

export const maskFaceBase = maskBase({
  id: 'maskFace',
  label: 'Mask B · Face',
  hint: 'A slim shell over the face, from the forehead to the chin, with a hood behind it.',
  reach: [40, 85, 110],
  shape: { headWidth: 220, headHeight: 255, headLength: 240, muzzleWidth: 112, muzzleHeight: 86, muzzleLength: 58, muzzleVertical: -52, cheekSize: 24, cheekSpread: 95, cheekHeight: -40, noseWidth: 48, noseHeight: 38, upperHeadWidth: 1, lowerHeadWidth: 0.9 },
  shared: { eyeHeight: 6, eyeSize: 84, eyeSpacing: 116, foamThickness: 8 },
  // The narrowest head keeps room beside the wearer's temples.
  presets: { ferret: { headWidth: 210 } },
})

export const maskCrownBase = maskBase({
  id: 'maskCrown',
  label: 'Mask A · Half head',
  hint: 'A shell over the face and the crown that carries the ears, open at the back for a hood.',
  reach: [135, 135, 135],
  shape: { headWidth: 236, headHeight: 276, headLength: 250, muzzleWidth: 118, muzzleHeight: 90, muzzleLength: 60, muzzleVertical: -54, cheekSize: 28, cheekSpread: 100, cheekHeight: -40, noseWidth: 50, noseHeight: 40, upperHeadWidth: 1, lowerHeadWidth: 0.9 },
  shared: { eyeHeight: 2, eyeSize: 88, eyeSpacing: 120, foamThickness: 8 },
})

export const maskToonyBase = maskBase({
  id: 'maskToony',
  label: 'Mask C · Toony face',
  hint: 'A face shell with full toony cheeks that wrap back under the ears, and a hood behind it.',
  reach: [55, 82, 130],
  shape: { headWidth: 240, headHeight: 268, headLength: 250, muzzleWidth: 128, muzzleHeight: 96, muzzleLength: 60, muzzleVertical: -58, cheekSize: 44, cheekSpread: 110, cheekHeight: -40, noseWidth: 54, noseHeight: 44 },
  shared: { eyeHeight: 6, eyeSize: 98, eyeSpacing: 130, foamThickness: 8 },
})

/** The mask heads, in the order they are offered. */
export const MASK_BASES: BaseDef[] = [maskCrownBase, maskFaceBase, maskToonyBase]
