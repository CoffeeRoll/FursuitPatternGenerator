import type { BaseId, HeadBase } from './headBase'
import type { Design } from './design'
import { HeadModel, type HeadOptions, type HeadTables } from './headModel'
import { PARAM_DEFS, defaultParams, sanitizeParams, type HeadParams } from './params'

export { CLASSIC_ROLES, SHARED_PARAM_DEFS, defineBase, defMap, lipSliderKeys, ownKey, type AnimalClass, type BaseDef, type BaseRoles, type BaseSpec } from './baseDef'
import { CLASSIC_ROLES, SHARED_PARAM_DEFS, defMap, type AnimalClass, type BaseDef } from './baseDef'
import { stubBase } from '../bases/stub'
import { protoABase } from '../bases/protoA'
import { protoBBase } from '../bases/protoB'
import { protoCBase } from '../bases/protoC'
import { toonyBase as toonyBaseDef } from '../bases/toony'
import { MASK_BASES, maskCrownBase, maskFaceBase, maskToonyBase } from '../bases/mask'
import { BIRD_PRESETS, birdFaceBase, birdRoundBase, birdSleekBase, birdSleekFaceBase } from '../bases/bird'

// The registry of head bases (`BASES`) and the one construction path, `buildHead`.

/** A built head's tables, tagged with the base that made them (the head worker sends these). */
export interface BaseTables {
  base: BaseId
  data: object
}

const classic: BaseDef = {
  id: 'classic',
  animalClass: 'mammal',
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
  sharedDefaults: {},
}

