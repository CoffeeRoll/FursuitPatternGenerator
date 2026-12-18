import type { PaperSettings, PaperSpec } from './types'

export const PAPERS: readonly PaperSpec[] = [
  { id: 'letter', name: 'US Letter', widthMm: 215.9, heightMm: 279.4 },
  { id: 'legal', name: 'US Legal', widthMm: 215.9, heightMm: 355.6 },
  { id: 'tabloid', name: 'Tabloid / Ledger', widthMm: 279.4, heightMm: 431.8 },
  { id: 'a4', name: 'A4', widthMm: 210, heightMm: 297 },
  { id: 'a3', name: 'A3', widthMm: 297, heightMm: 420 },
  { id: 'a0', name: 'A0 (copy shop)', widthMm: 841, heightMm: 1189 },
  { id: 'plotter36', name: '36" plotter roll', widthMm: 914.4, heightMm: 1219.2 },
]

export function findPaper(id: string): PaperSpec | undefined {
  return PAPERS.find((p) => p.id.toLowerCase() === id.toLowerCase())
}

/** The paper size, turned for landscape. Unknown sizes fall back to US Letter. */
export function resolvePaper(settings: PaperSettings): PaperSpec {
  const spec = findPaper(settings.size) ?? PAPERS[0]
  return settings.orientation?.toLowerCase() === 'landscape' ? { ...spec, widthMm: spec.heightMm, heightMm: spec.widthMm } : { ...spec }
}
