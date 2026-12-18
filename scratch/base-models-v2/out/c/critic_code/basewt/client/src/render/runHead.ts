import type { HeadOptions, HeadTables } from '../model/headModel'
import type { HeadParams } from '../model/params'
import type { MeshArrays } from './headGeometry'
import { latestWins } from '../workers/latestWins'

/** What the head worker sends back: the model's ray tables and the head mesh. */
export interface HeadBuild {
  tables: HeadTables
  head: MeshArrays
}

export interface HeadRequest {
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
export function buildHeadAsync(params: HeadParams, options: HeadOptions = {}): Promise<HeadBuild | null> {
  return run({ params, options })
}
