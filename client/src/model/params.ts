/**
 * Shape parameters for the parametric head. Every slider in the editor maps to
 * one entry here. All lengths are millimetres, angles are degrees and the
 * remaining values are unitless 0..1 style factors.
 */
export interface HeadParams {
  // Head / cranium
  headWidth: number
  headHeight: number
  headLength: number
  craniumRoundness: number
  upperHeadWidth: number
  lowerHeadWidth: number
  lowerTaper: number
  foreheadBulge: number
  stopSharpness: number

  // Muzzle
  muzzleLength: number
  muzzleWidth: number
  muzzleHeight: number
  muzzleTaper: number
  muzzleVertical: number
  muzzleSlope: number
  muzzleBoxiness: number
  muzzleTipRound: number
  chinRecede: number
  jawDrop: number
  whiskerPads: number

  // Nose
  noseWidth: number
  noseHeight: number
  noseProtrusion: number
  noseShape: number

  // Eyes & brow
  eyeSize: number
  eyeAspect: number
  eyeSpacing: number
  eyeHeight: number
  eyeTilt: number
  eyeAlmond: number
  eyeTeardrop: number
  eyeInnerCorner: number
  eyeOuterCorner: number
  eyeUpperLid: number
  eyeLowerLid: number
  eyeUpperPeak: number
  eyeLowerPeak: number
  eyeDepth: number
  irisSize: number
  browRidge: number
  followMeDepth: number

  // Cheeks
  cheekSize: number
  cheekSpread: number
  cheekHeight: number
  cheekForward: number
  cheekTuft: number
  cheekDefinition: number

  // Mouth (upper lip, moving jaw, teeth, tongue)
  mouthCornerOffset: number
  philtrumLength: number
  lipCurve: number
  lipWidth: number
  lipPuff: number
  mouthDepth: number
  jawHingeBack: number
  toothSize: number
  fangSize: number
  tongueLength: number
  tongueWidth: number

  // Ears
  earHeight: number
  earWidth: number
  earPointiness: number
  earCup: number
  earTipLean: number
  earInnerCurve: number
  earOuterCurve: number
  earInnerPeak: number
  earOuterPeak: number
  earNotch: number
  earNotchAt: number
  earSpread: number
  earPosition: number
  earTiltOut: number
  earTiltBack: number
  earRotation: number
  earWrap: number
  earWrapTip: number

  // Fit / construction
  foamThickness: number
  wearerCircumference: number
  /** The wearer's pupillary distance: between the centres of the pupils (mm). */
  wearerEyeSpacing: number
  wearerOffsetY: number
  wearerOffsetZ: number
  neckOpeningExtra: number
}

export type ParamKey = keyof HeadParams

export interface ParamDef {
  key: ParamKey
  label: string
  group: ParamGroup
  min: number
  max: number
  step: number
  default: number
  unit?: 'mm' | 'deg' | '%'
  hint?: string
}

export type ParamGroup = 'head' | 'muzzle' | 'nose' | 'eyes' | 'cheeks' | 'mouth' | 'ears' | 'fit'

export const PARAM_GROUPS: { id: ParamGroup; label: string }[] = [
  { id: 'head', label: 'Head' },
  { id: 'muzzle', label: 'Muzzle & Jaw' },
  { id: 'nose', label: 'Nose' },
  { id: 'eyes', label: 'Eyes & Brow' },
  { id: 'cheeks', label: 'Cheeks' },
  { id: 'mouth', label: 'Mouth, Teeth & Tongue' },
  { id: 'ears', label: 'Ears' },
  { id: 'fit', label: 'Fit & Construction' },
]

const d = (
  key: ParamKey,
  label: string,
  group: ParamGroup,
  min: number,
  max: number,
  def: number,
  step: number,
  unit?: ParamDef['unit'],
  hint?: string,
): ParamDef => ({ key, label, group, min, max, default: def, step, unit, hint })

