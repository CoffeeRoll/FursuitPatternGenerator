import { fileName } from './validate'
import type { PatternLayout, PatternRequest } from './types'
import { touchUiNow } from '../hooks/useLayoutMode'
import { offerSavedFile } from '../state/savedFile'

let worker: Worker | null = null
let seq = 0
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const pending = new Map<number, { resolve: (r: any) => void; reject: (e: Error) => void }>()

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('../workers/printout.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (e: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
      const p = pending.get(e.data.id)
      if (!p) return
      pending.delete(e.data.id)
      if (e.data.error) p.reject(new Error(e.data.error))
      else p.resolve(e.data.result)
    }
    worker.onerror = (e) => {
      for (const p of pending.values()) p.reject(new Error(e.message || 'Printout worker failed'))
      pending.clear()
      worker?.terminate()
      worker = null
    }
  }
  return worker
}

function post<T>(kind: 'layout' | 'pdf' | 'svg', request: PatternRequest): Promise<T> {
  const id = ++seq
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve, reject })
    getWorker().postMessage({ id, kind, request })
  })
}

/** Lays the pattern out on pages (in a web worker). */
export const requestLayout = (request: PatternRequest) => post<PatternLayout>('layout', request)

/**
 * Hands a file to the browser as a download. On a touch screen the file also stays offered for a minute as a link
 * to tap (the page shows it), in case the browser dropped a download that started long after the tap.
 */
export function saveBlob(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  if (touchUiNow()) offerSavedFile({ url: a.href, name })
  else setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

export async function downloadPdf(request: PatternRequest) {
  const bytes = await post<Uint8Array>('pdf', request)
  saveBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), fileName(request.title, 'pdf'))
}

export async function downloadSvg(request: PatternRequest) {
  const svg = await post<string>('svg', request)
  saveBlob(new Blob([svg], { type: 'image/svg+xml' }), fileName(request.title, 'svg'))
}
