import type { HeadOptions } from '../model/headModel'
import type { BaseTables } from '../model/bases'
import type { BaseId } from '../model/headBase'
import type { HeadParams } from '../model/params'
import type { MeshArrays } from './headGeometry'
import { latestWins } from '../workers/latestWins'

/** What the head worker sends back: the model's tables (tagged with its base) and the head mesh. */
export interface HeadBuild {
  tables: BaseTables
  head: MeshArrays
}

export interface HeadRequest {
  base: BaseId | undefined
  params: HeadParams
  options: HeadOptions
}

const run = latestWins<HeadRequest, HeadBuild>(
  () => new Worker(new URL('../workers/head.worker.ts', import.meta.url), { type: 'module' }),
  'Head',
)

/**
 * Ray-marches the head and builds its mesh in a web worker, so slider drags don't block the
 * page. Resolves to null when a newer request has replaced this one.
 */
export function buildHeadAsync(base: BaseId | undefined, params: HeadParams, options: HeadOptions = {}): Promise<HeadBuild | null> {
  return run({ base, params, options })
}
