import { defineBase } from '../../model/baseDef'
import type { HeadTables } from '../../model/headModel'
import type { HeadParams, ParamDef, ParamGroup, ParamKey } from '../../model/params'
import { ToonyHead } from './toonyHead'

// The Toony head (id `toony`): the cage head's smooth surface (bases/protoB) with the fur seams
// laid out as on the profile head (bases/protoC), sized around the wearer. At its defaults it fits
// the default wearer (570 mm round the head) with room to spare and the eye openings in front of
// the wearer's eyes; a bigger or smaller wearer scales it evenly (see scaleToFit.ts). The face sits
// lower on the skull than on the other bases (the wearer hangs from the top of the foam, with the
// eyes about halfway down their head), and wide, defined cheeks carry the lower head.
// Its sliders reuse the classic keys; the shared ones are added by defineBase.

const def = (key: ParamKey, label: string, group: ParamGroup, min: number, max: number, value: number, step: number, unit?: ParamDef['unit'], hint?: string): ParamDef => ({
  key,
  label,
  group,
  min,
  max,
  default: value,
  step,
  unit,
  hint,
})

/** The Toony head's own sliders (the mask heads reuse them with their own defaults). */
export const TOONY_SHAPE_DEFS: ParamDef[] = [
  def('headWidth', 'Width', 'head', 200, 360, 290, 1, 'mm', 'Side-to-side size of the skull'),
  def('headHeight', 'Height', 'head', 240, 400, 310, 1, 'mm', 'Top of the head to under the jaw'),
  def('headLength', 'Length (skull)', 'head', 220, 360, 275, 1, 'mm', 'Front-to-back length of the skull, snout excluded'),
  def('muzzleLength', 'Length', 'muzzle', 10, 170, 66, 1, 'mm', 'How far the snout comes out of the face'),
  def('upperHeadWidth', 'Crown width', 'head', 0.85, 1.2, 1.1, 0.01, undefined, 'Width of the skull above the eyes'),
  def('lowerHeadWidth', 'Jowl width', 'head', 0.75, 1.2, 0.9, 0.01, undefined, 'Width of the lower sides of the head'),
  def('muzzleWidth', 'Width', 'muzzle', 70, 200, 140, 1, 'mm'),
  def('muzzleHeight', 'Height', 'muzzle', 60, 130, 105, 1, 'mm'),
  def('muzzleVertical', 'Height on the face', 'muzzle', -110, -40, -62, 1, 'mm'),
  def('muzzleTaper', 'Taper', 'muzzle', 0.4, 0.88, 0.72, 0.01, undefined, 'Tip size relative to the base'),
  def('chinRecede', 'Chin recede', 'muzzle', 0, 1, 0.55, 0.01, undefined, 'How far the chin sits behind the lip pads'),
  def('whiskerPads', 'Whisker pads', 'muzzle', 0, 1, 0.3, 0.01, undefined, 'Fullness either side of the nose'),
  def('noseWidth', 'Width', 'nose', 20, 90, 60, 1, 'mm'),
  def('noseHeight', 'Height', 'nose', 15, 60, 49, 1, 'mm'),
  def('noseShape', 'Triangle ↔ round', 'nose', 0, 1, 0.6, 0.01, undefined, 'Shape of the nose marking'),
  def('cheekSize', 'Fullness', 'cheeks', 0, 90, 48, 1, 'mm', 'Flat to chubby: the cheeks inflate softly'),
  def('cheekSpread', 'Spread', 'cheeks', 60, 170, 115, 1, 'mm', 'How far the cheeks reach over the face'),
  def('cheekHeight', 'Height', 'cheeks', -120, 0, -36, 1, 'mm'),
  def('cheekForward', 'Forward position', 'cheeks', 0, 1, 0.5, 0.01),
  def('cheekDefinition', 'Definition', 'cheeks', 0, 1, 0.8, 0.01, undefined, 'Low = cheeks blend softly into the head, high = distinct, rounded cheek pads'),
  def('mouthCornerOffset', 'Mouth corner', 'mouth', -60, 40, 0, 1, 'mm', 'Moves the corner of the mouth back (−) or forward (+) along the snout'),
  def('philtrumLength', 'Philtrum', 'mouth', 0, 30, 6, 0.5, 'mm', 'Gap between the bottom of the nose and where the upper lip splits into its two curves (the :3)'),
  def('lipCurve', 'Lip curve', 'mouth', 0, 30, 13, 0.5, 'mm', 'How far the two curves of the upper lip dip below the split'),
  def('lipPuff', 'Lip puff', 'mouth', 0, 1, 0.5, 0.01, undefined, 'How much the two lip pads under the nose bulge'),
  def('lipWidth', 'Lip width', 'mouth', 0.5, 1.6, 1, 0.01, undefined, 'Width of the upper lip curves, relative to the nose'),
]

