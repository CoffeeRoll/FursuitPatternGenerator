import { defineBase } from '../../model/baseDef'
import type { HeadTables } from '../../model/headModel'
import type { ParamDef, ParamGroup, ParamKey } from '../../model/params'
import { ProfileHead } from './profileHead'

// Prototype C of a toony base (id `protoC`): the head drawn from smooth profile curves (side and
// top outlines), a cross-section per slice and smooth bumps (profileHead.ts). Its sliders reuse
// the classic keys where the meaning carries over. Eyes, ears, inside of the mouth and fit are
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
  def('headWidth', 'Width', 'head', 200, 340, 250, 1, 'mm', 'Widest side-to-side size of the skull'),
  def('headHeight', 'Height', 'head', 220, 380, 285, 1, 'mm', 'Top of the head to the bottom of the jaw'),
  def('headLength', 'Length (skull)', 'head', 220, 360, 275, 1, 'mm', 'Front-to-back length of the skull, snout excluded'),
  def('foreheadBulge', 'Forehead dome', 'head', -10, 40, 18, 1, 'mm', 'Rounds the forehead up and forward'),
  def('stopSharpness', 'Stop sharpness', 'head', 0, 1, 0.35, 0.01, undefined, 'How sharply the forehead meets the snout'),
  def('muzzleLength', 'Length', 'muzzle', 0, 170, 32, 1, 'mm', 'How far the snout comes out of the face (0 = a short button snout)'),
  def('muzzleWidth', 'Width', 'muzzle', 60, 210, 125, 1, 'mm'),
  def('muzzleHeight', 'Height', 'muzzle', 50, 180, 105, 1, 'mm'),
  def('muzzleTaper', 'Taper', 'muzzle', 0.5, 1.1, 0.85, 0.01, undefined, 'Width at the tip relative to the root'),
  def('muzzleVertical', 'Height on the face', 'muzzle', -110, 30, -45, 1, 'mm'),
  def('muzzleBoxiness', 'Boxiness', 'muzzle', 0, 1, 0.3, 0.01, undefined, 'Round or boxy cross-section of the snout'),
  def('muzzleTipRound', 'Tip roundness', 'muzzle', 0, 1, 0.5, 0.01, undefined, 'Blunt or rounded front of the snout, seen from above'),
  def('chinRecede', 'Chin recede', 'muzzle', 0, 1, 0.55, 0.01, undefined, 'How far the chin sits behind the nose'),
  def('noseWidth', 'Width', 'nose', 20, 120, 60, 1, 'mm'),
  def('noseHeight', 'Height', 'nose', 15, 90, 40, 1, 'mm'),
  def('noseShape', 'Triangle ↔ round', 'nose', 0, 1, 0.6, 0.01, undefined, '0 = round button, 1 = canine triangle'),
  def('cheekSize', 'Fullness', 'cheeks', 0, 70, 28, 1, 'mm', 'From flat to chubby: the cheeks inflate'),
  def('cheekSpread', 'Spread', 'cheeks', 40, 140, 80, 1, 'mm', 'How wide the cheeks spread over the face'),
  def('cheekHeight', 'Height', 'cheeks', -120, 30, -35, 1, 'mm'),
  def('cheekForward', 'Forward position', 'cheeks', 0, 1, 0.5, 0.01),
  def('cheekDefinition', 'Definition', 'cheeks', 0, 1, 0.3, 0.01, undefined, 'Low = cheeks melt into the face, high = rounder cheek pads'),
  def('mouthCornerOffset', 'Mouth corner', 'mouth', -60, 40, 0, 1, 'mm', 'Moves the corner of the mouth back (−) or forward (+) along the snout'),
  def('philtrumLength', 'Philtrum', 'mouth', 0, 40, 7, 0.5, 'mm', 'Gap between the bottom of the nose and where the upper lip splits into its two curves (the :3)'),
  def('lipCurve', 'Lip curve', 'mouth', 0, 30, 8, 0.5, 'mm', 'How far the two curves of the upper lip dip below the split'),
  def('lipWidth', 'Lip width', 'mouth', 0.5, 1.6, 1, 0.01, undefined, 'Width of the upper lip curves, relative to the snout'),
]

export const protoCBase = defineBase({
  id: 'protoC',
  label: 'Toony (profiles)',
  hint: 'Prototype toony head drawn from smooth profile curves.',
  shapeDefs,
  mainSliders: {
    head: { main: ['headWidth', 'headHeight', 'headLength'], more: 'More: forehead dome, stop' },
    muzzle: { main: ['muzzleLength', 'muzzleWidth', 'muzzleHeight'], more: 'More: taper, height on the face, boxiness, tip, chin' },
    cheeks: { main: ['cheekSize', 'cheekSpread', 'cheekHeight'], more: 'More: forward position, definition' },
  },
  // The Toony presets on this base: its own sliders (shared ones only where they should differ
  // from the classic Toony preset). `base` is the generic base and the fallback.
  toony: {
    base: {},
    fox: { muzzleLength: 63, muzzleWidth: 100, muzzleHeight: 82, muzzleTaper: 0.72, noseWidth: 46, noseHeight: 32, cheekSize: 30 },
    wolf: { muzzleLength: 74, muzzleWidth: 120, muzzleHeight: 98, muzzleTaper: 0.8, noseWidth: 64, noseHeight: 44, cheekSize: 26 },
    husky: { muzzleLength: 64, muzzleWidth: 122, muzzleHeight: 95, muzzleTaper: 0.8, noseWidth: 60, noseHeight: 42, cheekSize: 28 },
    cat: { muzzleLength: 2, muzzleWidth: 110, muzzleHeight: 72, muzzleTaper: 0.9, muzzleVertical: -55, noseWidth: 38, noseHeight: 27, cheekSize: 32, cheekHeight: -28 },
    bear: { headWidth: 280, muzzleLength: 22, muzzleWidth: 135, muzzleHeight: 105, muzzleTaper: 0.92, noseWidth: 70, noseHeight: 47, cheekSize: 30, cheekSpread: 92 },
    deer: { muzzleLength: 72, muzzleWidth: 92, muzzleHeight: 92, muzzleTaper: 0.7, muzzleVertical: -55, noseWidth: 50, noseHeight: 36, cheekSize: 20 },
    rabbit: { muzzleLength: 9, muzzleWidth: 100, muzzleHeight: 75, muzzleTaper: 0.92, noseWidth: 30, noseHeight: 23, cheekSize: 38, cheekSpread: 92, cheekHeight: -36 },
    raccoon: { muzzleLength: 40, muzzleWidth: 95, muzzleHeight: 78, muzzleTaper: 0.62, noseWidth: 45, noseHeight: 31, cheekSize: 34, cheekSpread: 85 },
    otter: { headWidth: 280, headHeight: 262, muzzleLength: 12, muzzleWidth: 150, muzzleHeight: 82, muzzleTaper: 0.95, noseWidth: 56, noseHeight: 34, cheekSize: 26 },
    ferret: { headWidth: 258, headHeight: 268, headLength: 285, muzzleLength: 39, muzzleWidth: 86, muzzleHeight: 76, muzzleTaper: 0.7, noseWidth: 44, noseHeight: 33, cheekSize: 24, cheekSpread: 64 },
  },
  build: (params, opts, tables) => new ProfileHead(params, opts, tables as HeadTables | undefined),
})
