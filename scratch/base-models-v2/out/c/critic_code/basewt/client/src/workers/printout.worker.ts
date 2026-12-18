/// <reference lib="webworker" />
import { layoutPattern, patternPdf, patternSvg, type PatternRequest } from '../printout'

type Job = { id: number; kind: 'layout' | 'pdf' | 'svg'; request: PatternRequest }

self.onmessage = async (e: MessageEvent<Job>) => {
  const { id, kind, request } = e.data
  const post = (msg: unknown, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(msg, transfer)
  try {
    if (kind === 'layout') post({ id, result: layoutPattern(request) })
    else if (kind === 'svg') post({ id, result: patternSvg(request) })
    else {
      const bytes = await patternPdf(request)
      post({ id, result: bytes }, [bytes.buffer])
    }
  } catch (err) {
    post({ id, error: (err as Error).message ?? String(err) })
  }
}
