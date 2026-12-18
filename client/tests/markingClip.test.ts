import { describe, expect, it } from 'vitest'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'

/**
 * Painting a marking onto the fur panels is polygon clipping, and the clipper can throw when a
 * marking's edge runs almost exactly along a panel's edge. On the toony bear with the chin fully
 * receded that happened (Chin recede 0.98 and 1): the regions failed to build and the app kept
 * the stale paint. The clipping is retried on a fine grid now, so the marking comes out as it
 * does a hair to either side of those settings.
 */
describe('markings survive outlines that run on top of each other', () => {
  const marked = (chinRecede: number) => {
    const design = structuredClone(loadStyledPresets('toony').find((p) => p.id === 'bear')!.design)
    design.params.chinRecede = chinRecede
    const regions = buildRegions(designHead(design), design)
    return regions.fur.filter((r) => r.marking).length
  }
  it('toony bear, chin fully receded: the regions build and every marked piece is there', () => {
    const before = marked(0.97)
    expect(before).toBeGreaterThan(0)
    expect(marked(0.98)).toBe(before)
    expect(marked(1)).toBe(before)
  }, 60000)
})
