import type { ParamKey } from '../model/params'

/** Body measurements that come with a how-to card (the i next to their slider, see `MeasureGuide`). */
export type MeasureId = 'headCircumference' | 'eyeSpacing' | 'handLength' | 'handWidth'

/** The head sliders that are body measurements. */
const PARAM_GUIDES: Partial<Record<ParamKey, MeasureId>> = {
  wearerCircumference: 'headCircumference',
  wearerEyeSpacing: 'eyeSpacing',
}

/** The how-to card for a head slider, when it is a body measurement. */
export function measureFor(key: ParamKey): MeasureId | undefined {
  return PARAM_GUIDES[key]
}
