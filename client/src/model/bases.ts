import type { BaseId, HeadBase } from './headBase'
import type { Design } from './design'
import { HeadModel, type HeadOptions, type HeadTables } from './headModel'
import { PARAM_DEFS, defaultParams, sanitizeParams, type HeadParams, type ParamDef, type ParamGroup, type ParamKey } from './params'

/**
 * The head bases the app can build. Each design names its base (`Design.base`; missing means
 * `classic`, the original head). Every head in the app is built through `buildHead`.
 */
export interface BaseDef {
  id: BaseId
  /** Short name shown in the app (status chip) and in tools. */
  label: string
  hint: string
  /**
   * Builds the head. `tables` are this base's own tables from an earlier build of the same
   * parameters (the head worker's), to skip the costly part; a base may ignore them.
   */
  build(params: HeadParams, opts: HeadOptions, tables?: object): HeadBase
  /**
   * Every slider of this base, in panel order: the shared ones (`SHARED_PARAM_DEFS`: eyes, ears,
   * mouth interior, fit) and its own head, muzzle, nose, cheek and lip sliders. Own sliders reuse
   * the classic keys where the meaning carries over and may give them other ranges, defaults,
   * labels and hints; new keys are allowed (see `ownKey`).
   */
  paramDefs: ParamDef[]
  /** `paramDefs` by key. */
  paramDefMap: Partial<Record<ParamKey, ParamDef>>
  /** The sliders shown at once in a group's panel; the rest fold under `more`. */
  mainSliders: Partial<Record<ParamGroup, { main: ParamKey[]; more: string }>>
  /** Sliders that other features move. */
  roles: BaseRoles
  /**
   * The Toony presets on this base, by preset id (`base` = the generic base, also used for a
   * preset without its own entry): values for this base's own sliders, and for any shared slider
   * it wants to differ from the classic Toony preset. Unused while the base is not the Toony base.
   */
  toony: Partial<Record<string, Partial<HeadParams>>>
}

/** Sliders that features outside the head model move (lining up the eyes with the wearer's). */
export interface BaseRoles {
  /** Heights in the front view that move together with the face. */
  faceMove: ParamKey[]
  /** The slider that makes the head taller (more headroom over the wearer), or null for none. */
  headroom: ParamKey | null
}

/** Mouth sliders that shape the inside of the mouth: shared by every base (the lip sliders are not). */
const SHARED_MOUTH: ParamKey[] = ['mouthDepth', 'jawHingeBack', 'toothSize', 'fangSize', 'tongueLength', 'tongueWidth']
const SHARED_GROUPS: ParamGroup[] = ['eyes', 'ears', 'fit']

/** The sliders every base has, with one definition: eyes, ears, the inside of the mouth and fit. */
export const SHARED_PARAM_DEFS: ParamDef[] = PARAM_DEFS.filter((d) => SHARED_GROUPS.includes(d.group) || SHARED_MOUTH.includes(d.key))

/** A key for a slider that only one base has (typed as a slider key so the panels can show it). */
export function ownKey(key: string): ParamKey {
  return key as ParamKey
}

/** What a base module writes; `defineBase` adds the shared sliders. */
export interface BaseSpec {
  id: BaseId
  label: string
  hint: string
  /** This base's own sliders (head, muzzle, nose, cheeks, lips); not the shared ones. */
  shapeDefs: ParamDef[]
  mainSliders?: BaseDef['mainSliders']
  roles?: BaseRoles
  toony?: BaseDef['toony']
  build: BaseDef['build']
}

const CLASSIC_ROLES: BaseRoles = { faceMove: ['eyeHeight', 'muzzleVertical', 'cheekHeight'], headroom: 'headHeight' }

function defMap(defs: ParamDef[]): Partial<Record<ParamKey, ParamDef>> {
  return Object.fromEntries(defs.map((d) => [d.key, d]))
}

/** A base from its own sliders and builder, with the shared sliders added. */
export function defineBase(spec: BaseSpec): BaseDef {
  const shared = new Set(SHARED_PARAM_DEFS.map((d) => d.key))
  for (const d of spec.shapeDefs) {
    if (shared.has(d.key)) throw new Error(`Base ${spec.id}: ${d.key} is a shared slider`)
  }
  const paramDefs = [...SHARED_PARAM_DEFS, ...spec.shapeDefs]
  return {
    id: spec.id,
    label: spec.label,
    hint: spec.hint,
    build: spec.build,
    paramDefs,
    paramDefMap: defMap(paramDefs),
    mainSliders: spec.mainSliders ?? {},
    roles: spec.roles ?? CLASSIC_ROLES,
    toony: spec.toony ?? {},
  }
}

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