// The Toony presets on this base: `base` (the generic head) applies to every preset, then the
// preset's own values (its own sliders, and shared ones where they should differ).
export const TOONY_PRESETS: Partial<Record<string, Partial<HeadParams>>> = {
  base: {},
  fox: { muzzleLength: 82, muzzleWidth: 112, muzzleHeight: 98, noseWidth: 50, noseHeight: 40 },
  wolf: { muzzleLength: 92, muzzleWidth: 130, muzzleHeight: 110, noseWidth: 62, noseHeight: 46 },
  husky: { muzzleLength: 86, muzzleWidth: 132, muzzleHeight: 108, noseWidth: 60, noseHeight: 45 },
  cat: { muzzleLength: 28, muzzleWidth: 118, muzzleHeight: 88, muzzleVertical: -70, noseWidth: 40, noseHeight: 30, cheekSize: 56, cheekHeight: -55 },
  bear: { eyeSpacing: 128, headWidth: 285, muzzleLength: 56, muzzleWidth: 150, muzzleHeight: 116, noseWidth: 66, noseHeight: 46, cheekSpread: 125 },
  deer: { eyeSpacing: 150, eyeHeight: 6, muzzleLength: 96, muzzleWidth: 104, muzzleHeight: 100, muzzleVertical: -70, noseWidth: 52, noseHeight: 40, cheekSize: 38 },
  rabbit: { eyeHeight: 7, muzzleLength: 30, muzzleWidth: 114, muzzleHeight: 88, noseWidth: 32, noseHeight: 26, cheekSize: 60, cheekSpread: 130 },
  raccoon: { eyeHeight: 12, muzzleLength: 56, muzzleWidth: 104, muzzleHeight: 88, noseWidth: 44, noseHeight: 34 },
  otter: { eyeSpacing: 136, headWidth: 285, muzzleLength: 48, muzzleWidth: 152, muzzleHeight: 92, muzzleVertical: -70, noseWidth: 56, noseHeight: 36 },
  ferret: { headWidth: 266, muzzleLength: 62, muzzleWidth: 98, muzzleHeight: 84, noseWidth: 44, noseHeight: 34, cheekSize: 42 },
}

export const toonyBase = defineBase({
  id: 'toony',
  label: 'Toony',
  hint: 'Toony head sized around the wearer, with wide, defined cheeks.',
  shapeDefs: TOONY_SHAPE_DEFS,
  mainSliders: {
    head: { main: ['headWidth', 'headHeight', 'headLength'], more: 'More: crown and jowl width' },
    muzzle: { main: ['muzzleLength', 'muzzleWidth', 'muzzleHeight'], more: 'More: height on the face, taper, chin, whisker pads' },
    cheeks: { main: ['cheekSize', 'cheekSpread', 'cheekHeight', 'cheekDefinition'], more: 'More: forward position' },
  },
  // The face sits lower on this skull: the eyes in front of the default wearer's.
  sharedDefaults: { eyeHeight: 14, eyeSize: 106, eyeSpacing: 145 },
  toony: TOONY_PRESETS,
  build: (params, opts, tables) => new ToonyHead(params, opts, tables as HeadTables | undefined),
})
