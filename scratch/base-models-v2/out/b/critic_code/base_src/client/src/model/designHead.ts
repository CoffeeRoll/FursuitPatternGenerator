import type { Design } from './design'
import { HeadModel, type HeadOptions, type HeadTables } from './headModel'

/** Shape options a design adds to its head: flat eyes get a flat bed in the head around them. */
export function headOptions(design: Pick<Design, 'features'>): HeadOptions {
  return { flatEyes: design.features.eyeStyle === 'flat' }
}

/** The head model of a design (its parameters plus the shape options its features call for). */
export function designHead(design: Pick<Design, 'params' | 'features'>, tables?: HeadTables): HeadModel {
  return new HeadModel(design.params, tables, headOptions(design))
}
