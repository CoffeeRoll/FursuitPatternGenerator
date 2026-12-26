import type { BaseId, HeadBase } from './headBase'
import type { Design } from './design'
import { HeadModel, type HeadOptions, type HeadTables } from './headModel'
import { PARAM_DEFS, defaultParams, sanitizeParams, type HeadParams } from './params'

export { CLASSIC_ROLES, SHARED_PARAM_DEFS, defineBase, defMap, lipSliderKeys, ownKey, type BaseDef, type BaseRoles, type BaseSpec } from './baseDef'
import { CLASSIC_ROLES, SHARED_PARAM_DEFS, defMap, type BaseDef } from './baseDef'
import { stubBase } from '../bases/stub'
import { protoABase } from '../bases/protoA'
import { protoBBase } from '../bases/protoB'
import { protoCBase } from '../bases/protoC'

// The registry of head bases (`BASES`) and the one construction path, `buildHead`.

/** A built head's tables, tagged with the base that made them (the head worker sends these). */
export interface BaseTables {
  base: BaseId
  data: object
}

const classic: BaseDef = {
  id: 'classic',
  label: 'Classic',
  hint: 'The original head base.',
  build: (params, opts, tables) => new HeadModel(params, tables as HeadTables | undefined, opts),
  paramDefs: PARAM_DEFS,
  paramDefMap: defMap(PARAM_DEFS),
  mainSliders: {
    head: {
      main: ['headWidth', 'headHeight', 'headLength', 'craniumRoundness', 'upperHeadWidth', 'lowerHeadWidth'],
      more: 'More: lower taper, forehead, stop',
    },
    cheeks: { main: ['cheekSize', 'cheekSpread', 'cheekHeight', 'cheekForward'], more: 'More: tufts, definition' },
    muzzle: {
      main: ['muzzleLength', 'muzzleWidth', 'muzzleHeight', 'muzzleTaper', 'muzzleVertical'],
      more: 'More: slope, boxiness, tip, chin, jaw, whisker pads',
    },
  },
  roles: CLASSIC_ROLES,
  toony: {},
}

/** Every base, by id. Adding a base: one line here. */
export const BASES: Record<BaseId, BaseDef> = {
  classic,
  stub: stubBase,
  protoA: protoABase,
  protoB: protoBBase,
  protoC: protoCBase,
}

export function isBaseId(id: unknown): id is BaseId {
  return typeof id === 'string' && Object.prototype.hasOwnProperty.call(BASES, id)
}

/** The base of that id; classic for a missing or unknown one. */
export function baseDef(id: BaseId | undefined): BaseDef {
  return id !== undefined && isBaseId(id) ? BASES[id] : classic
}

/**
 * Default parameters on a base: its own slider defaults over the classic defaults (a base keeps
 * classic's value for a classic slider it does not have, for code that still reads it).
 */
export function baseDefaults(id: BaseId | undefined): HeadParams {
  const def = baseDef(id)
  const out = defaultParams()
  if (def.id === 'classic') return out
  for (const d of def.paramDefs) out[d.key] = d.default
  return out
}

/**
 * A design's parameters on its base, each clamped into that base's slider range; missing ones
 * get the base's defaults, and classic sliders the base does not have get the classic default.
 * Classic is exactly `sanitizeParams`.
 */
export function sanitizeBaseParams(id: BaseId | undefined, input: Partial<Record<string, unknown>> | undefined): HeadParams {
  const def = baseDef(id)
  if (def.id === 'classic') return sanitizeParams(input)
  const out = baseDefaults(def.id)
  if (!input) return out
  for (const d of def.paramDefs) {
    const raw = input[d.key]
    if (typeof raw === 'number' && Number.isFinite(raw)) out[d.key] = Math.min(d.max, Math.max(d.min, raw))
  }
  return out
}

/** Presets whose Toony version loads on the Toony base: the mammals and the generic base (not the dragon). */
export const TOONY_BASE_PRESETS = ['base', 'fox', 'wolf', 'husky', 'cat', 'bear', 'deer', 'rabbit', 'raccoon', 'otter', 'ferret']

/** The base the Toony presets of `TOONY_BASE_PRESETS` load on. Realistic presets always load on classic. */
export const TOONY_BASE: BaseId = 'classic'

let toonyOverride: BaseId | null = null

/**
 * Overrides `TOONY_BASE` for comparing bases: the app's `?toonyBase=<id>` URL parameter, and the
 * `TOONY_BASE` environment variable in tests and tools. A missing or unknown id clears it.
 */
export function setToonyBase(id: string | null | undefined): void {
  toonyOverride = isBaseId(id) ? id : null
}

/** The base the Toony presets load on (the override, else `TOONY_BASE`). */
export function toonyBase(): BaseId {
  return toonyOverride ?? TOONY_BASE
}

/** The base a preset loads on in a style. */
export function presetBase(presetId: string | undefined, style: 'toony' | 'realistic'): BaseId {
  return style === 'toony' && presetId !== undefined && TOONY_BASE_PRESETS.includes(presetId) ? toonyBase() : 'classic'
}

/**
 * A Toony preset's parameters on a base: the base's defaults, the classic Toony values of the
 * shared sliders, then the base's own Toony values for that preset; clamped to the base.
 */
export function toonyPresetParams(id: BaseId, presetId: string | undefined, classicToony: HeadParams): HeadParams {
  const def = baseDef(id)
  const out: Partial<Record<string, number>> = { ...baseDefaults(id) }
  for (const d of SHARED_PARAM_DEFS) out[d.key] = classicToony[d.key]
  Object.assign(out, def.toony[presetId ?? ''] ?? def.toony.base ?? {})
  return sanitizeBaseParams(id, out)
}

/** Shape options a design adds to its head: flat eyes get a flat bed in the head around them. */
export function headOptions(design: Pick<Design, 'features'>): HeadOptions {
  return { flatEyes: design.features.eyeStyle === 'flat' }
}

/**
 * The head of a design: its base, built from its parameters and the shape options its features
 * call for. Tables made by another base are ignored.
 */
export function buildHead(design: Pick<Design, 'base' | 'params' | 'features'>, tables?: BaseTables): HeadBase {
  const def = baseDef(design.base)
  return def.build(design.params, headOptions(design), tables && tables.base === def.id ? tables.data : undefined)
}

/** The typed arrays' buffers inside a base's tables (to transfer them from a worker). */
export function tableBuffers(tables: BaseTables): ArrayBuffer[] {
  const out: ArrayBuffer[] = []
  for (const v of Object.values(tables.data)) if (ArrayBuffer.isView(v)) out.push(v.buffer as ArrayBuffer)
  return out
}
