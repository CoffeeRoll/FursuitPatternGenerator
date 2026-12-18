import { computeLayout, layoutSummary } from './layout'
import { renderPdf } from './renderPdf'
import { renderSvg } from './renderSvg'
import { checkedRequest } from './validate'
import type { PatternLayout, PatternRequest } from './types'

export type { PatternLayout, PatternRequest, LayoutPlacement, LayoutSection, LayoutPage, PaperSpec } from './types'
export { PAPERS } from './paper'
export { fileName } from './validate'

/** Pages and piece positions for the on-screen preview. */
export function layoutPattern(request: PatternRequest): PatternLayout {
  return layoutSummary(computeLayout(checkedRequest(request)))
}

/** The tiled, print-at-100% PDF. */
export function patternPdf(request: PatternRequest, now = new Date()): Promise<Uint8Array> {
  const req = checkedRequest(request)
  return renderPdf(req, computeLayout(req), now)
}

/** One 1:1 SVG with every section. */
export function patternSvg(request: PatternRequest): string {
  const req = checkedRequest(request)
  return renderSvg(req, computeLayout(req))
}
