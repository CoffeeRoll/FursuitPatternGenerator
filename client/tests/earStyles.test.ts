import { describe, expect, it } from 'vitest'
import { EAR_STYLES, activeEarStyle, applyEarStyle, earOutline } from '../src/model/earStyles'
import { defaultDesign, sanitizeDesign, sanitizeEarFur } from '../src/model/design'
import { PARAM_DEF_MAP, sanitizeParams } from '../src/model/params'
import { pileText } from '../src/model/fur'
import { buildPattern } from '../src/pattern/buildPattern'
import { HeadModel } from '../src/model/headModel'
import { buildEarParts } from '../src/render/featureGeometry'

const draft = { seamAllowance: 6.35, quality: 'draft' } as const

describe('ear styles', () => {
  it('offers a range from small ears to large fluffy ones, all within the sliders', () => {
    expect(EAR_STYLES.length).toBeGreaterThanOrEqual(8)
    expect(new Set(EAR_STYLES.map((s) => s.id)).size).toBe(EAR_STYLES.length)
    const height = (s: (typeof EAR_STYLES)[number]) => s.shape.earHeight
    const plain = EAR_STYLES.filter((s) => s.fur.back === null)
    const fluffy = EAR_STYLES.filter((s) => s.fur.back !== null)
    // Plain styles shortest to tallest, then the fluffy ones.
    for (let i = 1; i < plain.length; i++) expect(height(plain[i])).toBeGreaterThan(height(plain[i - 1]))
    expect(EAR_STYLES.slice(-fluffy.length)).toEqual(fluffy)
    expect(fluffy.length).toBeGreaterThanOrEqual(1)
    for (const s of fluffy) expect(s.fur.inner!).toBeGreaterThan(40)
    for (const s of EAR_STYLES)
      for (const [k, v] of Object.entries(s.shape)) {
        const def = PARAM_DEF_MAP[k as keyof typeof PARAM_DEF_MAP]
        expect(v, `${s.id} ${k}`).toBeGreaterThanOrEqual(def.min)
        expect(v, `${s.id} ${k}`).toBeLessThanOrEqual(def.max)
      }
  })

  it('sets the shape and fur but leaves where the ears sit', () => {
    const d = defaultDesign()
    d.params = { ...d.params, earSpread: 90, earTiltOut: 30, earPosition: 0.1 }
    const fluffy = EAR_STYLES.find((s) => s.id === 'fluffy')!
    const out = applyEarStyle(d, fluffy)
    expect(out.params).toMatchObject(fluffy.shape)
    expect(out.params).toMatchObject({ earSpread: 90, earTiltOut: 30, earPosition: 0.1 })
    expect(out.earFur).toEqual(fluffy.fur)
    expect(activeEarStyle(out)?.id).toBe('fluffy')
    // Choosing a plain style takes the long fur off again.
    const round = applyEarStyle(out, EAR_STYLES.find((s) => s.id === 'round')!)
    expect(round.earFur).toEqual({ back: null, inner: null })
    expect(activeEarStyle(round)?.id).toBe('round')
    // Any slider change and it is no longer that style.
    expect(activeEarStyle({ ...round, params: { ...round.params, earHeight: round.params.earHeight + 5 } })).toBeNull()
  })

  it('draws a closed, symmetric outline at the ear size', () => {
    for (const s of EAR_STYLES) {
      const o = earOutline(s.shape)
      expect(o[0][1]).toBe(0)
      const top = Math.max(...o.map((p) => p[1]))
      expect(top).toBeCloseTo(s.shape.earHeight)
      const w = Math.max(...o.map((p) => p[0])) - Math.min(...o.map((p) => p[0]))
      expect(w).toBeGreaterThan(0.8 * s.shape.earWidth)
      expect(w).toBeLessThan(1.25 * s.shape.earWidth)
    }
  })

  it('every style builds a valid head and ear pattern', () => {
    for (const s of EAR_STYLES) {
      const d = applyEarStyle(defaultDesign(), s)
      expect(sanitizeParams(d.params)).toEqual(d.params)
      const r = buildPattern(d, draft)
      const ears = r.pieces.filter((p) => /^(Ear back|Inner ear)/.test(p.name))
      expect(ears.length, s.id).toBe(2)
      for (const p of ears) expect(p.stats.maxStretch, `${s.id} ${p.name}`).toBeLessThan(0.2)
    }
  }, 60000)
})

describe('ear fur', () => {
  it('defaults to the head pile and sanitises', () => {
    expect(defaultDesign().earFur).toEqual({ back: null, inner: null })
    expect(sanitizeDesign({}).earFur).toEqual({ back: null, inner: null })
    expect(sanitizeEarFur({ back: 500, inner: 'x' })).toEqual({ back: 80, inner: null })
    expect(sanitizeEarFur({ back: 1, inner: 33.3 })).toEqual({ back: 3, inner: 33.5 })
  })

  it('puts the ear pile on the ear pieces and the 3D ears', () => {
    const d = applyEarStyle(defaultDesign(), EAR_STYLES.find((s) => s.id === 'fluffy')!)
    const r = buildPattern(d, draft)
    const back = r.pieces.find((p) => p.name === 'Ear back')!
    const inner = r.pieces.find((p) => p.name === 'Inner ear')!
    expect(back.info.join(' ')).toContain(pileText(d.earFur.back!))
    expect(inner.info.join(' ')).toContain(pileText(d.earFur.inner!))
    // The head keeps its own pile.
    expect(r.pieces.find((p) => p.name === 'Cheek')!.info.join(' ')).toContain(pileText(d.fur.pile))
    const parts = buildEarParts(new HeadModel(d.params), d)
    // The back pile also goes on the border of back fur wrapping onto the front.
    expect(Object.fromEntries(parts.map((p) => [p.role, p.pile]))).toEqual({ outer: d.earFur.back, rim: d.earFur.back, inner: d.earFur.inner })
  }, 30000)
})
