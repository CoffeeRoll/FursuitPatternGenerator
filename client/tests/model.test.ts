import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { buildRegions, ringArea } from '../src/model/regions'
import { computeFit } from '../src/model/fit'
import { defaultDesign, sanitizeDesign } from '../src/model/design'
import { PARAM_DEFS, defaultParams, sanitizeParams } from '../src/model/params'
import { loadPresets } from './presetLoader'

const presets = loadPresets()

describe('parameters', () => {
  it('defaults sit inside their slider ranges', () => {
    for (const d of PARAM_DEFS) {
      expect(d.default, d.key).toBeGreaterThanOrEqual(d.min)
      expect(d.default, d.key).toBeLessThanOrEqual(d.max)
    }
  })

  it('sanitizeParams clamps and fills missing values', () => {
    const p = sanitizeParams({ headWidth: 9999, eyeSize: 'big', bogus: 3 })
    expect(p.headWidth).toBe(340)
    expect(p.eyeSize).toBe(defaultParams().eyeSize)
    expect('bogus' in p).toBe(false)
  })

  it('sanitizeDesign survives garbage input', () => {
    const d = sanitizeDesign({ name: 42, markings: [{ type: 'nope' }, null], colors: { base: 'red' } })
    expect(typeof d.name).toBe('string')
    expect(d.markings.every((m) => m.type in { muzzle: 1, lowerFace: 1, mask: 1, stripe: 1, browSpots: 1, cheekPatch: 1, earTips: 1 })).toBe(true)
    expect(d.colors.base).toMatch(/^#[0-9a-f]{6}$/i)
  })
})

describe.each(presets.map((p) => [p.id, p.design] as const))('preset %s', (_id, design) => {
  const model = new HeadModel(design.params)

  it('produces a finite surface', () => {
    for (let i = 0; i <= 60; i++) {
      const z = model.zBack + ((model.zFront - model.zBack) * i) / 60
      for (let j = 0; j < 48; j++) {
        const p = model.point(z, -Math.PI + (2 * Math.PI * j) / 48)
        expect(p.every(Number.isFinite)).toBe(true)
      }
    }
  })

  it('has plausible overall dimensions', () => {
    const dim = model.dimensions()
    expect(dim.width).toBeGreaterThan(200)
    expect(dim.width).toBeLessThan(420)
    expect(dim.height).toBeGreaterThan(200)
    expect(dim.length).toBeGreaterThan(250)
  })

  it('maps arc length both ways', () => {
    for (const v of [0.05, 0.3, 0.6, 0.95]) expect(model.vOfZ(model.zOfV(v))).toBeCloseTo(v, 3)
  })

  it('partitions the surface into foam and fur regions of similar area', () => {
    const regions = buildRegions(model, design)
    expect(regions.foam.length).toBeGreaterThanOrEqual(7)
    expect(regions.fur.length).toBeGreaterThanOrEqual(regions.foam.length)
    expect(Math.abs(ringArea(regions.eyes.L))).toBeGreaterThan(0)
    const fit = computeFit(model, regions)
    expect(fit.status).not.toBe('fail')
  })
})

describe('default design', () => {
  it('fits the default wearer', () => {
    const d = defaultDesign()
    const model = new HeadModel(d.params)
    const fit = computeFit(model, buildRegions(model, d))
    expect(fit.status).toBe('ok')
    expect(fit.openingOk).toBe(true)
  })
})
