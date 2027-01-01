/**
 * "Scale to fit": grow or shrink the whole head evenly until the wearer has a
 * chosen amount of room inside the foam.
 */
import { baseDef } from './bases'
import type { BaseId, HeadBase } from './headBase'
import { type HeadParams, type ParamDef, type ParamKey } from './params'
import { buildEyeRing, buildNeck } from './regions'
import { mirrorRing } from './paramPath'
import { measureClearance } from './fit'

/** Sizes that scale with the head: every length except the fit settings and the follow-me eye depth (a mechanism, not a shape). */
const scaledCache = new Map<string, ParamDef[]>()

/** The sliders that are sizes (scaled with the head) on a base. */
function scaledDefs(base?: BaseId): ParamDef[] {
  const def = baseDef(base)
  let out = scaledCache.get(def.id)
  if (!out) {
    out = def.paramDefs.filter((d) => d.unit === 'mm' && d.group !== 'fit' && d.key !== 'followMeDepth')
    scaledCache.set(def.id, out)
  }
  return out
}

export const SCALE_MIN = 0.7
export const SCALE_MAX = 1.5

function snap(v: number, def: ParamDef): number {
  const s = Math.round(v / def.step) * def.step
  return Math.min(def.max, Math.max(def.min, Number(s.toFixed(4))))
}

/** Every size scaled by `s` (snapped to the slider steps); lists sizes held back by a slider limit. */
export function scaleParams(params: HeadParams, s: number, base?: BaseId): { params: HeadParams; limited: ParamKey[] } {
  const out = { ...params }
  const limited: ParamKey[] = []
  for (const def of scaledDefs(base)) {
    const want = params[def.key] * s
    out[def.key] = snap(want, def)
    if (Math.abs(out[def.key] - want) > def.step) limited.push(def.key)
  }
  return { params: out, limited }
}

/** Sizes among some values (such as the right ear's own shape) scaled by `s`, the same way as scaleParams. */
export function scaleSizes<T extends Partial<HeadParams>>(values: T, s: number, base?: BaseId): T {
  const out = { ...values }
  for (const def of scaledDefs(base)) {
    const v = values[def.key]
    if (typeof v === 'number') (out as Partial<HeadParams>)[def.key] = snap(v * s, def)
  }
  return out
}

/** Smallest gap between the foam and the wearer for these params on that base (no fur or design needed). */
export function clearanceFor(params: HeadParams, base?: BaseId): number {
  return modelClearance(baseDef(base).build(params, {}))
}

/** `clearanceFor` on a head already built. */
export function modelClearance(model: HeadBase): number {
  const eye = buildEyeRing(model)
  return measureClearance(model, [[eye], [mirrorRing(eye)], ...buildNeck(model)], 60, 48).min
}

export interface ScaleToFit {
  /** Overall scale applied (1 = unchanged). */
  scale: number
  params: HeadParams
  /** Smallest gap after scaling (mm). */
  clearance: number
  /** False when the target could not be reached inside the size limits. */
  reached: boolean
  /** Sizes that hit a slider limit. */
  limited: ParamKey[]
}

/**
 * Smallest even scale that leaves at least `target` mm between the foam and
 * the wearer (shrinks the head when it has more room than that). The wearer
 * sits a fixed distance under the top and in front of the back of the foam,
 * so the room there does not grow with the head; a target above it cannot be
 * reached and the head is grown only as far as still helps.
 */
export function scaleToFit(params: HeadParams, target: number, base?: BaseId): ScaleToFit {
  const at = (s: number) => clearanceFor(scaleParams(params, s, base).params, base)
  const result = (s: number, reached: boolean): ScaleToFit => {
    const { params: p, limited } = scaleParams(params, s, base)
    return { scale: s, params: p, clearance: clearanceFor(p, base), reached, limited }
  }
  let lo = SCALE_MIN
  let hi = SCALE_MAX
  const cHi = at(hi)
  if (cHi < target) {
    // Unreachable: grow only until the gap stops improving.
    const best = cHi - 0.5
    if (at(1) >= best) return result(1, false)
    lo = 1
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2
      if (at(mid) >= best) hi = mid
      else lo = mid
    }
    return result(hi, false)
  }
  if (at(lo) >= target) return result(lo, true)
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2
    if (at(mid) >= target) hi = mid
    else lo = mid
  }
  // Settle on a round percentage that still fits.
  let s = Math.ceil(hi * 200) / 200
  if (at(s) < target) s = hi
  return result(s, true)
}
