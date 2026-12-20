import type { Design } from '../model/design'
import type { PatternResult } from '../pattern/buildPattern'
import { saveBlob } from '../printout/runPrintout'
import { fileName } from '../printout/validate'
import { buildGuide, type GuideOptions } from './assembly'
import { designHead } from '../model/designHead'
import { buildRegions } from '../model/regions'
import { buildJawHinge } from '../print/jawHinge'
import { buildGuidePdf, guidePaper } from './guidePdf'
import { renderGuideImages } from './renderSteps'

export { buildGuide, pieceKind, joinOrder, type Guide, type GuideStep } from './assembly'
export { buildGuidePdf, guidePaper } from './guidePdf'

/** Builds the assembly guide for a design and its pattern, draws its pictures and downloads the PDF. */
export async function downloadGuide(
  design: Design,
  pattern: Pick<PatternResult, 'pieces' | 'seams' | 'shapes' | 'jawFoam' | 'darts'>,
  opts: {
    title: string
    units: 'mm' | 'in'
    paper: string
    print?: { wall: number; inset: number; jawHinge: 'bolt' | 'pins' }
    onProgress?: (done: number, total: number) => void
  },
) {
  const guide = buildGuide(design, pattern, opts.title, opts.units, hingeOptions(design, opts.print))
  const images = await renderGuideImages(design, pattern, guide, { onProgress: opts.onProgress })
  const bytes = await buildGuidePdf(guide, images, guidePaper(opts.paper))
  saveBlob(new Blob([bytes as BlobPart], { type: 'application/pdf' }), fileName(opts.title, 'pdf').replace(/\.pdf$/, '-assembly-guide.pdf'))
}

/** How a printed moving jaw is hinged, as the 3D print tab would build it. */
function hingeOptions(design: Design, print?: { wall: number; inset: number; jawHinge: 'bolt' | 'pins' }): GuideOptions {
  if (!print || design.features.baseType !== 'printed' || !design.features.movingJaw) return {}
  if (print.jawHinge === 'pins') return { jawHinge: 'pins' }
  try {
    const model = designHead(design)
    const hinge = buildJawHinge(model, buildRegions(model, design), Math.max(0.8, print.wall), print.inset)
    return { jawHinge: 'bolt', boltLength: hinge.boltLength }
  } catch {
    return { jawHinge: 'bolt' }
  }
}
