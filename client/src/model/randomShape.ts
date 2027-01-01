import { baseDef, baseDefaults } from './bases'
import type { BaseId, HeadBase } from './headBase'
import type { HeadParams } from './params'
import { checkShape, type ShapeProblem } from './shapeCheck'
import { TIGHT } from './fit'
import { SCALE_MAX, modelClearance as clearance, scaleParams } from './scaleToFit'
import { alignEyes, firstGuessLineUp, seesAhead } from './vision'

/**
 * Start › Presets › Random variation: every shape slider nudged a little around the current
 * design, as many times as it takes (within a few tries) to give a head that can be built: one
 * that does not fold through itself and keeps foam between the eye openings (see `checkShape`).
 * With `keepFit` the wearer must also still fit: room inside the foam, and eyes that look out
 * through the eye openings, the head grown and the face moved to keep them so where needed.
 */

const KEEP_FIT_KEY = 'fursuit-designer:random-keep-fit'

/** Whether Random variation keeps fitting the wearer (saved in this browser; off unless turned on). */
export function loadKeepFit(): boolean {
  try {
    return localStorage.getItem(KEEP_FIT_KEY) === 'on'
  } catch {
    return false
  }
}

export function saveKeepFit(on: boolean) {
  try {
    localStorage.setItem(KEEP_FIT_KEY, on ? 'on' : 'off')
  } catch {
    /* ignore */
  }
}

/** How far one nudge may move a slider, as a share of its whole range (either way, half of it). */
export const NUDGE = 0.35
/** Tries before giving up; later tries nudge less (shares of a full nudge, try by try). */
const TRY_SHARE = [1, 1, 0.7, 0.7, 0.5, 0.5, 0.35, 0.35, 0.25, 0.25, 0.18, 0.18, 0.12, 0.12, 0.08, 0.08]
export const MAX_TRIES = TRY_SHARE.length
/** The share of the sliders each try nudges (the rest stay as they are): fewer on later tries. */
const TRY_SLIDERS = [1, 1, 1, 0.7, 0.7, 0.5, 0.5, 0.35, 0.35, 0.25, 0.25, 0.15, 0.15, 0.1, 0.1, 0.1]
/** The time (ms) after which no new try starts (not counting making the design fit first). */
const BUDGET = 3000
/**
 * With `keepFit`: the sliders that place the eye openings over the wearer's eyes move this share
 * of a full nudge, so most variations still line up without moving the face back.
 */
const EYE_NUDGE = 0.3
const EYE_KEYS: (keyof HeadParams)[] = ['eyeHeight', 'eyeSpacing', 'eyeSize']

export interface RandomShapeOptions {
  keepFit: boolean
  /** A number in [0, 1); Math.random unless given (the tests seed it). */
  random?: () => number
}

export type RandomMiss = ShapeProblem | 'fit' | 'vision'

export interface RandomShape {
  /** The new sliders, or null when no try gave a head that passes (the design stays as it was). */
  params: HeadParams | null
  tries: number
  /** Why each try that failed did (in order). */
  misses: RandomMiss[]
  /** With `keepFit`: how much the head was grown to make room for the wearer (1 = not at all). */
  grown: number
  /** With `keepFit`: true when the face was moved (or the eyes resized) to line the eyes up again. */
  lined: boolean
  /** False when no variation passed and `params` is only the design made to fit the wearer. */
  varied: boolean
}

/** How a try nudges the sliders (see `nudgeParams`). */
export interface Nudge {
  /** Up to this share of a slider's range either way. */
  amount: number
  /** Around these values (the design's own unless given). */
  centre?: HeadParams
  /** The share of the sliders that move (each one by chance); 1 unless given. */
  sliders?: number
  /** These sliders move only `gentleShare` as far. */
  gentle?: (keyof HeadParams)[]
  gentleShare?: number
}

/**
 * Shape sliders nudged up to `amount` of their range either way around `centre`, snapped to their
 * steps (the wearer's measurements and the ear notch stay as they are).
 */
