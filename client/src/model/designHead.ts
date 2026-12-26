import type { Design } from './design'
import type { HeadBase } from './headBase'
import { type BaseTables, buildHead, headOptions } from './bases'

export { headOptions }

/** The head model of a design: its base, built from its parameters and the shape options its features call for. */
export function designHead(design: Pick<Design, 'base' | 'params' | 'features'>, tables?: BaseTables): HeadBase {
  return buildHead(design, tables)
}
