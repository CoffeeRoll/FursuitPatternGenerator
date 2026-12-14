import type { StrandOptions, StrandSet, StrandSource } from './strands'

let worker: Worker | null = null
let seq = 0
const pending = new Map<number, { resolve: (s: StrandSet) => void; reject: (e: Error) => void }>()

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('../workers/strands.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; set?: StrandSet; error?: string }>) => {
      const p = pending.get(e.data.id)
      if (!p) return
      pending.delete(e.data.id)
      if (e.data.error) p.reject(new Error(e.data.error))
      else p.resolve(e.data.set!)
    }
    worker.onerror = (e) => {
      for (const p of pending.values()) p.reject(new Error(e.message || 'Strand worker failed'))
      pending.clear()
      worker?.terminate()
      worker = null
    }
  }
  return worker
}

/** Builds the hair strands in a web worker. */
export function generateStrandsAsync(sources: StrandSource[], opts: StrandOptions): Promise<StrandSet> {
  const id = ++seq
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    getWorker().postMessage({ id, sources, opts })
  })
}
