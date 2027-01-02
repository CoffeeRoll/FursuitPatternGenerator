import type { Design } from './design'
import { PARAM_DEF_MAP } from './params'
import { scaleParams, scaleSizes } from './scaleToFit'

// Presets (and a new head) sized for the wearer as they load.

/** The wearer the presets and the bases' defaults are made for: the default measurements. */
export const DESIGN_WEARER = {
  circumference: PARAM_DEF_MAP.wearerCircumference.default,
  eyeSpacing: PARAM_DEF_MAP.wearerEyeSpacing.default,
}

export interface WearerSize {
  circumference: number
  eyeSpacing: number
}

const clampSpacing = (v: number) => {
  const d = PARAM_DEF_MAP.eyeSpacing
  return Math.min(d.max, Math.max(d.min, v))
}

/**
 * A design made for the default wearer (a preset, or a base's generic head) sized for this wearer:
 * every size scaled by their head round over the default's, since the wearer model (and where their
 * eyes sit under the top) grows in proportion to it. The eye openings keep their place beside the
 * wearer's eyes rather than spreading with the head: the wearer's eye spacing is measured on its
 * own, so the openings' middles sit as far (scaled) beside this wearer's eyes as the preset's sit
 * beside the default wearer's. The wearer's measurements are set on the design.
 */
export function sizedForWearer(design: Design, wearer: WearerSize): Design {
  const s = wearer.circumference / DESIGN_WEARER.circumference
  const p0 = design.params
  const fit = { wearerCircumference: wearer.circumference, wearerEyeSpacing: wearer.eyeSpacing }
  const spacing = clampSpacing(wearer.eyeSpacing + s * (p0.eyeSpacing - DESIGN_WEARER.eyeSpacing))
  if (Math.abs(s - 1) < 1e-6) return { ...design, params: { ...p0, ...fit, eyeSpacing: spacing } }
  return {
    ...design,
    params: { ...scaleParams(p0, s, design.base).params, ...fit, eyeSpacing: spacing },
    // The right ear's own sizes (when it has them) scale with the head.
    earRight: design.earRight && scaleSizes(design.earRight, s, design.base),
  }
}
