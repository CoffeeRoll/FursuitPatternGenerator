import type { Design } from '../model/design'
import type { PatternResult } from '../pattern/buildPattern'
import { saveBlob } from '../printout/runPrintout'
import { fileName } from '../printout/validate'
import { buildGuide } from './assembly'
import { buildGuidePdf, guidePaper } from './guidePdf'
import { renderGuideImages } from './renderSteps'

export { buildGuide, pieceKind, joinOrder, type Guide, type GuideStep } from './assembly'
export { buildGuidePdf, guidePaper } from './guidePdf'

/** Builds the assembly guide for a design and its pattern, draws its pictures and downloads the PDF. */
export async function downloadGuide(
  design: Design,
  pattern: Pick<PatternResult, 'pieces' | 'seams' | 'shapes'>,
  opts: { title: string; units: 'mm' | 'in'; paper: string; onProgress?: (done: number, total: number) => void },
) {
  const guide = buildGuide(design, pattern, opts.title, opts.units)
  const images = await renderGuideImages(design, pattern, guide, { onProgress: opts.onProgress })
  const bytes = await buildGuidePdf(guide, images, guidePaper(opts.paper))
  saveBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), fileName(opts.title, 'pdf').replace(/\.pdf$/, '-assembly-guide.pdf'))
}
