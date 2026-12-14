/// <reference lib="webworker" />
import { generateStrands, type StrandOptions, type StrandSource } from '../render/strands'

self.onmessage = (e: MessageEvent<{ id: number; sources: StrandSource[]; opts: StrandOptions }>) => {
  const { id, sources, opts } = e.data
  try {
    const set = generateStrands(sources, opts)
    const transfer = [set.root, set.normal, set.comb, set.color, set.clump, set.params].map((a) => a.buffer as ArrayBuffer)
    ;(self as unknown as Worker).postMessage({ id, set }, [...new Set(transfer)])
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: (err as Error).message ?? String(err) })
  }
}
