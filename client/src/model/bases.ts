import type { BaseId, HeadBase } from './headBase'
import type { Design } from './design'
import { HeadModel, type HeadOptions, type HeadTables } from './headModel'
import type { HeadParams } from './params'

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