export function nudgeParams(params: HeadParams, base: BaseId | undefined, nudge: Nudge, random: () => number): HeadParams {
  const { amount, centre = params, sliders = 1, gentle = [], gentleShare = 1 } = nudge
  const out = { ...params }
  for (const def of baseDef(base).paramDefs) {
    if (def.group === 'fit' || def.key === 'earNotch') continue
    const moves = random() < sliders
    const r = random()
    if (!moves && centre === params) continue
    const span = def.max - def.min
    const c = (centre[def.key] as number) ?? def.default
    const v = c + (moves ? (r - 0.5) * span * amount * (gentle.includes(def.key) ? gentleShare : 1) : 0)
    out[def.key] = Math.round(Math.min(def.max, Math.max(def.min, v)) / def.step) * def.step
  }
  return out
}

/**
 * The head grown evenly just enough to leave `TIGHT` mm round the wearer (never shrunk): null
 * when even the largest scale does not.
 */
function grownToFit(params: HeadParams, base: BaseId | undefined, room: number): { params: HeadParams; scale: number } | null {
  const build = (s: number) => scaleParams(params, s, base).params
  const roomAt = (s: number) => clearance(baseDef(base).build(build(s), {}))
  // The room grows about in step with the head's half-width: start from that guess and step on.
  let lo = 1
  let loRoom = room
  let hi = Math.min(SCALE_MAX, 1 + Math.max(0.02, (TIGHT - room + 2) / 120))
  let hiRoom = roomAt(hi)
  while (hiRoom < TIGHT) {
    if (hi >= SCALE_MAX) return null
    lo = hi
    loRoom = hiRoom
    hi = Math.min(SCALE_MAX, hi + Math.max(0.04, ((TIGHT - hiRoom) / Math.max(1, hiRoom - room)) * (hi - 1)))
    hiRoom = roomAt(hi)
  }
  // Two steps of false position between the last scale short of it and the first that fits.
  for (let i = 0; i < 2 && hi - lo > 0.01; i++) {
    const mid = lo + ((TIGHT - loRoom) / (hiRoom - loRoom || 1)) * (hi - lo) + 0.003
    const r = roomAt(Math.min(mid, hi))
    if (r >= TIGHT) {
      hi = Math.min(mid, hi)
      hiRoom = r
    } else {
      lo = mid
      loRoom = r
    }
  }
  return { params: build(hi), scale: hi }
}

/** A blend of two sets of sliders (`t` of the way from a to b). */
function blend(a: HeadParams, b: HeadParams, t: number): HeadParams {
  const out = { ...a }
  for (const k of Object.keys(a) as (keyof HeadParams)[]) out[k] = a[k] + (b[k] - a[k]) * t
  return out
}

/** A design made to fit the wearer (see `fitted`), or why it could not be. */
interface Fitted {
  params: HeadParams
  grown: number
  lined: boolean
  miss?: RandomMiss
}

/** The last few designs made to fit (or not), so clicking again on one does not do it again. */
const fittedCache = new Map<string, Fitted>()

/**
 * The design made to fit the wearer, if it does not already: grown evenly for room, then lined up
 * as the Vision tab's Line up does (the face moved, the eyes alone, or the eyes resized) so the
 * wearer sees straight ahead. `miss` says why when that fails or would fold the head.
 */
function fitted(params: HeadParams, base: BaseId | undefined, model: HeadBase): Fitted {
  const key = `${base ?? ''}|${JSON.stringify(params)}`
  const hit = fittedCache.get(key)
  if (hit) return hit
  const out = fit(params, base, model)
  fittedCache.set(key, out)
  if (fittedCache.size > 8) fittedCache.delete(fittedCache.keys().next().value!)
  return out
}

