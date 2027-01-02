/**
 * "Scale to fit": grow or shrink the whole head evenly until it fits the wearer: a chosen amount
 * of room inside the foam, and the eye openings in front of their eyes.
 */
import { baseDef } from './bases'
import type { BaseId, HeadBase } from './headBase'
import { type HeadParams, type ParamDef, type ParamKey } from './params'
import { buildEyeRing, buildHood, buildNeck } from './regions'
import { mirrorRing } from './paramPath'
import { measureClearance } from './fit'
import { EYES_BELOW_OPENING } from './mannequin'
import { openingAboveEyes } from './vision'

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
  return measureClearance(model, [[eye], [mirrorRing(eye)], ...buildNeck(model), ...buildHood(model)], 60, 48).min
}

export interface ScaleToFit {
  /** Overall scale applied (1 = unchanged). */
  scale: number
  params: HeadParams
  /** Smallest gap after scaling (mm). */
  clearance: number
  /** False when the room asked for could not be reached inside the size limits. */
  reached: boolean
  /** Sizes that hit a slider limit. */
  limited: ParamKey[]
  /** How far the middle of the eye openings sits above the wearer's eyes after scaling (mm; below is negative). */
  eyes: number
}

/**
 * Where Scale to fit puts the middle of the eye openings: this far above the wearer's eyes (mm),
 * where the wearer looks out through the lower middle of each opening...
 */
export const EYE_TARGET = EYES_BELOW_OPENING
/**
 * ...unless it is already within this of there (mm): a head that fits is left as it is. Every preset
 * sized for a wearer from 480 to 660 mm round is within it; a head made for the default wearer is not,
 * on a wearer with a head round 30 mm or so bigger.
 */
export const EYE_TOLERANCE = 8

/** Whether the eye openings sit near enough in front of the wearer's eyes (see `EYE_TARGET`). */
export function eyesLinedUp(above: number): boolean {
  return Math.abs(above - EYE_TARGET) <= EYE_TOLERANCE
}

/**
 * The head scaled evenly by `s` (every size, see `scaleParams`), except that the eye openings keep
 * their place beside the wearer's eyes rather than spreading with the head: their middles sit
 * `s` times as far beside the wearer's eyes as before (the wearer's eye spacing does not scale).
 */
export function scaleHead(params: HeadParams, s: number, base?: BaseId): { params: HeadParams; limited: ParamKey[] } {
  const r = scaleParams(params, s, base)
  const w = params.wearerEyeSpacing
  const d = baseDef(base).paramDefMap.eyeSpacing
  if (d) r.params.eyeSpacing = snap(w + s * (params.eyeSpacing - w), d)
  return r
}

const clampScale = (s: number) => Math.min(SCALE_MAX, Math.max(SCALE_MIN, s))

/**
 * Smallest even scale that leaves at least `target` mm between the foam and the wearer (the head
 * shrinks when it has more room than that). The wearer sits a fixed distance under the top and in
 * front of the back of the foam, so the room there does not grow with the head; a target above it
 * cannot be reached and the head is grown only as far as still helps.
 */
export function scaleForRoom(params: HeadParams, target: number, base?: BaseId): { scale: number; reached: boolean } {
  const at = (s: number) => clearanceFor(scaleHead(params, s, base).params, base)
  let lo = SCALE_MIN
  let hi = SCALE_MAX
  const cHi = at(hi)
  if (cHi < target) {
    // Unreachable: grow only until the gap stops improving.
    const best = cHi - 0.5
    if (at(1) >= best) return { scale: 1, reached: false }
    lo = 1
    for (let i = 0; i < 9; i++) {
      const mid = (lo + hi) / 2
      if (at(mid) >= best) hi = mid
      else lo = mid
    }
    return { scale: hi, reached: false }
  }
  if (at(lo) >= target) return { scale: lo, reached: true }
  for (let i = 0; i < 9; i++) {
    const mid = (lo + hi) / 2
    if (at(mid) >= target) hi = mid
    else lo = mid
  }
  // Settle on a round percentage that still fits.
  let s = Math.ceil(hi * 200) / 200
  if (at(s) < target) s = hi
  return { scale: s, reached: true }
}

/** How far the eye openings sit above the wearer's eyes on the head scaled by `s`. */
function eyesAt(params: HeadParams, s: number, base?: BaseId): number {
  return openingAboveEyes(baseDef(base).build(scaleHead(params, s, base).params, {}))
}

/**
 * The even scale that brings the middle of the eye openings to `EYE_TARGET` above the wearer's
 * eyes. The wearer hangs a fixed distance under the top of the foam, so a bigger head brings the
 * openings down in front of their eyes (about a millimetre for every 0.7% for a usual head).
 */
export function scaleForEyes(params: HeadParams, base?: BaseId, above0 = eyesAt(params, 1, base)): number {
  let s0 = 1
  let d0 = above0
  if (Math.abs(d0 - EYE_TARGET) < 1) return 1
  let s1 = clampScale(1 + (d0 - EYE_TARGET) / 140)
  let d1 = eyesAt(params, s1, base)
  for (let i = 0; i < 4 && Math.abs(d1 - EYE_TARGET) > 1; i++) {
    const slope = (d1 - d0) / (s1 - s0)
    // The openings should come down as the head grows; if they don't, scaling can't line them up.
    if (!(slope < -1)) break
    const s2 = clampScale(s1 + (EYE_TARGET - d1) / slope)
    if (Math.abs(s2 - s1) < 1e-4) break
    s0 = s1
    d0 = d1
    s1 = s2
    d1 = eyesAt(params, s1, base)
  }
  return Math.round(s1 * 1000) / 1000
}

/**
 * Scale to fit: the head scaled evenly (see `scaleHead`) so the wearer has at least `target` mm of
 * room and the eye openings sit in front of their eyes. A head that already fits both ways is left
 * as it is. Otherwise the openings are brought to `EYE_TARGET` above the wearer's eyes, grown
 * further if the room needs it (which brings the openings down; Line up the eyes then moves them).
 */
export function scaleToFit(params: HeadParams, target: number, base?: BaseId): ScaleToFit {
  const result = (s: number, reached: boolean): ScaleToFit => {
    const { params: p, limited } = scaleHead(params, s, base)
    const model = baseDef(base).build(p, {})
    return { scale: s, params: p, clearance: modelClearance(model), reached, limited, eyes: openingAboveEyes(model) }
  }
  const model = baseDef(base).build(params, {})
  const room = modelClearance(model)
  const above = openingAboveEyes(model)
  if (room >= target && eyesLinedUp(above)) return { scale: 1, params, clearance: room, reached: true, limited: [], eyes: above }
  const forEyes = scaleForEyes(params, base, above)
  // Growing only adds room; shrinking, or a head short of room, needs the room's own scale.
  const forRoom = room >= target && forEyes >= 1 ? null : scaleForRoom(params, target, base)
  // The room is a must; past what it needs, the eyes decide.
  if (!forRoom || forEyes >= forRoom.scale) return result(forEyes, forRoom?.reached ?? true)
  return result(forRoom.scale, forRoom.reached)
}
