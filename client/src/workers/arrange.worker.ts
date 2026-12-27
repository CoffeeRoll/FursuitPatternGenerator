/// <reference lib="webworker" />
// Arrange seams for less curve (Seams › Foam seams): a long search, in a worker of its own so that the seam check
// and the pattern never wait behind it. It posts the best layout so far as it goes; stopping it keeps that one.
import { sanitizeDesign } from '../model/design'
import { arrangeFoamSeams } from '../pattern/arrangeFoam'

const post = (msg: unknown) => (self as unknown as Worker).postMessage(msg)

self.onmessage = (e: MessageEvent<{ design: unknown }>) => {
  try {
    const design = sanitizeDesign(e.data.design)
    const done = arrangeFoamSeams(design, { onProgress: (progress) => post({ progress }) })
    post({ done })
  } catch (err) {
    post({ error: (err as Error).message ?? String(err) })
  }
}
