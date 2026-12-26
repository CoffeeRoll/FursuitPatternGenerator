import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BASES, baseDefaults, buildHead, sanitizeBaseParams, setToonyBase, TOONY_BASE_PRESETS } from '../src/model/bases'
import { sanitizeDesign, type Design } from '../src/model/design'
import { buildRegions } from '../src/model/regions'
import type { TableSurface } from '../src/model/tableSurface'
import { loadStyledPresets } from './presetLoader'

// The stand-in base works end to end: every mammal's Toony preset builds on it, gives finite
// surfaces and landmarks, and the regions (panels, nose, eyes, seams) can be built on it.

describe('the stub base', () => {
  let designs: { id: string; design: Design }[] = []
  beforeAll(() => {
    setToonyBase('stub')
    designs = loadStyledPresets('toony').filter(({ id }) => TOONY_BASE_PRESETS.includes(id))
  })
  afterAll(() => setToonyBase(null))

  it('is registered and gives the mammals its own Toony values', () => {
    expect(BASES.stub.label).toBe('Stub')
    expect(designs).toHaveLength(TOONY_BASE_PRESETS.length)
    for (const { id, design } of designs) expect(design.base, id).toBe('stub')
    const fox = designs.find((d) => d.id === 'fox')!.design
    expect(fox.params.muzzleLength).toBe(95)
    expect((fox.params as unknown as Record<string, number>).blend).toBe(40)
  })

  it('keeps its own slider through saving and loading', () => {
    const raw = { ...baseDefaults('stub'), blend: 66 }
    expect((sanitizeBaseParams('stub', raw) as unknown as Record<string, number>).blend).toBe(66)
    const fox = designs.find((d) => d.id === 'fox')!.design
    const again = sanitizeDesign(JSON.parse(JSON.stringify(fox)))
    expect(again.base).toBe('stub')
    expect(again.params).toEqual(fox.params)
  })

  it('builds every Toony mammal with finite surfaces, landmarks and regions', () => {
    for (const { id, design } of designs) {
      const head = buildHead(design)
      expect(head.base, id).toBe('stub')
      for (let z = head.zBack + 1; z < head.zFront; z += 23) {
        for (let t = -Math.PI; t <= Math.PI; t += 0.4) {
          for (const v of [...head.point(z, t), ...head.normal(z, t)]) expect(Number.isFinite(v), id).toBe(true)
        }
      }
      expect(head.zBack).toBeLessThan(head.eye.param.z)
      expect(head.eye.param.z).toBeLessThan(head.zFront)
      expect(head.eye.center[1]).toBeGreaterThan(head.cheekCenter[1])
      expect(head.ear.point[1]).toBeGreaterThan(head.eye.center[1])
      expect(head.zMouthCorner).toBeLessThan(head.zFront)
      const nose = head.noseOutline()
      for (let i = 1; i < nose.length; i++) expect(nose[i][0]).toBeGreaterThan(nose[i - 1][0])
      const regions = buildRegions(head, design)
      expect(regions.panels.length, id).toBeGreaterThan(0)
    }
  })

  it('rebuilds the same surface from its tables (the head worker path)', () => {
    const fox = designs.find((d) => d.id === 'fox')!.design
    const a = buildHead(fox) as TableSurface
    const b = buildHead(fox, { base: 'stub', data: a.tables })
    for (const [z, t] of [[0, 0.3], [a.zFront - 5, 2], [a.zBack + 5, -1]]) expect(b.point(z, t)).toEqual(a.point(z, t))
  })
})
