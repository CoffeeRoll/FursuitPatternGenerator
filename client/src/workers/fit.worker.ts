/// <reference lib="webworker" />
// Quick fit jobs (Scale to fit, Line up the eyes, Randomise the shape), kept apart from the
// pattern worker so they never wait behind a pattern or fur-direction build.
import { sanitizeDesign } from '../model/design'
import { randomShape } from '../model/randomShape'
import { scaleToFit } from '../model/scaleToFit'
import { alignDesignEyes, type AlignMode } from '../model/vision'

self.onmessage = (e: MessageEvent<{ id: number; design: unknown; fitTarget?: number; align?: AlignMode; random?: { keepFit: boolean } }>) => {
  const { id, design } = e.data
  try {
    const d = sanitizeDesign(design)
    const result = e.data.random
      ? randomShape(d, e.data.random)
      : e.data.align
        ? alignDesignEyes(d, e.data.align)
        : scaleToFit(d.params, e.data.fitTarget ?? 0, d.base)
    ;(self as unknown as Worker).postMessage({ id, result })
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: (err as Error).message ?? String(err) })
  }
}
