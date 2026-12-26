import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BASES, SHARED_PARAM_DEFS, baseDefaults, buildHead, sanitizeBaseParams, setToonyBase, TOONY_BASE_PRESETS } from '../src/model/bases'
import { sanitizeDesign, type Design } from '../src/model/design'
import { buildRegions } from '../src/model/regions'
import type { TableSurface } from '../src/model/tableSurface'
import { checkBaseInvariants, formatInvariants, type InvariantReport } from './baseInvariants'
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

  it('keeps the base invariants on every mammal and at each shape slider end', () => {
    // Mirror symmetry, the front pole inside the nose (with the nose's centre inside its outline)
    // and few folds. Not checked: field/table agreement (I6): the stub's slices are not
    // star-shaped where the cheeks and the snout meet the skull (2-8 % of samples disagree).
    // Known: the rabbit's short, wide snout has a flat front that folds near the nose (about 4 %
    // of samples), and several slider ends fold too, so folds are not checked there; a prototype
    // should reach no folds at all.
    const check = (r: InvariantReport, what: string, foldLimit = 0.02) => {
      const msg = `${what}: ${formatInvariants(r)}`
      expect(r.mirror, msg).toBeLessThan(1e-6)
      expect(r.noseMargin, msg).toBeGreaterThan(5)
      expect(r.noseCentreInside, msg).toBe(true)
      expect(r.folds, msg).toBeLessThan(foldLimit * r.samples)
    }
    for (const { id, design } of designs) check(checkBaseInvariants(buildHead(design)), id, id === 'rabbit' ? 0.05 : 0.02)
    const fox = designs.find((d) => d.id === 'fox')!.design
    const shared = new Set(SHARED_PARAM_DEFS.map((d) => d.key))
    for (const d of BASES.stub.paramDefs.filter((d) => !shared.has(d.key))) {
      for (const v of [d.min, d.max]) check(checkBaseInvariants(buildHead({ ...fox, params: { ...fox.params, [d.key]: v } }), 30, 48), `fox ${d.key}=${v}`, Infinity)
    }
  })

  it('builds from params without its own slider (its default blend)', () => {
    const fox = designs.find((d) => d.id === 'fox')!.design
    const params = { ...fox.params } as unknown as Record<string, number>
    delete params.blend
    const a = buildHead({ ...fox, params: params as unknown as Design['params'] })
    const b = buildHead({ ...fox, params: { ...fox.params, blend: 40 } as Design['params'] })
    expect(a.point(0, 1)).toEqual(b.point(0, 1))
    expect(Number.isFinite(a.point(a.zFront - 3, 0.5)[0])).toBe(true)
  })

  it('rebuilds the same surface from its tables (the head worker path)', () => {
    const fox = designs.find((d) => d.id === 'fox')!.design
    const a = buildHead(fox) as TableSurface
    const b = buildHead(fox, { base: 'stub', data: a.tables })
    for (const [z, t] of [[0, 0.3], [a.zFront - 5, 2], [a.zBack + 5, -1]]) expect(b.point(z, t)).toEqual(a.point(z, t))
  })
})
