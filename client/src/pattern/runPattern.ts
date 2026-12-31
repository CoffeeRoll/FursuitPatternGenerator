import type { Design } from '../model/design'
import type { AutoSplitCut, FurCheck, PatternOptions, PatternResult } from './buildPattern'
import type { SeamLayer } from '../model/regions'
import type { FlowField } from '../render/furFlow'
import type { ScaleToFit } from '../model/scaleToFit'
import type { AlignMode, DesignAlignment } from '../model/vision'
import type { RandomShape } from '../model/randomShape'

type Kind = 'pattern' | 'fit'

const workers: Record<Kind, Worker | null> = { pattern: null, fit: null }
let seq = 0
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const pending = new Map<number, { kind: Kind; resolve: (r: any) => void; reject: (e: Error) => void }>()

/** The pattern worker (pattern, fur direction, seam check) or the fit worker (quick fit jobs). */
function getWorker(kind: Kind): Worker {
  let worker = workers[kind]
  if (!worker) {
    worker =
      kind === 'pattern'
        ? new Worker(new URL('../workers/pattern.worker.ts', import.meta.url), { type: 'module' })
        : new Worker(new URL('../workers/fit.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const p = pending.get(e.data.id)
      if (!p) return
      pending.delete(e.data.id)
      if (e.data.error) p.reject(new Error(e.data.error))
      else p.resolve(e.data.result!)
    }
    worker.onerror = (e) => {
      for (const [id, p] of pending) {
        if (p.kind !== kind) continue
        p.reject(new Error(e.message || 'Worker failed'))
        pending.delete(id)
      }
      workers[kind]?.terminate()
      workers[kind] = null
    }
    workers[kind] = worker
  }
  return worker
}

/** Runs the (slow) flattening in a web worker. */
export function generatePattern(design: Design, options: PatternOptions): Promise<PatternResult> {
  return post(design, { ...options, flowOnly: false })
}

/** The fur nap of the sewn head pieces, as a grid for the 3D fur preview. */
export function generateFurFlow(design: Design, options: PatternOptions): Promise<FlowField> {
  return post(design, { ...options, flowOnly: true })
}

/**
 * The seam check, in two answers: `pieces` has the stretch and width of every fur piece as the seams
 * divide it (draft quality); `cuts` comes after it with the cuts the pattern would make by itself
 * with these settings (`quality`, `autoSplit`), or null when a newer check came in first.
 */
export function checkFurSeams(
  design: Design,
  settings: Pick<PatternOptions, 'quality' | 'autoSplit'>,
  layer: SeamLayer = 'fur',
): { pieces: Promise<FurCheck>; cuts: Promise<AutoSplitCut[] | null> } {
  const cutsId = ++seq
  const cuts = new Promise<AutoSplitCut[] | null>((resolve, reject) => pending.set(cutsId, { kind: 'pattern', resolve, reject }))
  const options: PatternOptions = { seamAllowance: 0, quality: settings.quality, autoSplit: settings.autoSplit }
  return { pieces: send<FurCheck>('pattern', { design, options, check: true, cutsId, layer }), cuts }
}

/** The even scale that leaves `target` mm of room around the wearer (see `scaleToFit`). */
export function findScaleToFit(design: Design, target: number): Promise<ScaleToFit> {
  return send('fit', { design, fitTarget: target })
}

/** Eye openings moved so the wearer looks out through them (see `alignEyes`). */
export function findEyeAlignment(design: Design, mode: AlignMode): Promise<DesignAlignment> {
  return send('fit', { design, align: mode })
}

/** A random variation of the head that can be built (and still fits the wearer, with `keepFit`): see `randomShape`. */
export function findRandomShape(design: Design, keepFit: boolean): Promise<RandomShape> {
  return send('fit', { design, random: { keepFit } })
}

function post<T>(design: Design, options: PatternOptions): Promise<T> {
  return send('pattern', { design, options })
}

function send<T>(kind: Kind, message: Record<string, unknown>): Promise<T> {
  const id = ++seq
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { kind, resolve, reject })
    getWorker(kind).postMessage({ id, ...message })
  })
}
