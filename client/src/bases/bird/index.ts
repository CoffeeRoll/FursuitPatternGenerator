import { defineBase, ownKey, type BaseDef } from '../../model/baseDef'
import type { HeadTables } from '../../model/headModel'
import type { ParamDef, ParamGroup, ParamKey } from '../../model/params'
import { BirdHead, type BirdStyle } from './birdHead'

// Prototype toony bird bases (ids `birdRound`, `birdBrow`, `birdFace`): a domed head with a beak in
// place of the snout and nose, and no ears (birdHead.ts, model/beak.ts). The three share every
// slider and differ only in how the face is shaped, so they compare like for like.

const def = (key: ParamKey | string, label: string, group: ParamGroup, min: number, max: number, value: number, step: number, unit?: ParamDef['unit'], hint?: string): ParamDef => ({
  key: key as ParamKey,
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
  def('headWidth', 'Width', 'head', 210, 360, 268, 1, 'mm', 'Widest side-to-side size of the head'),
  def('headHeight', 'Height', 'head', 220, 380, 290, 1, 'mm', 'Top of the head to the chin'),
  def('headLength', 'Length', 'head', 220, 360, 280, 1, 'mm', 'Front-to-back length of the head, beak excluded'),
  def('foreheadBulge', 'Forehead dome', 'head', -10, 40, 14, 1, 'mm', 'Rounds the forehead up and forward'),
  def('stopSharpness', 'Beak join', 'head', 0, 1, 0.3, 0.01, undefined, 'How sharply the face meets the beak: low blends it in with feathers'),
  def(ownKey('beakLength'), 'Length', 'muzzle', 40, 340, 150, 1, 'mm', 'Along the mouth line, from the face to the tip of the upper beak'),
  def(ownKey('beakDepth'), 'Depth', 'muzzle', 40, 200, 85, 1, 'mm', 'Height of the beak at the face, both halves together'),
  def(ownKey('beakWidth'), 'Width', 'muzzle', 40, 180, 80, 1, 'mm', 'Width of the beak at the face'),
  def('muzzleVertical', 'Height on the face', 'muzzle', -120, 20, -45, 1, 'mm', 'Height of the mouth line where it meets the face'),
  def(ownKey('beakAngle'), 'Points down', 'muzzle', -10, 50, 12, 0.5, 'deg', 'How far the beak points down from level'),
  def(ownKey('beakCurve'), 'Droop', 'muzzle', -10, 70, 12, 0.5, 'deg', 'How much the beak curves down along its length'),
  def(ownKey('beakHook'), 'Hook', 'muzzle', 0, 1, 0, 0.01, undefined, 'Curls the tip of the upper beak down over the lower (a parrot’s hook)'),
  def(ownKey('beakTaper'), 'Fullness', 'muzzle', 0, 1, 0.3, 0.01, undefined, 'Low = tapers from the face, high = stays deep until near the tip'),
  def(ownKey('beakTip'), 'Tip roundness', 'muzzle', 0, 1, 0.4, 0.01, undefined, 'Pointed or rounded tip'),
  def(ownKey('beakRidge'), 'Ridge', 'muzzle', 0, 1, 0.4, 0.01, undefined, 'Rounded top or a sharp ridge along the beak'),
  def(ownKey('beakUpper'), 'Upper share', 'muzzle', 0.4, 0.8, 0.58, 0.01, undefined, 'How much of the depth is the upper beak'),
  def(ownKey('beakLowerLength'), 'Lower length', 'muzzle', 0.4, 1, 0.92, 0.01, undefined, 'Length of the lower beak, relative to the upper'),
  def(ownKey('beakSqueeze'), 'Squeeze', 'muzzle', 0, 1, 0.2, 0.01, undefined, 'How thin the beak gets toward the tip (high = a toucan’s narrow bill)'),
  def(ownKey('beakMount'), 'Mount', 'muzzle', 0, 70, 8, 1, 'mm', 'How far the beak’s base stands out of the face'),
  def('cheekSize', 'Fullness', 'cheeks', 0, 70, 26, 1, 'mm', 'From flat to puffy feathered cheeks'),
  def('cheekSpread', 'Spread', 'cheeks', 40, 140, 85, 1, 'mm', 'How wide the cheeks spread over the face'),
  def('cheekHeight', 'Height', 'cheeks', -120, 30, -45, 1, 'mm'),
  def('cheekForward', 'Forward position', 'cheeks', 0, 1, 0.55, 0.01),
  def('cheekDefinition', 'Definition', 'cheeks', 0, 1, 0.3, 0.01, undefined, 'Low = cheeks melt into the face, high = rounder puffs'),
  def('mouthCornerOffset', 'Mouth corner', 'mouth', -60, 40, 0, 1, 'mm', 'Moves the corner of the mouth back (−) or forward (+)'),
]

/**
 * The three bird designs on these bases: slider values (own and shared), beak colours and the rest
 * of the design. Partial designs: the app fills in the defaults.
 */
export const BIRD_PRESETS: Record<string, { name: string; params: Record<string, number>; styles?: Record<string, Record<string, number>>; design: Record<string, unknown> }> = {
  crow: {
    name: 'Crow',
    params: {
      headWidth: 262,
      headHeight: 285,
      headLength: 285,
      beakLength: 150,
      beakDepth: 96,
      beakWidth: 88,
      muzzleVertical: -44,
      beakAngle: 10,
      beakCurve: 14,
      beakHook: 0.12,
      beakTaper: 0.42,
      beakTip: 0.45,
      beakRidge: 0.55,
      beakUpper: 0.58,
      beakLowerLength: 0.9,
      beakSqueeze: 0.2,
      beakMount: 6,
      cheekSize: 24,
      eyeSize: 86,
      eyeAspect: 1,
      eyeSpacing: 176,
      eyeHeight: 30,
      eyeTilt: 4,
      browRidge: 6,
      irisSize: 0.76,
    },
    styles: {
      birdSleek: { headLength: 270, headHeight: 278, muzzleVertical: -30, beakLength: 130, beakUpper: 0.62, beakMount: 48, browRidge: 8 },
      birdFace: { beakWidth: 128, beakDepth: 112, beakLength: 140, beakTip: 0.35, beakRidge: 0.65, beakMount: 0, muzzleVertical: -52, cheekSize: 34, cheekHeight: -40, eyeHeight: 38 },
      birdSleekFace: { headLength: 270, headHeight: 278, beakWidth: 128, beakDepth: 112, beakLength: 132, beakTip: 0.35, beakRidge: 0.65, beakUpper: 0.62, beakMount: 40, muzzleVertical: -44, cheekSize: 34, cheekHeight: -40, eyeHeight: 38, browRidge: 7 },
    },
    design: {
      colors: { base: '#24242b', nose: '#1b1b1f', iris: '#3b2a1f', mouth: '#5a3a3a' },
      beak: { upper: '#2a2a2f', lower: '#2a2a2f', tip: '#141416', tipLength: 0 },
      markings: [],
      fur: { pile: 20, trim: true },
    },
  },
  parrot: {
    name: 'Parrot (macaw)',
    params: {
      headWidth: 280,
      headHeight: 300,
      headLength: 282,
      foreheadBulge: 22,
      beakLength: 112,
      beakDepth: 128,
      beakWidth: 106,
      muzzleVertical: -60,
      beakAngle: 18,
      beakCurve: 8,
      beakHook: 0.95,
      beakTaper: 0.85,
      beakTip: 0.35,
      beakRidge: 0.1,
      beakUpper: 0.64,
      beakLowerLength: 0.56,
      beakSqueeze: 0.05,
      beakMount: 4,
      cheekSize: 32,
      cheekSpread: 95,
      eyeSize: 80,
      eyeAspect: 1,
      eyeSpacing: 182,
      eyeHeight: 40,
      browRidge: 4,
      irisSize: 0.55,
    },
    styles: {
      birdSleek: { headLength: 270, muzzleVertical: -46, beakUpper: 0.68, beakMount: 34, browRidge: 6 },
      birdFace: { beakWidth: 150, beakDepth: 135, beakMount: 0, muzzleVertical: -62, cheekSize: 38, cheekHeight: -45, eyeHeight: 44 },
      birdSleekFace: { headLength: 270, beakWidth: 145, beakDepth: 135, beakUpper: 0.68, beakMount: 28, muzzleVertical: -54, cheekSize: 38, cheekHeight: -45, eyeHeight: 44, browRidge: 6 },
    },
    design: {
      colors: { base: '#cf2a2c', nose: '#ebe0c9', iris: '#e6d27a', mouth: '#4a2b2b' },
      beak: { upper: '#ebe0c9', lower: '#26232a', tip: '#ebe0c9', tipLength: 0 },
      markings: [{ type: 'mask', name: 'White face patch', color: '#f3efe8', size: 0.55, extent: 0.45, pile: 6 }],
      fur: { pile: 18, trim: true },
    },
  },
  toucan: {
    name: 'Toucan',
    params: {
      headWidth: 258,
      headHeight: 282,
      headLength: 275,
      beakLength: 240,
      beakDepth: 136,
      beakWidth: 86,
      muzzleVertical: -32,
      beakAngle: 6,
      beakCurve: 16,
      beakHook: 0.12,
      beakTaper: 0.7,
      beakTip: 0.5,
      beakRidge: 0.4,
      beakUpper: 0.6,
      beakLowerLength: 0.93,
      beakSqueeze: 0.62,
      beakMount: 5,
      cheekSize: 20,
      eyeSize: 78,
      eyeAspect: 1,
      eyeSpacing: 192,
      eyeHeight: 44,
      browRidge: 4,
      irisSize: 0.72,
    },
    styles: {
      birdSleek: { headLength: 265, muzzleVertical: -22, beakLength: 215, beakUpper: 0.63, beakMount: 40, browRidge: 6 },
      birdFace: { beakWidth: 140, beakDepth: 145, beakLength: 220, beakMount: 0, muzzleVertical: -40, cheekSize: 30, eyeHeight: 50 },
      birdSleekFace: { headLength: 265, beakWidth: 135, beakDepth: 145, beakLength: 215, beakUpper: 0.63, beakMount: 34, muzzleVertical: -32, cheekSize: 30, eyeHeight: 50, browRidge: 6 },
    },
    design: {
      colors: { base: '#1d1d22', nose: '#f08a1c', iris: '#2b5fb0', mouth: '#4a2b2b' },
      beak: { upper: '#f39a22', lower: '#ef8a18', tip: '#17171a', tipLength: 0.16 },
      markings: [{ type: 'lowerFace', name: 'White throat', color: '#f4f0e6', size: 0.55, extent: 0.5, pile: 18 }],
      fur: { pile: 16, trim: true },
    },
  },
}

/** A bird design's slider values on one of the bird bases (its own style's changes included). */
export function birdPresetParams(baseId: string, presetId: string): Record<string, number> {
  const pr = BIRD_PRESETS[presetId]
  return { ...pr.params, ...(pr.styles?.[baseId] ?? {}) }
}

function birdBase(id: string, style: BirdStyle, label: string, hint: string): BaseDef {
  return defineBase({
    id,
    label,
    hint,
    shapeDefs,
    mainSliders: {
      head: { main: ['headWidth', 'headHeight', 'headLength'], more: 'More: forehead dome, beak join' },
      muzzle: {
        main: [ownKey('beakLength'), ownKey('beakDepth'), ownKey('beakWidth'), ownKey('beakCurve'), ownKey('beakHook')],
        more: 'More: height on the face, angle, fullness, tip, ridge, lower beak, squeeze, mount',
      },
      cheeks: { main: ['cheekSize', 'cheekSpread', 'cheekHeight'], more: 'More: forward position, definition' },
    },
    toony: Object.fromEntries(Object.keys(BIRD_PRESETS).map((k) => [k, birdPresetParams(id, k)])),
    build: (params, opts, tables) => new BirdHead(style, id, params, opts, tables as HeadTables | undefined),
  })
}

export const birdRoundBase = birdBase('birdRound', 'round', 'Bird A · Round', 'Toony bird: a round head with the beak set on the front of the face.')
export const birdSleekBase = birdBase('birdSleek', 'sleek', 'Bird B · Sleek', 'Toony bird: the forehead slopes down into the beak, like a crow’s.')
export const birdFaceBase = birdBase('birdFace', 'face', 'Bird C · Beak face', 'Toony bird: a big cartoon beak that spans the lower face.')
export const birdSleekFaceBase = birdBase('birdSleekFace', 'sleekFace', 'Bird B+C · Sleek beak face', 'Toony bird: Sleek’s tapered face with Beak face’s wide beak.')
