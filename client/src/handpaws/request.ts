import type { PatternRequest } from '../printout'
import type { PatternPiece } from '../pattern/buildPattern'
import type { PatternSettings } from '../state/store'
import { saText } from '../components/patternText'
import type { HandpawPattern } from './pattern'

/** The paws' printout: their pieces with the chosen seam allowance, worded for paws on the cover sheet. */
export function pawRequest(result: HandpawPattern, settings: PatternSettings, title: string): PatternRequest {
  const pieces: PatternPiece[] = result.pieces.map((p) =>
    p.seamAllowance > 0
      ? { ...p, seamAllowance: settings.seamAllowance, info: p.info.map((l) => (l.startsWith('Seam allowance') ? saText(settings.seamAllowance) : l)) }
      : p,
  )
  return {
    title,
    units: settings.units,
    paper: { size: settings.paper, orientation: settings.orientation, marginMm: settings.marginMm, overlapMm: settings.overlapMm },
    groups: ['fur'],
    pieces,
    seams: result.seams,
    notes: result.notes,
    dimensions: { width: result.dimensions.width, height: result.dimensions.length, length: result.dimensions.thickness },
    subject: 'handpaws',
  }
}