export const PARAM_DEFS: ParamDef[] = [
  d('headWidth', 'Width', 'head', 200, 340, 250, 1, 'mm', 'Widest side-to-side size of the skull'),
  d('headHeight', 'Height', 'head', 220, 380, 285, 1, 'mm', 'Top of head to the bottom of the jaw line'),
  d('headLength', 'Length (skull)', 'head', 220, 360, 275, 1, 'mm', 'Front-to-back length of the skull, muzzle excluded'),
  d('craniumRoundness', 'Roundness', 'head', 0, 1, 0.75, 0.01, undefined, 'Low = boxy, high = round'),
  d('upperHeadWidth', 'Crown width', 'head', 0.7, 1.15, 0.92, 0.01, undefined, 'Width of the upper head relative to the widest point'),
  d('lowerHeadWidth', 'Jowl width', 'head', 0.7, 1.2, 0.95, 0.01, undefined, 'Width of the lower head / jowls'),
  d('lowerTaper', 'Lower taper', 'head', 0, 1, 0.45, 0.01, undefined, 'Tucks the head in below the cheeks toward the neck opening instead of a wide, flat bottom. Above about 0.5 it also lifts the underside toward the chin for a clean jaw line'),
  d('foreheadBulge', 'Forehead dome', 'head', -10, 40, 10, 1, 'mm', 'Toony domed forehead'),
  d('stopSharpness', 'Stop sharpness', 'head', 0, 1, 0.35, 0.01, undefined, 'How sharply the forehead meets the muzzle'),

  d('muzzleLength', 'Length', 'muzzle', 0, 240, 110, 1, 'mm', 'How far the muzzle sticks out from the face'),
  d('muzzleWidth', 'Width', 'muzzle', 60, 210, 125, 1, 'mm'),
  d('muzzleHeight', 'Height', 'muzzle', 50, 180, 105, 1, 'mm'),
  d('muzzleTaper', 'Taper', 'muzzle', 0.3, 1.15, 0.72, 0.01, undefined, 'Tip size relative to the base'),
  d('muzzleVertical', 'Vertical position', 'muzzle', -110, 30, -45, 1, 'mm'),
  d('muzzleSlope', 'Nose bridge slope', 'muzzle', -25, 25, 0, 0.5, 'deg', 'Positive tips the nose up'),
  d('muzzleBoxiness', 'Boxiness', 'muzzle', 0, 1, 0.3, 0.01),
  d('muzzleTipRound', 'Tip roundness', 'muzzle', 0, 1, 0.5, 0.01, undefined, 'Blunt vs rounded front of the snout'),
  d('chinRecede', 'Chin recede', 'muzzle', 0, 1, 0.45, 0.01, undefined, 'How far the chin sits behind the nose'),
  d('jawDrop', 'Jaw depth', 'muzzle', -20, 70, 15, 1, 'mm', 'Deepens the lower jaw toward the throat'),
  d('whiskerPads', 'Whisker pads', 'muzzle', 0, 1, 0.3, 0.01),

  d('noseWidth', 'Width', 'nose', 20, 120, 58, 1, 'mm'),
  d('noseHeight', 'Height', 'nose', 15, 90, 38, 1, 'mm'),
  d('noseProtrusion', 'Protrusion', 'nose', 0, 35, 12, 1, 'mm'),
  d('noseShape', 'Triangle ↔ round', 'nose', 0, 1, 0.6, 0.01, undefined, '0 = round button, 1 = canine triangle'),

  d('eyeSize', 'Size', 'eyes', 20, 150, 88, 1, 'mm', 'Eye width'),
  d('eyeAspect', 'Height / width', 'eyes', 0.3, 1.4, 0.88, 0.01),
  d('eyeSpacing', 'Spacing', 'eyes', 40, 220, 134, 1, 'mm', 'Distance between eye centres (front view)'),
  d('eyeHeight', 'Height', 'eyes', -40, 100, 32, 1, 'mm', 'Eye centre height (front view)'),
  d('eyeTilt', 'Tilt', 'eyes', -30, 45, 6, 0.5, 'deg', 'Positive raises the outer corner'),
  d('eyeAlmond', 'Corners', 'eyes', -0.6, 1, 0.15, 0.01, undefined, 'Low = rounded-square, 0 = oval, high = pointed almond'),
  d('eyeTeardrop', 'Teardrop', 'eyes', -1, 1, 0, 0.01, undefined, 'Positive points the inner corner and rounds the outer one; negative the other way round'),
  d('eyeInnerCorner', 'Inner corner height', 'eyes', -0.8, 0.8, 0, 0.01, undefined, 'Raises (+) or lowers (−) the corner by the nose, as a fraction of the eye’s half-height'),
  d('eyeOuterCorner', 'Outer corner height', 'eyes', -0.8, 0.8, 0, 0.01, undefined, 'Raises (+) or lowers (−) the outer corner'),
  d('eyeUpperLid', 'Upper lid', 'eyes', 0, 1.4, 1, 0.01, undefined, 'How far the upper lid arches above the corners: 0 is a straight lid'),
  d('eyeLowerLid', 'Lower lid', 'eyes', 0, 1.4, 1, 0.01, undefined, 'How far the lower lid dips below the corners: 0 is a straight lid'),
  d('eyeUpperPeak', 'Upper lid peak', 'eyes', -0.8, 0.8, 0, 0.01, undefined, 'Where the upper lid is highest: − toward the nose, + toward the outer corner'),
  d('eyeLowerPeak', 'Lower lid peak', 'eyes', -0.8, 0.8, 0, 0.01, undefined, 'Where the lower lid is lowest: − toward the nose, + toward the outer corner'),
  d('eyeDepth', 'Socket depth', 'eyes', -10, 20, 3, 0.5, 'mm'),
  d('irisSize', 'Iris size', 'eyes', 0.2, 0.95, 0.66, 0.01),
  d('browRidge', 'Brow ridge', 'eyes', 0, 30, 5, 0.5, 'mm'),
  d('followMeDepth', 'Follow-me depth', 'eyes', 4, 30, 10, 0.5, 'mm', 'How far the flat eye sits behind the eye opening, in its socket. Deeper gives a stronger effect; about 10 mm is typical (follow-me eyes only)'),

  d('cheekSize', 'Fullness', 'cheeks', 0, 70, 24, 1, 'mm'),
  d('cheekSpread', 'Spread', 'cheeks', 40, 140, 80, 1, 'mm'),
  d('cheekHeight', 'Height', 'cheeks', -120, 30, -45, 1, 'mm'),
  d('cheekForward', 'Forward position', 'cheeks', 0, 1, 0.5, 0.01),
  d('cheekTuft', 'Cheek tufts', 'cheeks', 0, 1, 0, 0.01, undefined, 'Swept-back points for fox / cat ruffs'),
  d('cheekDefinition', 'Definition', 'cheeks', 0, 1, 0.25, 0.01, undefined, 'Low = cheeks blend softly into the head, high = distinct, rounded cheek pads'),

  d('mouthCornerOffset', 'Mouth corner', 'mouth', -60, 40, 0, 1, 'mm', 'Moves the corner of the mouth back (−) or forward (+) along the muzzle'),
  d('philtrumLength', 'Philtrum', 'mouth', 0, 40, 7, 0.5, 'mm', 'Gap between the bottom of the nose and where the upper lip splits into its two curves (the :3)'),
  d('lipCurve', 'Lip curve', 'mouth', 0, 30, 8, 0.5, 'mm', 'How far the two curves of the upper lip dip below the split'),
  d('lipWidth', 'Lip width', 'mouth', 0.5, 1.6, 1, 0.01, undefined, 'Width of the upper lip curves, relative to the nose'),
  d('lipPuff', 'Lip puff', 'mouth', 0, 1, 0.5, 0.01, undefined, 'How much the upper lip pads bulge over the lower lip (above 0.5 the fur over them needs more stretch)'),
  d('mouthDepth', 'Mouth depth', 'mouth', 8, 70, 30, 1, 'mm', 'How deep the lower mouth lining sags (moving jaw)'),
  d('jawHingeBack', 'Hinge position', 'mouth', 10, 140, 55, 1, 'mm', 'Distance of the jaw hinge behind the mouth corner'),
  d('toothSize', 'Tooth size', 'mouth', 4, 25, 9, 0.5, 'mm'),
  d('fangSize', 'Fang size', 'mouth', 8, 45, 20, 0.5, 'mm'),
  d('tongueLength', 'Tongue length', 'mouth', 0.3, 1, 0.7, 0.01, undefined, 'Fraction of the mouth length'),
  d('tongueWidth', 'Tongue width', 'mouth', 0.3, 0.95, 0.65, 0.01, undefined, 'Fraction of the mouth width'),

  d('earHeight', 'Height', 'ears', 40, 280, 125, 1, 'mm'),
  d('earWidth', 'Width', 'ears', 40, 170, 100, 1, 'mm'),
  d('earPointiness', 'Pointiness', 'ears', 0, 1, 0.6, 0.01),
  d('earCup', 'Cup depth', 'ears', 0, 1, 0.5, 0.01),
  d('earTipLean', 'Tip lean', 'ears', -0.8, 0.8, 0, 0.01, undefined, 'Moves the tip toward the outer edge (+) or toward the middle of the head (−), as a fraction of half the ear’s width'),
  d('earInnerCurve', 'Inner edge curve', 'ears', -0.6, 0.6, 0, 0.01, undefined, 'The edge nearer the middle of the head: + bows it out, − curves it in'),
  d('earOuterCurve', 'Outer edge curve', 'ears', -0.6, 0.6, 0, 0.01, undefined, 'The edge farther from the middle of the head: + bows it out, − curves it in'),
  d('earInnerPeak', 'Inner curve height', 'ears', 0.15, 0.85, 0.45, 0.01, undefined, 'Where the inner edge curves most, as a fraction of the ear’s height'),
  d('earOuterPeak', 'Outer curve height', 'ears', 0.15, 0.85, 0.45, 0.01, undefined, 'Where the outer edge curves most, as a fraction of the ear’s height'),
  d('earNotch', 'Notch', 'ears', -0.7, 0.7, 0, 0.01, undefined, 'A nick in the edge: + in the outer edge, − in the inner edge; how deep, as a fraction of the width there'),
  d('earNotchAt', 'Notch height', 'ears', 0.15, 0.9, 0.6, 0.01, undefined, 'Where the notch is, as a fraction of the ear’s height'),
  d('earSpread', 'Spread', 'ears', 15, 140, 74, 1, 'mm', 'Distance of each ear from the centre line'),
  d('earPosition', 'Front / back', 'ears', -1, 1, -0.25, 0.01),
  d('earTiltOut', 'Tilt outward', 'ears', -20, 100, 18, 0.5, 'deg'),
  d('earTiltBack', 'Tilt back', 'ears', -30, 70, 12, 0.5, 'deg'),
  d('earRotation', 'Turn outward', 'ears', -45, 90, 18, 0.5, 'deg'),
  d('earWrap', 'Wrap at the base', 'ears', 0, 40, 10, 1, 'mm', 'How far the back fur wraps round the edge onto the front of the ear at its base, measured from the nearest point of the edge'),
  d('earWrapTip', 'Wrap near the tip', 'ears', 0, 60, 20, 1, 'mm', 'How far the back fur wraps onto the front near the tip, curling round the top as round the sides; the inner ear ends where the borders meet'),

  d('foamThickness', 'Foam thickness', 'fit', 6, 26, 12.7, 0.1, 'mm', 'Thickness of the foam base walls. Foam pattern pieces are sized for it.'),
  d('wearerCircumference', 'Head circumference', 'fit', 480, 660, 570, 1, 'mm', 'Around your head, just above the eyebrows and the tops of the ears'),
  d('wearerEyeSpacing', 'Eye spacing', 'fit', 50, 80, 63, 1, 'mm', 'Between the centres of your pupils (PD on a glasses prescription)'),
  d('wearerOffsetY', 'Height offset', 'fit', -80, 80, 0, 1, 'mm', 'Moves your head up (+) or down (−) from where it rests against the top of the foam'),
  d('wearerOffsetZ', 'Front/back offset', 'fit', -80, 80, 0, 1, 'mm', 'Moves your head forward (+) or back (−) from where it rests against the back of the foam'),
  d('neckOpeningExtra', 'Neck opening ease', 'fit', 0, 80, 25, 1, 'mm', 'Extra room around the wearer’s head at the opening'),
]

export const PARAM_DEF_MAP: Record<ParamKey, ParamDef> = Object.fromEntries(
  PARAM_DEFS.map((p) => [p.key, p]),
) as Record<ParamKey, ParamDef>

export function defaultParams(): HeadParams {
  return Object.fromEntries(PARAM_DEFS.map((p) => [p.key, p.default])) as unknown as HeadParams
}

/** Fill in missing keys and clamp everything into its slider range. */
/** Parameters that were renamed: new key -> the key older saved designs use. */
const LEGACY_KEYS: Partial<Record<keyof HeadParams, string>> = { followMeDepth: 'eyeConcavity' }

export function sanitizeParams(input: Partial<Record<string, unknown>> | undefined): HeadParams {
  const out = defaultParams()
  if (!input) return out
  for (const def of PARAM_DEFS) {
    const raw = input[def.key] ?? input[LEGACY_KEYS[def.key] ?? '']
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      out[def.key] = Math.min(def.max, Math.max(def.min, raw))
    }
  }
  return out
}
