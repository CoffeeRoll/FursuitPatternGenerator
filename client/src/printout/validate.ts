import { PAPERS, findPaper } from './paper'
import type { PatternRequest } from './types'

export const MAX_PIECES = 300
export const MAX_POINTS_PER_PIECE = 20_000

/** Problems that stop a pattern from being laid out or printed (empty when it is fine). */
export function validateRequest(req: PatternRequest): string[] {
  const errors: string[] = []
  if (req.pieces.length === 0) errors.push('At least one piece is required.')
  if (req.pieces.length > MAX_PIECES) errors.push(`At most ${MAX_PIECES} pieces.`)
  for (const p of req.pieces) {
    const pts = p.outline.length + p.holes.reduce((n, h) => n + h.length, 0)
    if (p.outline.length < 3) errors.push(`${p.name}: an outline needs at least three points.`)
    else if (pts > MAX_POINTS_PER_PIECE) errors.push(`${p.name}: too many points (${pts}).`)
    else if (!(p.seamAllowance >= 0 && p.seamAllowance <= 50)) errors.push(`${p.name}: seam allowance must be between 0 and 50 mm.`)
    else if (p.outline.some(([x, y]) => !Number.isFinite(x) || !Number.isFinite(y) || Math.abs(x) > 5000 || Math.abs(y) > 5000))
      errors.push(`${p.name}: coordinates out of range.`)
    if (errors.length) break
  }
  if (!findPaper(req.paper.size)) errors.push(`Unknown paper size. Use one of: ${PAPERS.map((p) => p.id).join(', ')}.`)
  if (req.paper.orientation !== 'portrait' && req.paper.orientation !== 'landscape')
    errors.push('Orientation must be portrait or landscape.')
  const ft = req.foamThickness
  if (ft != null && !(Number.isFinite(ft) && ft >= 1 && ft <= 60)) errors.push('Foam thickness must be between 1 and 60 mm.')
  return errors
}

/** A copy of the request with a usable title (at most 120 characters). Throws when the request is invalid. */
export function checkedRequest(req: PatternRequest): PatternRequest {
  const errors = validateRequest(req)
  if (errors.length) throw new Error(errors.join(' '))
  const title = (req.title ?? 'Fursuit head pattern').slice(0, 120)
  return { ...req, title }
}

/** A safe download file name from the pattern title. */
export function fileName(title: string, ext: string): string {
  let safe = [...(title || 'pattern')]
    .map((c) => (/[\p{L}\p{N}]/u.test(c) ? c : '-'))
    .join('')
    .replace(/^-+|-+$/g, '')
  if (!safe) safe = 'pattern'
  if (safe.length > 60) safe = safe.slice(0, 60)
  return `${safe}.${ext}`
}
