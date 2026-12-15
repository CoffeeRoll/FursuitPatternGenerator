import { describe, expect, it } from 'vitest'
import { toonify, styledPreset } from '../src/model/baseStyle'
import { defaultDesign, sanitizeDesign } from '../src/model/design'
import { HeadModel } from '../src/model/headModel'
import { buildRegions } from '../src/model/regions'
import { computeFit } from '../src/model/fit'
import { PARAM_DEFS, defaultParams } from '../src/model/params'
import { buildPattern } from '../src/pattern/buildPattern'
import { loadPresets, loadStyledPresets } from './presetLoader'

describe('base styles', () => {
  it('toonify keeps every slider in range and gives a tucked-in, defined base', () => {
    for (const { id, design } of loadPresets()) {
      const t = toonify(design.params)
      for (const def of PARAM_DEFS) {
        expect(t[def.key], `${id} ${def.key}`).toBeGreaterThanOrEqual(def.min)
        expect(t[def.key], `${id} ${def.key}`).toBeLessThanOrEqual(def.max)
      }
      expect(t.lowerTaper, id).toBeGreaterThanOrEqual(0.8)
      expect(t.cheekDefinition, id).toBeGreaterThanOrEqual(0.5)
      expect(t.muzzleLength, id).toBeLessThanOrEqual(design.params.muzzleLength)
    }
  })

  it('styledPreset applies the preset variant for that style only', () => {
    const dragon = loadPresets().find((p) => p.id === 'dragon')!
    const toony = styledPreset(dragon.design, 'toony', dragon.variants)
    const realistic = styledPreset(dragon.design, 'realistic', dragon.variants)
    expect(toony.baseStyle).toBe('toony')
    expect(realistic.baseStyle).toBe('realistic')
    expect(toony.params.cheekSize).toBe(dragon.variants!.toony!.params!.cheekSize)
    expect(realistic.params).toEqual(dragon.design.params)
  })

  it('the new default design is toony', () => {
    const d = defaultDesign()
    expect(d.baseStyle).toBe('toony')
    expect(d.params).toEqual(toonify(defaultParams()))
  })

  it('designs saved before lower taper and cheek definition keep their old shape', () => {
    const old = sanitizeDesign({ version: 1, params: { muzzleLength: 70 } })
    expect(old.params.lowerTaper).toBe(0)
    expect(old.params.cheekDefinition).toBe(0)
    expect(old.params.muzzleLength).toBe(70)
    const kept = sanitizeDesign({ version: 1, params: { lowerTaper: 0.6 } })
    expect(kept.params.lowerTaper).toBe(0.6)
    const current = sanitizeDesign({ version: 2, params: {} })
    expect(current.params.lowerTaper).toBe(defaultParams().lowerTaper)
  })

  it('toony heads tuck in toward the bottom more than realistic ones', () => {
    // Widest point in the bottom 40 mm of the head, as a share of the widest point overall.
    const bottomShare = (m: HeadModel) => {
      const pts: number[][] = []
      for (let j = 0; j <= 120; j++) {
        const z = m.zBack + ((m.zFront - m.zBack) * j) / 120
        for (let i = 0; i <= 90; i++) pts.push(m.point(z, (Math.PI * i) / 90))
      }
      const yMin = Math.min(...pts.map((p) => p[1]))
      const widest = Math.max(...pts.map((p) => p[0]))
      return Math.max(...pts.filter((p) => p[1] < yMin + 40).map((p) => p[0])) / widest
    }
    const real = bottomShare(new HeadModel(defaultParams()))
    const toon = bottomShare(new HeadModel(toonify(defaultParams())))
    expect(toon).toBeLessThan(real - 0.05)
  })
})

describe.each(['toony', 'realistic'] as const)('%s base set', (style) => {
  it.each(loadStyledPresets(style).map((p) => [p.id, p.design] as const))('%s fits the wearer and flattens cleanly', (_id, design) => {
    const model = new HeadModel(design.params)
    const fit = computeFit(model, buildRegions(model, design))
    expect(fit.status).toBe('ok')
    if (style === 'realistic') return // the realistic patterns are covered in pattern.test.ts
    const result = buildPattern(design, { seamAllowance: 6.35, quality: 'draft' })
    expect(result.warnings.filter((w) => /Could not/.test(w))).toEqual([])
    for (const p of result.pieces) expect(p.stats.meanStretch, `${p.group}/${p.name}`).toBeLessThan(0.12)
  })
})
