/// <reference lib="webworker" />
// Quick fit jobs (Scale to fit, Line up the eyes), kept apart from the pattern worker so
// they never wait behind a pattern or fur-direction build.
import { sanitizeDesign } from '../model/design'
import { scaleToFit } from '../model/scaleToFit'
import { alignEyes, type AlignMode } from '../model/vision'

self.onmessage = (e: MessageEvent<{ id: number; design: unknown; fitTarget?: number; align?: AlignMode }>) => {
  const { id, design } = e.data
  try {
    const params = sanitizeDesign(design).params
    const result = e.data.align ? alignEyes(params, e.data.align) : scaleToFit(params, e.data.fitTarget ?? 0)
    ;(self as unknown as Worker).postMessage({ id, result })
  } catch (err) {
    ;(self as unknown as Worker).postMessage({ id, error: (err as Error).message ?? String(err) })
  }
}
