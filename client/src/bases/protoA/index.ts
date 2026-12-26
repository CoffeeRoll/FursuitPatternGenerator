import { defineBase } from '../../model/baseDef'
import type { HeadTables } from '../../model/headModel'
import type { ParamDef, ParamGroup, ParamKey } from '../../model/params'
import { ProtoAHead } from './protoAHead'

// Prototype A (id `protoA`), "soft clay": a toony head sculpted as one smooth signed-distance
// volume (see protoAHead.ts). Its sliders reuse the classic keys where the meaning carries over;
// ranges, defaults and hints are its own. Eyes, ears, the inside of the mouth and the fit are
// shared and added by defineBase.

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
  def('headHeight', 'Height', 'head', 220, 380, 285, 1, 'mm', 'Top-to-bottom size of the skull'),
  def('headLength', 'Length (skull)', 'head', 220, 360, 275, 1, 'mm', 'Front-to-back size of the skull; it grows at the back, the face stays put'),
  def('foreheadBulge', 'Forehead dome', 'head', 0, 28, 10, 1, 'mm', 'How much the top of the forehead swells up between the ears'),
  def('lowerHeadWidth', 'Jowl width', 'head', 0.8, 1.2, 1, 0.01, undefined, 'Width of the lower head relative to the skull'),
  def('stopSharpness', 'Stop sharpness', 'head', 0, 1, 0.3, 0.01, undefined, 'How sharply the forehead meets the snout: low flows smoothly, high is a clearer step'),

  def('muzzleLength', 'Length', 'muzzle', 20, 200, 85, 1, 'mm', 'How far the snout comes out of the face'),
  def('muzzleWidth', 'Width', 'muzzle', 80, 170, 120, 1, 'mm'),
  def('muzzleHeight', 'Height', 'muzzle', 60, 135, 100, 1, 'mm'),
  def('muzzleVertical', 'Height on the face', 'muzzle', -100, 10, -45, 1, 'mm'),
  def('muzzleTaper', 'Taper', 'muzzle', 0.6, 1.1, 0.85, 0.01, undefined, 'Tip size relative to the root'),
  def('muzzleBoxiness', 'Boxiness', 'muzzle', 0, 1, 0.4, 0.01, undefined, 'Low = round snout, high = softly boxy'),
  def('chinRecede', 'Chin recede', 'muzzle', 0, 1, 0.5, 0.01, undefined, 'How far the chin tucks back under the upper lip'),

  def('noseWidth', 'Width', 'nose', 25, 85, 56, 1, 'mm'),
  def('noseHeight', 'Height', 'nose', 18, 60, 38, 1, 'mm'),
  def('noseProtrusion', 'Protrusion', 'nose', 0, 30, 6, 1, 'mm', 'How far the nose stands out in front of the snout'),
  def('noseShape', 'Triangle ↔ round', 'nose', 0, 1, 0.6, 0.01, undefined, '0 = round button, 1 = rounded triangle'),

  def('cheekSize', 'Fullness', 'cheeks', 0, 40, 26, 1, 'mm', 'How far the cheeks swell out: from flat to chubby'),
  def('cheekSpread', 'Spread', 'cheeks', 40, 120, 75, 1, 'mm', 'How broad the cheeks are'),
  def('cheekHeight', 'Height', 'cheeks', -100, -10, -45, 1, 'mm'),
  def('cheekForward', 'Forward position', 'cheeks', 0, 1, 0.6, 0.01, undefined, 'Back on the side of the head (0) or forward beside the snout (1)'),
  def('cheekDefinition', 'Definition', 'cheeks', 0, 1, 0.4, 0.01, undefined, 'Low = cheeks blend softly into the head, high = a clearer rim'),

  def('mouthCornerOffset', 'Mouth corner', 'mouth', -40, 30, 0, 1, 'mm', 'Moves the corner of the mouth back (−) or forward (+) along the snout'),
  def('philtrumLength', 'Philtrum', 'mouth', 0, 30, 6, 0.5, 'mm', 'Gap between the bottom of the nose and where the upper lip splits into its two curves (the :3)'),
  def('lipCurve', 'Lip curve', 'mouth', 0, 24, 8, 0.5, 'mm', 'How far the two curves of the upper lip dip below the split'),
  def('lipWidth', 'Lip width', 'mouth', 0.6, 1.5, 1, 0.01, undefined, 'Width of the upper lip curves, relative to the nose'),
  def('lipPuff', 'Lip puff', 'mouth', 0, 1, 0.5, 0.01, undefined, 'How much the two upper lip pads bulge'),
]

