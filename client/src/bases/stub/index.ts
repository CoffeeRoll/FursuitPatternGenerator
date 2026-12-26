import { defineBase, ownKey } from '../../model/baseDef'
import type { HeadTables } from '../../model/headModel'
import type { ParamDef, ParamGroup, ParamKey } from '../../model/params'
import { BLEND_DEFAULT, StubHead } from './stubHead'

// The stand-in base (id `stub`): a template showing what a base module writes. Its own sliders
// reuse the classic keys where the meaning carries over; `blend` is a slider only it has.
// Every other slider (eyes, ears, inside of the mouth, fit) is shared and added by defineBase.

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

const BLEND = ownKey('blend')

const shapeDefs: ParamDef[] = [
  def('headWidth', 'Width', 'head', 200, 340, 260, 1, 'mm', 'Side-to-side size of the skull'),
  def('headHeight', 'Height', 'head', 220, 380, 290, 1, 'mm', 'Top-to-bottom size of the skull'),
  def('headLength', 'Length', 'head', 220, 360, 270, 1, 'mm', 'Front-to-back size of the skull'),
  def(BLEND, 'Blend', 'head', 5, 80, BLEND_DEFAULT, 1, 'mm', 'How softly the snout and cheeks merge into the skull'),
  def('muzzleLength', 'Length', 'muzzle', 0, 200, 70, 1, 'mm', 'How far the snout comes out of the face'),
  def('muzzleWidth', 'Width', 'muzzle', 60, 210, 140, 1, 'mm'),
  def('muzzleHeight', 'Height', 'muzzle', 50, 180, 100, 1, 'mm'),
  def('muzzleVertical', 'Height on the face', 'muzzle', -110, 30, -50, 1, 'mm'),
  def('noseWidth', 'Width', 'nose', 20, 120, 60, 1, 'mm'),
  def('noseHeight', 'Height', 'nose', 15, 90, 40, 1, 'mm'),
  def('noseShape', 'Triangle ↔ round', 'nose', 0, 1, 0.6, 0.01, undefined, 'Shape of the nose marking'),
  def('cheekSize', 'Fullness', 'cheeks', 0, 70, 30, 1, 'mm'),
  def('cheekSpread', 'Spread', 'cheeks', 40, 140, 80, 1, 'mm'),
  def('cheekHeight', 'Height', 'cheeks', -120, 30, -50, 1, 'mm'),
  def('cheekForward', 'Forward position', 'cheeks', 0, 1, 0.5, 0.01),
  def('mouthCornerOffset', 'Mouth corner', 'mouth', -60, 40, 0, 1, 'mm'),
  def('philtrumLength', 'Philtrum', 'mouth', 0, 40, 6, 0.5, 'mm'),
  def('lipCurve', 'Lip curve', 'mouth', 0, 30, 9, 0.5, 'mm'),
  def('lipWidth', 'Lip width', 'mouth', 0.5, 1.6, 1, 0.01),
]

export const stubBase = defineBase({
  id: 'stub',
  label: 'Stub',
  hint: 'A simple stand-in head for trying the multi-base code.',
  shapeDefs,
  mainSliders: {
    head: { main: ['headWidth', 'headHeight', 'headLength'], more: 'More: blend' },
    muzzle: { main: ['muzzleLength', 'muzzleWidth', 'muzzleHeight'], more: 'More: height on the face' },
    cheeks: { main: ['cheekSize', 'cheekSpread', 'cheekHeight'], more: 'More: forward position' },
  },
  // The Toony presets on this base: its own sliders (and shared ones, to differ from the classic
  // Toony preset). `base` is the generic base and the fallback for a preset not listed.
  toony: {
    base: {},
    fox: { muzzleLength: 95, muzzleWidth: 115, muzzleHeight: 85, noseWidth: 50, cheekSize: 34 },
    wolf: { headWidth: 270, muzzleLength: 115, muzzleWidth: 125, muzzleHeight: 95, cheekSize: 26 },
    husky: { headWidth: 270, muzzleLength: 100, muzzleWidth: 130, muzzleHeight: 95, cheekSize: 32 },
    cat: { muzzleLength: 35, muzzleWidth: 120, muzzleHeight: 80, noseWidth: 42, noseHeight: 30, cheekSize: 40 },
    bear: { headWidth: 290, headHeight: 300, muzzleLength: 75, muzzleWidth: 160, muzzleHeight: 115, noseWidth: 75 },
    deer: { headHeight: 300, muzzleLength: 110, muzzleWidth: 105, muzzleHeight: 95, noseWidth: 48, cheekSize: 18 },
    rabbit: { muzzleLength: 30, muzzleWidth: 125, muzzleHeight: 85, noseWidth: 34, noseHeight: 26, cheekSize: 45 },
    raccoon: { muzzleLength: 70, muzzleWidth: 110, muzzleHeight: 80, noseWidth: 46, cheekSize: 40 },
    otter: { headWidth: 270, muzzleLength: 45, muzzleWidth: 165, muzzleHeight: 85, noseWidth: 56, cheekSize: 36 },
    ferret: { headWidth: 240, headHeight: 270, muzzleLength: 70, muzzleWidth: 105, muzzleHeight: 75, noseWidth: 40 },
  },
  build: (params, opts, tables) => new StubHead(params, opts, tables as HeadTables | undefined),
})
