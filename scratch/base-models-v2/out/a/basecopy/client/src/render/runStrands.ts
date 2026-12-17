import { latestWins } from '../workers/latestWins'
import type { StrandOptions, StrandSet, StrandSource } from './strands'

const run = latestWins<{ sources: StrandSource[]; opts: StrandOptions }, StrandSet>(
  () => new Worker(new URL('../workers/strands.worker.ts', import.meta.url), { type: 'module' }),
  'Strand',
)

/**
 * Builds the hair strands in a web worker. Only the newest request matters: one still waiting
 * when another comes in is dropped (it resolves to null), and a result that is already out of
 * date when it arrives resolves to null too. `transfer` lists buffers to hand to the worker
 * without copying (the caller must not use them afterwards).
 */
export function generateStrandsAsync(sources: StrandSource[], opts: StrandOptions, transfer: Transferable[] = []): Promise<StrandSet | null> {
  return run({ sources, opts }, transfer)
}
