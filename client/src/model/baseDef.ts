import type { BaseId, HeadBase } from './headBase'
import type { HeadOptions } from './headModel'
import { PARAM_DEFS, type HeadParams, type ParamDef, type ParamGroup, type ParamKey } from './params'

// What a head base is, and `defineBase` to write one. Kept apart from the registry (`bases.ts`)
// so that a base module can import it while the registry imports the base modules.

/**
 * The head bases the app can build. Each design names its base (`Design.base`; missing means
 * `classic`, the original head). Every head in the app is built through `buildHead`.
 */
/** The kind of animal a head base is for: it decides which head shapes and presets go together. */
export type AnimalClass = 'mammal' | 'bird' | 'reptile'

export interface BaseDef {
  id: BaseId
  /** The kind of animal this base is for. */
  animalClass: AnimalClass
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
  /** Its own defaults for shared sliders (see `BaseSpec.sharedDefaults`). */
  sharedDefaults: Partial<HeadParams>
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

/** The base's own sliders in the mouth group (its lip sliders, shown first in the Mouth tab), in panel order. */
export function lipSliderKeys(defs: ParamDef[]): ParamKey[] {
  return defs.filter((d) => d.group === 'mouth' && !SHARED_MOUTH.includes(d.key)).map((d) => d.key)
}

/** A key for a slider that only one base has (typed as a slider key so the panels can show it). */
export function ownKey(key: string): ParamKey {
  return key as ParamKey
}

/** What a base module writes; `defineBase` adds the shared sliders. */
export interface BaseSpec {
  id: BaseId
  /** Mammal unless given. */
  animalClass?: AnimalClass
  label: string
  hint: string
  /** This base's own sliders (head, muzzle, nose, cheeks, lips); not the shared ones. */
  shapeDefs: ParamDef[]
  mainSliders?: BaseDef['mainSliders']
  roles?: BaseRoles
  toony?: BaseDef['toony']
  /**
   * Defaults of its own for shared sliders (eye height, ...): where this base's face sits
   * differently from the classic head's. A Toony preset's value of such a slider keeps its
   * difference from the classic default (see `toonyPresetParams`).
   */
  sharedDefaults?: Partial<HeadParams>
  build: BaseDef['build']
}

export const CLASSIC_ROLES: BaseRoles = { faceMove: ['eyeHeight', 'muzzleVertical', 'cheekHeight'], headroom: 'headHeight' }

export function defMap(defs: ParamDef[]): Partial<Record<ParamKey, ParamDef>> {
  return Object.fromEntries(defs.map((d) => [d.key, d]))
}

/** A base from its own sliders and builder, with the shared sliders added. */
export function defineBase(spec: BaseSpec): BaseDef {
  const shared = new Set(SHARED_PARAM_DEFS.map((d) => d.key))
  for (const d of spec.shapeDefs) {
    if (shared.has(d.key)) throw new Error(`Base ${spec.id}: ${d.key} is a shared slider`)
  }
  const sharedDefs = SHARED_PARAM_DEFS.map((d) => {
    const v = spec.sharedDefaults?.[d.key]
    return v === undefined ? d : { ...d, default: Math.min(d.max, Math.max(d.min, v)) }
  })
  for (const k of Object.keys(spec.sharedDefaults ?? {})) {
    if (!shared.has(k as ParamKey)) throw new Error(`Base ${spec.id}: ${k} in sharedDefaults is not a shared slider`)
  }
  const paramDefs = [...sharedDefs, ...spec.shapeDefs]
  // A role or main slider the base lacks would quietly do nothing (or move a hidden classic value).
  const keys = new Set(paramDefs.map((d) => d.key))
  const roles = spec.roles ?? CLASSIC_ROLES
  const used = [...roles.faceMove, ...(roles.headroom ? [roles.headroom] : []), ...Object.values(spec.mainSliders ?? {}).flatMap((g) => g.main)]
  for (const k of used) {
    if (!keys.has(k)) throw new Error(`Base ${spec.id}: ${k} is used in roles or mainSliders but is not one of its sliders`)
  }
  return {
    id: spec.id,
    animalClass: spec.animalClass ?? 'mammal',
    label: spec.label,
    hint: spec.hint,
    build: spec.build,
    paramDefs,
    paramDefMap: defMap(paramDefs),
    mainSliders: spec.mainSliders ?? {},
    roles,
    toony: spec.toony ?? {},
    sharedDefaults: spec.sharedDefaults ?? {},
  }
}