function fit(params: HeadParams, base: BaseId | undefined, model: HeadBase): Fitted {
  const build = (p: HeadParams) => baseDef(base).build(p, {})
  let p = params
  let grown = 1
  const room = clearance(model)
  if (room < TIGHT) {
    const g = grownToFit(p, base, room)
    if (!g) return { params, grown: 1, lined: false, miss: 'fit' }
    p = g.params
    grown = g.scale
    model = build(p)
  }
  if (seesAhead(model)) return { params: p, grown, lined: false }
  const lined = alignEyes(p, 'face', base)
  if (!lined.reached) return { params, grown: 1, lined: false, miss: 'vision' }
  model = build(lined.params)
  const shape = checkShape(model)
  if (!shape.ok) return { params, grown: 1, lined: false, miss: shape.problems[0] }
  // Moving the face can take room from the wearer (lower down the head).
  if (clearance(model) < TIGHT) return { params, grown: 1, lined: false, miss: 'fit' }
  return { params: lined.params, grown, lined: true }
}

/** A random variation of a design's head (see the module comment). */
export function randomShape(design: { base?: BaseId; params: HeadParams }, opts: RandomShapeOptions): RandomShape {
  const { base, params } = design
  const random = opts.random ?? Math.random
  const build = (p: HeadParams) => baseDef(base).build(p, {})
  // A head that already fails is nudged back toward the base's defaults on later tries, so it can get out.
  const startModel = build(params)
  const broken = !checkShape(startModel).ok
  const defaults = baseDefaults(base)
  const misses: RandomMiss[] = []
  // With keepFit, a design the wearer does not fit yet is first made to fit, and varied around that
  // (so after one click the design fits, and later clicks need no line-up). A head that fails the
  // check is lined up after it is varied instead: on the first try that passes.
  let from = params
  let fromGrown = 1
  let fromLined = false
  let mayFix = false
  if (opts.keepFit && broken) mayFix = true
  else if (opts.keepFit) {
    const f = fitted(params, base, startModel)
    if (!f.miss) {
      from = f.params
      fromGrown = f.grown
      fromLined = f.lined
    }
  }
  const start = performance.now()
  for (let k = 0; k < MAX_TRIES; k++) {
    if (k > 0 && performance.now() - start > BUDGET) break
    const nudge: Nudge = {
      amount: NUDGE * TRY_SHARE[k],
      centre: broken && k >= 2 ? blend(from, defaults, Math.min(1, (k - 1) / 6)) : from,
      sliders: TRY_SLIDERS[k],
      ...(opts.keepFit ? { gentle: EYE_KEYS, gentleShare: EYE_NUDGE } : {}),
    }
    const p = nudgeParams(from, base, nudge, random)
    const model = build(p)
    const shape = checkShape(model)
    if (!shape.ok) {
      misses.push(shape.problems[0])
      continue
    }
    if (!opts.keepFit) return { params: p, tries: k + 1, misses, grown: 1, lined: false, varied: true }
    const room = clearance(model)
    if (room >= TIGHT && seesAhead(model)) return { params: p, tries: k + 1, misses, grown: fromGrown, lined: fromLined, varied: true }
    // Openings a little off the wearer's eyes: one step of lining up often puts them back.
    if (room >= TIGHT) {
      const q = firstGuessLineUp(p, 'face', base, model)
      const qm = q && build(q)
      if (q && qm && checkShape(qm).ok && seesAhead(qm) && clearance(qm) >= TIGHT) return { params: q, tries: k + 1, misses, grown: fromGrown, lined: true, varied: true }
    }
    if (!mayFix) {
      misses.push(room < TIGHT ? 'fit' : 'vision')
      continue
    }
    mayFix = false
    const f = fitted(p, base, model)
    if (f.miss) {
      misses.push(f.miss)
      continue
    }
    return { params: f.params, tries: k + 1, misses, grown: f.grown, lined: f.lined, varied: true }
  }
  // No variation passed: the design made to fit is still worth having (the next click varies it).
  if (from !== params) return { params: from, tries: misses.length, misses, grown: fromGrown, lined: fromLined, varied: false }
  return { params: null, tries: misses.length, misses, grown: 1, lined: false, varied: false }
}
