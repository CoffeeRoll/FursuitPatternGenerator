import type { HeadBase } from './headBase'
import { type BaseTables, type HeadDesign, type HeadSurface, buildHead, headOptions } from './bases'
import { hasDetails } from './details'

export { headOptions }

/**
 * The head model of a design: its base, built from its parameters and the shape options its
 * features call for, with its details. `surface` picks the surface under the fur (the default) or
 * the base's own (see `HeadSurface`).
 */
export function designHead(design: HeadDesign, tables?: BaseTables, surface: HeadSurface = 'fur'): HeadBase {
  return buildHead(design, tables, surface)
}

/** Whether a design's base surface differs from the one under its fur (details added on top). */
export function hasAddedDetails(design: HeadDesign): boolean {
  return hasDetails(design.details, 'added')
}
