/// <reference lib="webworker" />
import { buildPattern, checkFurStaged, CutCache, runCutSearch, type PatternOptions } from '../pattern/buildPattern'
import type { SeamLayer } from '../model/regions'
import { sanitizeDesign } from '../model/design'
import { rasterizeFlow } from '../render/furFlow'

const post = (message: unknown, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(message, transfer)

// A seam check answers twice: the pieces at once, then the cuts the pattern makes by itself. The cut
// search runs a piece at a time with the messages that came in meanwhile in between (a newer check,
// a pattern, the fur direction), and is dropped as soon as a newer check comes in.
const cutCache = new CutCache()
let latestCheck = 0
const turns = new MessageChannel()
const waiting: (() => void)[] = []
turns.port1.onmessage = () => waiting.shift()?.()
/** Resolves once the messages already waiting have run. */
const nextTurn = () =>
  new Promise<void>((resolve) => {
    waiting.push(resolve)
    turns.port2.postMessage(null)
  })

self.onmessage = (e: MessageEvent<{ id: number; design: unknown; options: PatternOptions; check?: boolean; cutsId?: number; layer?: SeamLayer }>) => {
  const { id, design, options, cutsId } = e.data
  try {
    if (e.data.check) {
      const run = ++latestCheck
      const { check, search } = checkFurStaged(sanitizeDesign(design), { autoSplit: options.autoSplit, quality: options.quality }, cutCache, e.data.layer ?? 'fur')
      post({ id, result: check })
      if (cutsId === undefined) return
      runCutSearch(search, nextTurn, () => run !== latestCheck).then(
        (cuts) => post({ id: cutsId, result: cuts }),
        (err) => post({ id: cutsId, error: (err as Error).message ?? String(err) }),
      )
      return
    }
    const result = buildPattern(sanitizeDesign(design), options)
    if (options.flowOnly) {
      const field = rasterizeFlow(result.flow ?? new Float32Array(0))
      post({ id, result: field }, [field.data.buffer])
    } else post({ id, result })
  } catch (err) {
    const error = (err as Error).message ?? String(err)
    post({ id, error })
    if (cutsId !== undefined) post({ id: cutsId, error })
  }
}
