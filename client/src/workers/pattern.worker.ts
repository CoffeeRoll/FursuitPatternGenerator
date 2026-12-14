/// <reference lib="webworker" />
import { buildPattern, type PatternOptions } from '../pattern/buildPattern'
import { sanitizeDesign } from '../model/design'

self.onmessage = (e: MessageEvent<{ id: number; design: unknown; options: PatternOptions }>) => {
  const { id, design, options } = e.data
  try {
    const result = buildPattern(sanitizeDesign(design), options)
    ;(self as unknown as Worker).postMessage({ id, result })
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: (err as Error).message ?? String(err) })
  }
}
