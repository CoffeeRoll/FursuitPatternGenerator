import { buildGuidePdf, guidePaper } from '../guide/guidePdf'
import { saveBlob } from '../printout/runPrintout'
import { fileName } from '../printout/validate'
import type { HandpawDesign } from './design'
import { buildPawGuide } from './guide'
import { renderPawGuideImages } from './guideImages'
import type { HandpawPattern } from './pattern'
import { buildGuideMeshAsync } from './run'

/** Builds the handpaws' assembly guide, draws its pictures and downloads the PDF. */
export async function downloadPawGuide(
  design: HandpawDesign,
  pattern: HandpawPattern,
  opts: { title: string; units: 'mm' | 'in'; paper: string; onProgress?: (done: number, total: number) => void },
) {
  const g = buildPawGuide(design, pattern, opts.title, opts.units)
  const mesh = await buildGuideMeshAsync(design)
  if (!mesh) throw new Error('The paw could not be shaped for the pictures.')
  const images = await renderPawGuideImages(mesh, design, g, { onProgress: opts.onProgress })
  const bytes = await buildGuidePdf(g.guide, images, guidePaper(opts.paper))
  saveBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), fileName(opts.title, 'pdf').replace(/\.pdf$/, '-assembly-guide.pdf'))
}