export const protoABase = defineBase({
  id: 'protoA',
  label: 'Toony A (soft clay)',
  hint: 'Prototype toony head: one smooth sculpted volume with cheeks that inflate.',
  shapeDefs,
  mainSliders: {
    head: { main: ['headWidth', 'headHeight', 'headLength'], more: 'More: dome, jowls, stop' },
    muzzle: { main: ['muzzleLength', 'muzzleWidth', 'muzzleHeight'], more: 'More: position, taper, shape, chin' },
    cheeks: { main: ['cheekSize', 'cheekSpread', 'cheekHeight'], more: 'More: position, definition' },
  },
  // The Toony presets on this base (its own sliders only; shared sliders keep the classic Toony
  // values). `base` is the generic base and the fallback for a preset not listed.
  toony: {
    base: {},
    fox: { muzzleLength: 115, muzzleWidth: 100, muzzleHeight: 85, muzzleTaper: 0.78, noseWidth: 46, noseHeight: 32, cheekSize: 24, cheekSpread: 70 },
    wolf: { headWidth: 260, muzzleLength: 135, muzzleWidth: 120, muzzleHeight: 98, noseWidth: 62, noseHeight: 42, cheekSize: 24 },
    husky: { headWidth: 258, muzzleLength: 125, muzzleWidth: 122, muzzleHeight: 96, noseWidth: 60, noseHeight: 40, cheekSize: 28 },
    cat: { headWidth: 264, muzzleLength: 45, muzzleWidth: 110, muzzleHeight: 78, muzzleVertical: -50, noseWidth: 38, noseHeight: 27, cheekSize: 32, cheekSpread: 80, cheekHeight: -40, philtrumLength: 5 },
    bear: { headWidth: 280, muzzleLength: 75, muzzleWidth: 140, muzzleHeight: 108, muzzleTaper: 0.92, muzzleBoxiness: 0.5, noseWidth: 68, noseHeight: 46, cheekSize: 30, cheekSpread: 90 },
    deer: { muzzleLength: 135, muzzleWidth: 95, muzzleHeight: 92, muzzleTaper: 0.8, muzzleVertical: -52, noseWidth: 52, noseHeight: 36, cheekSize: 18 },
    rabbit: { muzzleLength: 40, muzzleWidth: 104, muzzleHeight: 78, noseWidth: 30, noseHeight: 22, cheekSize: 38, cheekSpread: 88, philtrumLength: 4 },
    raccoon: { headWidth: 264, muzzleLength: 75, muzzleWidth: 96, muzzleHeight: 80, muzzleTaper: 0.72, noseWidth: 44, noseHeight: 30, cheekSize: 34, cheekSpread: 82 },
    otter: { headWidth: 288, headHeight: 280, muzzleLength: 55, muzzleWidth: 145, muzzleHeight: 85, muzzleBoxiness: 0.6, noseWidth: 56, noseHeight: 33, cheekSize: 28, lipWidth: 1.3, lipPuff: 0.7 },
    ferret: { headWidth: 280, headHeight: 268, muzzleLength: 72, muzzleWidth: 88, muzzleHeight: 78, muzzleTaper: 0.8, noseWidth: 42, noseHeight: 32, cheekSize: 22 },
  },
  build: (params, opts, tables) => new ProtoAHead(params, opts, tables as HeadTables | undefined),
})
