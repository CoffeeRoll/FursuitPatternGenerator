import { defineBase } from '../../model/baseDef'
import type { HeadTables } from '../../model/headModel'
import type { ParamDef, ParamGroup, ParamKey } from '../../model/params'
import { ProtoBHead } from './protoBHead'

// Prototype B (id `protoB`): the toony head as a control cage with smooth morphs. The cage
// (cage.ts) is a low-poly head; every slider moves its points with smooth weights, and the
// head is the cage's Catmull-Clark limit surface, smooth wherever the cage does not fold.
// Its sliders reuse the classic keys; the shared ones (eyes, ears, inside of the mouth, fit)
// are added by defineBase.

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

const shapeDefs: ParamDef[] = [
  def('headWidth', 'Width', 'head', 200, 340, 250, 1, 'mm', 'Side-to-side size of the skull'),
  def('headHeight', 'Height', 'head', 220, 380, 285, 1, 'mm', 'Top of the head to under the jaw'),
  def('headLength', 'Length (skull)', 'head', 220, 360, 275, 1, 'mm', 'Front-to-back length of the skull, snout excluded'),
  def('muzzleLength', 'Length', 'muzzle', 10, 170, 66, 1, 'mm', 'How far the snout comes out of the face'),
  def('lowerHeadWidth', 'Jowl width', 'head', 0.75, 1.1, 0.92, 0.01, undefined, 'Width of the lower sides of the head'),
  def('muzzleWidth', 'Width', 'muzzle', 70, 200, 125, 1, 'mm'),
  def('muzzleHeight', 'Height', 'muzzle', 60, 130, 105, 1, 'mm'),
  def('muzzleVertical', 'Height on the face', 'muzzle', -90, -25, -45, 1, 'mm'),
  def('muzzleTaper', 'Taper', 'muzzle', 0.4, 0.88, 0.72, 0.01, undefined, 'Tip size relative to the base'),
  def('chinRecede', 'Chin recede', 'muzzle', 0, 1, 0.55, 0.01, undefined, 'How far the chin sits behind the lip pads'),
  def('whiskerPads', 'Whisker pads', 'muzzle', 0, 1, 0.3, 0.01, undefined, 'Fullness either side of the nose'),
  def('noseWidth', 'Width', 'nose', 20, 90, 60, 1, 'mm'),
  def('noseHeight', 'Height', 'nose', 15, 60, 49, 1, 'mm'),
  def('noseShape', 'Triangle ↔ round', 'nose', 0, 1, 0.6, 0.01, undefined, 'Shape of the nose marking'),
  def('cheekSize', 'Fullness', 'cheeks', 0, 70, 38, 1, 'mm', 'Flat to chubby: the cheeks inflate softly'),
  def('cheekSpread', 'Spread', 'cheeks', 60, 150, 105, 1, 'mm', 'How far the cheeks reach over the face'),
  def('cheekHeight', 'Height', 'cheeks', -100, 10, -45, 1, 'mm'),
  def('cheekForward', 'Forward position', 'cheeks', 0, 1, 0.5, 0.01),
  def('cheekDefinition', 'Definition', 'cheeks', 0, 1, 0.5, 0.01, undefined, 'Low = cheeks blend softly into the head, high = distinct, rounded cheek pads'),
  def('mouthCornerOffset', 'Mouth corner', 'mouth', -60, 40, 0, 1, 'mm', 'Moves the corner of the mouth back (−) or forward (+) along the snout'),
  def('philtrumLength', 'Philtrum', 'mouth', 0, 30, 6, 0.5, 'mm', 'Gap between the bottom of the nose and where the upper lip splits into its two curves (the :3)'),
  def('lipCurve', 'Lip curve', 'mouth', 0, 30, 13, 0.5, 'mm', 'How far the two curves of the upper lip dip below the split'),
  def('lipPuff', 'Lip puff', 'mouth', 0, 1, 0.5, 0.01, undefined, 'How much the two lip pads under the nose bulge'),
  def('lipWidth', 'Lip width', 'mouth', 0.5, 1.6, 1, 0.01, undefined, 'Width of the upper lip curves, relative to the nose'),
]

export const protoBBase = defineBase({
  id: 'protoB',
  label: 'B · Cage',
  hint: 'Experimental toony head: a smooth control cage that the sliders reshape.',
  shapeDefs,
  mainSliders: {
    head: { main: ['headWidth', 'headHeight', 'headLength'], more: 'More: jowl width' },
    muzzle: { main: ['muzzleLength', 'muzzleWidth', 'muzzleHeight'], more: 'More: height on the face, taper, chin, whisker pads' },
    cheeks: { main: ['cheekSize', 'cheekSpread', 'cheekHeight'], more: 'More: forward position, definition' },
  },
  // The Toony presets on this base: its own sliders (and shared ones only where they should
  // differ from the classic Toony preset). `base` is the generic toony head.
  toony: {
    base: { lipCurve: 13 },
    fox: { muzzleLength: 82, muzzleWidth: 112, muzzleHeight: 98, noseWidth: 50, noseHeight: 40, cheekSize: 36, lipCurve: 13 },
    wolf: { muzzleLength: 92, muzzleWidth: 130, muzzleHeight: 110, noseWidth: 62, noseHeight: 46, cheekSize: 34, lipCurve: 13 },
    husky: { muzzleLength: 86, muzzleWidth: 132, muzzleHeight: 108, noseWidth: 60, noseHeight: 45, cheekSize: 38, lipCurve: 13 },
    cat: { muzzleLength: 28, muzzleWidth: 118, muzzleHeight: 88, muzzleVertical: -55, noseWidth: 40, noseHeight: 30, cheekSize: 46, cheekHeight: -35, lipCurve: 13 },
    bear: { headWidth: 280, muzzleLength: 56, muzzleWidth: 150, muzzleHeight: 116, noseWidth: 66, noseHeight: 46, cheekSize: 40, cheekSpread: 115, lipCurve: 13 },
    deer: { muzzleLength: 96, muzzleWidth: 104, muzzleHeight: 100, muzzleVertical: -55, noseWidth: 52, noseHeight: 40, cheekSize: 28, lipCurve: 13 },
    rabbit: { muzzleLength: 24, muzzleWidth: 114, muzzleHeight: 88, noseWidth: 32, noseHeight: 26, cheekSize: 50, cheekSpread: 120, lipCurve: 13 },
    raccoon: { muzzleLength: 56, muzzleWidth: 104, muzzleHeight: 88, noseWidth: 44, noseHeight: 34, cheekSize: 44, lipCurve: 13 },
    otter: { headWidth: 280, headHeight: 262, muzzleLength: 38, muzzleWidth: 152, muzzleHeight: 92, muzzleVertical: -55, noseWidth: 56, noseHeight: 36, cheekSize: 40, lipCurve: 13 },
    ferret: { headWidth: 258, headHeight: 268, headLength: 285, muzzleLength: 62, muzzleWidth: 98, muzzleHeight: 84, noseWidth: 44, noseHeight: 34, cheekSize: 32, lipCurve: 13 },
  },
  build: (params, opts, tables) => new ProtoBHead(params, opts, tables as HeadTables | undefined),
})