/** Every base, by id. Adding a base: one line here. */
export const BASES: Record<BaseId, BaseDef> = {
  classic,
  stub: stubBase,
  protoA: protoABase,
  protoB: protoBBase,
  protoC: protoCBase,
  toony: toonyBaseDef,
  maskFace: maskFaceBase,
  maskCrown: maskCrownBase,
  maskToony: maskToonyBase,
  birdRound: birdRoundBase,
  birdSleek: birdSleekBase,
  birdFace: birdFaceBase,
  birdSleekFace: birdSleekFaceBase,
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

/** The Toony helmet head: a base that goes all round the wearer's head. */
export const TOONY_BASE: BaseId = toonyBaseDef.id

/** A head shape offered in Start › Presets. */
export interface HeadShape {
  id: BaseId
  label: string
  hint: string
}

/**
 * The head shapes offered for the Toony mammal presets in Start › Presets, in order: the mask
 * heads (a shell over the face with a hood behind it; the first is what a new head starts as),
 * then the Toony helmet. Designs saved on the earlier toony heads (classic, and the prototypes B
 * and C) still load on them; those and the other prototypes (protoA, stub) are reachable by
 * `?toonyBase=<id>`.
 */
export const TOONY_HEAD_SHAPES: HeadShape[] = [
  ...MASK_BASES.map((b) => ({ id: b.id, label: b.label, hint: b.hint })),
  { id: toonyBaseDef.id, label: 'Helmet', hint: 'A foam or printed head all round yours: the Toony head, with wide, defined cheeks.' },
]

/** The head shape a new mammal head starts as: the first mask. */
export const DEFAULT_MAMMAL_SHAPE: BaseId = TOONY_HEAD_SHAPES[0].id

/** Whether a base is a mask: a shell over the face, with a hood over the rest of the head. */
export function isMaskBase(id: BaseId | undefined): boolean {
  return MASK_BASES.some((b) => b.id === id)
}

/** The classic head as a head shape: the dragons' (and every Realistic preset's). */
const CLASSIC_SHAPE: HeadShape = { id: 'classic', label: 'Classic', hint: 'The original head base.' }

/** The bird head shapes (prototypes to choose between), in order. */
export const BIRD_HEAD_SHAPES: HeadShape[] = [
  { id: birdRoundBase.id, label: 'A · Round', hint: 'A round head with the beak set on a small mount on the front of the face.' },
  { id: birdSleekBase.id, label: 'B · Sleek', hint: 'The face tapers forward onto the beak, like a crow’s, with brows over the eyes.' },
  { id: birdFaceBase.id, label: 'C · Beak face', hint: 'A wide cartoon beak across the lower face, with puffy cheeks.' },
  { id: birdSleekFaceBase.id, label: 'B+C', hint: 'Sleek’s head and tapered face with Beak face’s wide beak and cheeks.' },
]

/** The bird presets (each has values for every bird head shape). */
export const BIRD_PRESET_IDS: readonly string[] = Object.keys(BIRD_PRESETS)

/** Presets that are reptiles: they load on the classic head. */
export const REPTILE_PRESET_IDS: readonly string[] = ['dragon']

/** A kind of animal in Start › Presets: its head shapes, and the styles its presets come in. */
export interface AnimalClassDef {
  id: AnimalClass
  label: string
  hint: string
  shapes: HeadShape[]
  styles: ('toony' | 'realistic')[]
}

export const ANIMAL_CLASSES: AnimalClassDef[] = [
  { id: 'mammal', label: 'Mammal', hint: 'Furred heads with ears and a snout: canines, cats, bears, deer, rabbits and more.', shapes: TOONY_HEAD_SHAPES, styles: ['toony', 'realistic'] },
  { id: 'bird', label: 'Bird', hint: 'Beaked heads without ears: crows, parrots, toucans. Toony only for now.', shapes: BIRD_HEAD_SHAPES, styles: ['toony'] },
  { id: 'reptile', label: 'Reptile', hint: 'Dragons, on the Classic head for now.', shapes: [CLASSIC_SHAPE], styles: ['toony', 'realistic'] },
]

export function animalClassDef(id: AnimalClass): AnimalClassDef {
  return ANIMAL_CLASSES.find((c) => c.id === id) ?? ANIMAL_CLASSES[0]
}

/** The kind of animal a base is for. */
export function baseClass(id: BaseId | undefined): AnimalClass {
  return baseDef(id).animalClass
}

/** Whether a base's heads have a beak (and no ears, nose or jaw of a mammal's). */
export function baseHasBeak(id: BaseId | undefined): boolean {
  return baseClass(id) === 'bird'
}

/** The kind of animal a preset is (from its id). */
export function presetClass(presetId: string | undefined): AnimalClass {
  if (presetId !== undefined && BIRD_PRESET_IDS.includes(presetId)) return 'bird'
  if (presetId !== undefined && REPTILE_PRESET_IDS.includes(presetId)) return 'reptile'
  return 'mammal'
}

/** The kind of animal a design is: from its base, or for a classic design from its preset. */
export function designClass(design: Pick<Design, 'base' | 'presetId'>): AnimalClass {
  const cls = baseClass(design.base)
  return cls === 'mammal' && presetClass(design.presetId) === 'reptile' ? 'reptile' : cls
}

/** Whether a base is one of the head shapes offered for a kind of animal (any kind when not given). */
export function isHeadShape(id: unknown, cls?: AnimalClass): id is BaseId {
  return ANIMAL_CLASSES.some((c) => (cls === undefined || c.id === cls) && c.shapes.some((s) => s.id === id))
}

/** Whether a base is one of the head shapes offered for the Toony mammal presets. */
export function isToonyHeadShape(id: unknown): id is BaseId {
  return isHeadShape(id, 'mammal')
}

/** The offered head shape of that id (the class's first for any other). */
export function headShape(id: BaseId | undefined, cls: AnimalClass = baseClass(id)): HeadShape {
  const shapes = animalClassDef(cls).shapes
  return shapes.find((s) => s.id === id) ?? shapes[0]
}

/** The offered mammal head shape of that id (the first, a mask, for any other). */
export function toonyHeadShape(id: BaseId | undefined): HeadShape {
  return headShape(id, 'mammal')
}

const overrides: Partial<Record<AnimalClass, BaseId>> = {}
const choices: Record<AnimalClass, BaseId> = { mammal: DEFAULT_MAMMAL_SHAPE, bird: BIRD_HEAD_SHAPES[0].id, reptile: 'classic' }

/**
 * Overrides the chosen head shape for comparing bases: the app's `?toonyBase=<id>` URL parameter,
 * and the `TOONY_BASE` environment variable in tests and tools. It applies to the presets of the
 * base's kind of animal (a bird base to the birds). A missing or unknown id clears every override.
 */
export function setToonyBase(id: string | null | undefined): void {
  for (const k of Object.keys(overrides) as AnimalClass[]) delete overrides[k]
  if (isBaseId(id)) overrides[baseClass(id)] = id
}

/** The `?toonyBase=` / `TOONY_BASE` override in effect for a kind of animal (any kind when not given), if any. */
export function toonyBaseOverride(cls?: AnimalClass): BaseId | null {
  if (cls !== undefined) return overrides[cls] ?? null
  return overrides.mammal ?? overrides.bird ?? overrides.reptile ?? null
}

/** The head shape chosen for a kind of animal in Start › Presets (anything not offered for it means its first). */
export function setShapeChoice(cls: AnimalClass, id: string | null | undefined): void {
  choices[cls] = isHeadShape(id, cls) ? id : animalClassDef(cls).shapes[0].id
}

/** The head shape chosen for the Toony mammal presets (anything else means the first, a mask). */
export function setToonyChoice(id: string | null | undefined): void {
  setShapeChoice('mammal', id)
}

/** The base a kind of animal's (Toony) presets load on: the override, else the chosen head shape. */
export function chosenShape(cls: AnimalClass): BaseId {
  return overrides[cls] ?? choices[cls]
}

/** The base the Toony mammal presets load on: the override, else the chosen head shape (the first mask by default). */
export function toonyBase(): BaseId {
  return chosenShape('mammal')
}

/** The base a preset loads on in a style (a bird preset always loads on the chosen bird shape). */
export function presetBase(presetId: string | undefined, style: 'toony' | 'realistic'): BaseId {
  if (presetClass(presetId) === 'bird') return chosenShape('bird')
  return style === 'toony' && presetId !== undefined && TOONY_BASE_PRESETS.includes(presetId) ? toonyBase() : 'classic'
}

/**
 * A Toony preset's parameters on a base: the base's defaults, the classic Toony values of the
 * shared sliders (those the base gives a default of its own keep their difference from the
 * classic default), then the base's Toony values: its generic head's (`base`), then the preset's
 * own; clamped to the base.
 */
export function toonyPresetParams(id: BaseId, presetId: string | undefined, classicToony: HeadParams): HeadParams {
  const def = baseDef(id)
  const out: Partial<Record<string, number>> = { ...baseDefaults(id) }
  for (const d of SHARED_PARAM_DEFS) {
    const own = def.sharedDefaults[d.key]
    out[d.key] = own === undefined ? classicToony[d.key] : own + classicToony[d.key] - d.default
  }
  Object.assign(out, def.toony.base ?? {}, presetId && presetId !== 'base' ? (def.toony[presetId] ?? {}) : {})
  return sanitizeBaseParams(id, out)
}

/** Shape options a design adds to its head: flat eyes get a flat bed in the head around them. */
export function headOptions(design: Pick<Design, 'features'>): HeadOptions {
  return { flatEyes: design.features.eyeStyle === 'flat' }
}

/**
 * The head of a design: its base, built from its parameters and the shape options its features
 * call for, with its sculpted details. Tables made by another base are ignored.
 */
export function buildHead(design: HeadDesign, tables?: BaseTables, surface: HeadSurface = 'fur'): HeadBase {
  const def = baseDef(design.base)
  const head = def.build(design.params, headOptions(design), tables && tables.base === def.id ? tables.data : undefined)
  if (design.details) head.setDetails?.(design.details, surface === 'base' ? 'base' : 'all')
  return head
}

/** What of a design shapes its head. */
export type HeadDesign = Pick<Design, 'base' | 'params' | 'features'> & Partial<Pick<Design, 'details'>>

/**
 * Which surface of a design's head: the one under the fur (the base with every detail, the
 * default) or the base's own (without the details added on top of it: what is printed or cut
 * from foam, and what the wearer fits in). They are the same head until details are added on top.
 */
export type HeadSurface = 'fur' | 'base'

/** Whether a base can carry sculpted details. */
export function baseHasDetails(id: BaseId | undefined): boolean {
  return baseDef(id).id !== 'classic'
}

/** The typed arrays' buffers inside a base's tables (to transfer them from a worker). */
export function tableBuffers(tables: BaseTables): ArrayBuffer[] {
  const out: ArrayBuffer[] = []
  for (const v of Object.values(tables.data)) if (ArrayBuffer.isView(v)) out.push(v.buffer as ArrayBuffer)
  return out
}
