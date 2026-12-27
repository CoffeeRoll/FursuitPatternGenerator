import { latestWins } from '../workers/latestWins'
import type { HandpawDesign } from './design'
import type { PawMesh } from './mesh'
import type { HandpawPattern } from './pattern'

export type HandpawJob =
  | { kind: 'mesh'; design: HandpawDesign; step: number }
  | { kind: 'pattern'; design: HandpawDesign; seamAllowance: number }

export type HandpawResult = { kind: 'mesh'; mesh: PawMesh } | { kind: 'pattern'; pattern: HandpawPattern }

const makeWorker = () => new Worker(new URL('../workers/handpaw.worker.ts', import.meta.url), { type: 'module' })
// one worker each, so a pattern being made doesn't hold up the 3D view
const meshRun = latestWins<HandpawJob, HandpawResult>(makeWorker, 'Paw shape')
const patternRun = latestWins<HandpawJob, HandpawResult>(makeWorker, 'Paw pattern')
const guideRun = latestWins<HandpawJob, HandpawResult>(makeWorker, 'Paw guide')

/** The paw's surface, built in a worker (`step`: grid size in mm). Null when a newer request replaced this one. */
export async function buildPawMeshAsync(design: HandpawDesign, step: number): Promise<PawMesh | null> {
  const r = await meshRun({ kind: 'mesh', design, step })
  return r?.kind === 'mesh' ? r.mesh : null
}

/** The paw's pattern pieces, built in a worker. Null when a newer request replaced this one. */
export async function buildHandpawPatternAsync(design: HandpawDesign, seamAllowance: number): Promise<HandpawPattern | null> {
  const r = await patternRun({ kind: 'pattern', design, seamAllowance })
  return r?.kind === 'pattern' ? r.pattern : null
}

/** A fine paw surface for the guide's pictures (its own worker, so the 3D view can't replace the request). */
export async function buildGuideMeshAsync(design: HandpawDesign): Promise<PawMesh | null> {
  const r = await guideRun({ kind: 'mesh', design, step: 1.5 })
  return r?.kind === 'mesh' ? r.mesh : null
}
