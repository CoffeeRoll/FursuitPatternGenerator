import type { Design } from '../model/design'
import type { FurCheck, PatternOptions, PatternResult } from './buildPattern'
import type { FlowField } from '../render/furFlow'
import type { ScaleToFit } from '../model/scaleToFit'

let worker: Worker | null = null
let seq = 0
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const pending = new Map<number, { resolve: (r: any) => void; reject: (e: Error) => void }>()

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('../workers/pattern.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const p = pending.get(e.data.id)
      if (!p) return
      pending.delete(e.data.id)
      if (e.data.error) p.reject(new Error(e.data.error))
      else p.resolve(e.data.result!)
    }
    worker.onerror = (e) => {
      for (const p of pending.values()) p.reject(new Error(e.message || 'Pattern worker failed'))
      pending.clear()
      worker?.terminate()
      worker = null
    }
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

/** Stretch and width of every fur piece as the seams divide it (draft quality). */
export function checkFurSeams(design: Design): Promise<FurCheck> {
  return post(design, { seamAllowance: 0, quality: 'draft' }, true)
}

/** The even scale that leaves `target` mm of room around the wearer (see `scaleToFit`). */
export function findScaleToFit(design: Design, target: number): Promise<ScaleToFit> {
  return post(design, { seamAllowance: 0, quality: 'draft' }, false, target)
}

function post<T>(design: Design, options: PatternOptions, check = false, fitTarget?: number): Promise<T> {
  const id = ++seq
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject })
    getWorker().postMessage({ id, design, options, check, fitTarget })
  })
}
