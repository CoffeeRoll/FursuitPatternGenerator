import { describe, expect, it } from 'vitest'
import { BIRD_PRESETS, birdPresetParams } from '../src/bases/bird'
import { buildHead } from '../src/model/bases'
import { buildBeakMesh } from '../src/model/beak'
import { sanitizeDesign } from '../src/model/design'
import { buildRegions } from '../src/model/regions'
import { checkBaseInvariants } from './baseInvariants'

// The bird head prototypes (four styles, each with a crow, parrot and toucan beak): reachable only
// through a design's `base`, not offered in the app yet.

const STYLES = ['birdRound', 'birdSleek', 'birdFace', 'birdSleekFace']

describe.each(STYLES)('%s', (base) => {
  it.each(Object.keys(BIRD_PRESETS))('builds a sound head and beak for the %s', (id) => {
    const pr = BIRD_PRESETS[id]
    const design = sanitizeDesign({ base, name: pr.name, params: birdPresetParams(base, id), ...pr.design })
    expect(design.base).toBe(base)
    expect(design.beak?.upper).toBe((pr.design.beak as { upper: string }).upper)
    const head = buildHead(design)
    expect(head.earless).toBe(true)
    expect(head.beak).toBeDefined()

    const inv = checkBaseInvariants(head)
    expect(inv.mirror).toBeLessThan(1e-6)
    expect(inv.folds).toBe(0)
    expect(inv.noseCentreInside).toBe(true)
    // The front pole sits well inside the beak's base.
    expect(inv.noseMargin).toBeGreaterThan(3)

    // The beak's base outline runs round from the top centre to the bottom centre.
    const outline = head.noseOutline()
    expect(outline[0][0]).toBe(0)
    expect(outline[outline.length - 1][0]).toBeCloseTo(Math.PI, 9)
    for (let i = 1; i < outline.length; i++) expect(outline[i][0]).toBeGreaterThan(outline[i - 1][0])

    // Both halves of the beak are finite, closed and open.
    for (const open of [0, 24])
      for (const part of ['upper', 'lower'] as const) {
        const { mesh } = buildBeakMesh(head.beak!, part, part === 'lower' ? open : 0)
        expect(mesh.positions.every(Number.isFinite)).toBe(true)
        expect(mesh.indices.length).toBeGreaterThan(0)
      }

    expect(() => buildRegions(head, design)).not.toThrow()
  })
})

describe('bird designs', () => {
  it('leave mammal designs as they were (no beak colours unless a design has them)', () => {
    expect(sanitizeDesign({}).beak).toBeUndefined()
    expect(sanitizeDesign({ beak: { upper: '#112233' } }).beak?.upper).toBe('#112233')
  })
})
