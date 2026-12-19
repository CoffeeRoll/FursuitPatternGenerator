/// <reference lib="webworker" />
import { buildPattern, checkFurPieces, type PatternOptions } from '../pattern/buildPattern'
import { sanitizeDesign } from '../model/design'
import { rasterizeFlow } from '../render/furFlow'

self.onmessage = (e: MessageEvent<{ id: number; design: unknown; options: PatternOptions; check?: boolean }>) => {
  const { id, design, options } = e.data
  try {
    if (e.data.check) {
      ;(self as unknown as Worker).postMessage({ id, result: checkFurPieces(sanitizeDesign(design), { autoSplit: e.data.options.autoSplit, quality: e.data.options.quality }) })
      return
    }
    const result = buildPattern(sanitizeDesign(design), options)
    if (options.flowOnly) {
      const field = rasterizeFlow(result.flow ?? new Float32Array(0))
      ;(self as unknown as Worker).postMessage({ id, result: field }, [field.data.buffer])
    } else (self as unknown as Worker).postMessage({ id, result })
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: (err as Error).message ?? String(err) })
  }
}
