import type { ParamKey } from '../model/params'

/** Body measurements that come with a how-to card (the i next to their slider, see `MeasureGuide`). */
export type MeasureId = 'headCircumference' | 'eyeSpacing' | 'handLength' | 'handWidth'

/** Each measurement's name and a one-line reminder of where to take it. */
export const MEASURES: Record<MeasureId, { label: string; hint: string }> = {
  headCircumference: { label: 'Head circumference', hint: 'Around your head, just above the eyebrows and the tops of the ears' },
  eyeSpacing: { label: 'Eye spacing', hint: 'Between the centres of your pupils (PD on a glasses prescription)' },
  handLength: { label: 'Hand length', hint: 'Wrist crease to the tip of the middle finger' },
  handWidth: { label: 'Hand width', hint: 'Across the knuckles, without the thumb' },
}

/** The head sliders that are body measurements. */
const PARAM_GUIDES: Partial<Record<ParamKey, MeasureId>> = {
  wearerCircumference: 'headCircumference',
  wearerEyeSpacing: 'eyeSpacing',
}

/** The how-to card for a head slider, when it is a body measurement. */
export function measureFor(key: ParamKey): MeasureId | undefined {
  return PARAM_GUIDES[key]
}

/** “190 mm · 7.5"” */
export function mmIn(v: number): string {
  return `${Math.round(v)} mm · ${(v / 25.4).toFixed(1)}"`
}
