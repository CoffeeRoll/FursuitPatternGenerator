import { describe, expect, it } from 'vitest'
import { EAR_STYLES, activeEarStyle, applyEarStyle } from '../src/model/earStyles'
import { EAR_SIDE_KEYS, defaultDesign, earParamsFor, earSideShape, earsDiffer, isSymmetric, sanitizeDesign, type Design } from '../src/model/design'
import { EarModel, notchDip } from '../src/model/earModel'
import { PARAM_DEF_MAP, defaultParams, type HeadParams } from '../src/model/params'
import { scaleSizes } from '../src/model/scaleToFit'
import { designHead } from '../src/model/designHead'
import { buildPattern } from '../src/pattern/buildPattern'
import { buildPrint } from '../src/print/buildPrint'
import { buildEarParts } from '../src/render/featureGeometry'
import { buildGuide } from '../src/guide/assembly'

const draft = { seamAllowance: 6.35, quality: 'draft' } as const

const ear = (p: Partial<HeadParams> = {}) => new EarModel({ ...defaultParams(), ...p })

/** A design whose right ear is shorter, droops and has an inward-curving inner edge. */
function asymmetric(): Design {
  const d = defaultDesign()
  return {
    ...d,
    params: { ...d.params, earTipLean: 0.3, earNotch: 0.5 },
    earRight: { ...earSideShape(d.params), earHeight: d.params.earHeight - 35, earTiltOut: 60, earInnerCurve: -0.3 },
  }
}

describe('ear outline', () => {
  it('with the default values is the plain symmetric outline', () => {
    const e = ear()
    for (const s of [0, 0.2, 0.5, 0.8, 1]) {
      const g = e.edges(s)
      expect(g.x0).toBe(0)
      expect(g.inner).toBeCloseTo(e.halfWidth(s), 9)
      expect(g.outer).toBeCloseTo(e.halfWidth(s), 9)
    }
    // The surface is the old one: x = halfWidth · w.
    expect(e.inner(0.5, 0.4)[0]).toBeCloseTo(0.5 * e.halfWidth(0.4), 9)
    expect(e.inner(-0.5, 0.4)[0]).toBeCloseTo(-0.5 * e.halfWidth(0.4), 9)
  })

  it('leans the tip, curves each edge on its own and keeps the base', () => {
    const plain = ear()
    const lean = ear({ earTipLean: 0.5 })
    expect(lean.edges(1).x0).toBeCloseTo(0.5 * (lean.W / 2), 9)
    expect(lean.edges(0)).toEqual(plain.edges(0))
    const lean2 = ear({ earTipLean: -0.5 })
    expect(lean2.edges(1).x0).toBeLessThan(0)

    const bow = ear({ earInnerCurve: 0.4, earInnerPeak: 0.3 })
    const g = bow.edges(0.3)
    expect(g.inner).toBeCloseTo(1.4 * plain.halfWidth(0.3), 9)
    expect(g.outer).toBeCloseTo(plain.halfWidth(0.3), 9)
    // The curve fades out toward the base and the tip.
    expect(bow.edges(0).inner).toBeCloseTo(plain.halfWidth(0), 9)
    expect(bow.edges(0.95).inner / plain.halfWidth(0.95)).toBeLessThan(1.05)

    const pinch = ear({ earOuterCurve: -0.5, earOuterPeak: 0.6 })
    expect(pinch.edges(0.6).outer).toBeCloseTo(0.5 * plain.halfWidth(0.6), 9)
    expect(pinch.edges(0.6).inner).toBeCloseTo(plain.halfWidth(0.6), 9)
  })

  it('cuts a notch into either edge', () => {
    const plain = ear()
    const out = ear({ earNotch: 0.6, earNotchAt: 0.5 })
    expect(out.edges(0.5).outer).toBeCloseTo(0.4 * plain.halfWidth(0.5), 9)
    expect(out.edges(0.5).inner).toBeCloseTo(plain.halfWidth(0.5), 9)
    // A short nick: well away from it the edge is untouched.
    expect(out.edges(0.75).outer).toBeCloseTo(plain.halfWidth(0.75), 9)
    expect(notchDip(0.5, 0.5, 125)).toBe(1)
    const inn = ear({ earNotch: -0.6, earNotchAt: 0.5 })
    expect(inn.edges(0.5).inner).toBeCloseTo(0.4 * plain.halfWidth(0.5), 9)
    expect(inn.edges(0.5).outer).toBeCloseTo(plain.halfWidth(0.5), 9)
  })

  it('draws a closed outline from the base up the outer edge and down the inner one', () => {
    const e = ear({ earTipLean: 0.4, earNotch: 0.5 })
    const o = e.outline(40)
    expect(o.length).toBe(81)
    expect(o[0][1]).toBe(0)
    expect(o[40][1]).toBeCloseTo(e.H, 9)
    expect(o[0][0]).toBeGreaterThan(0)
    expect(o[80][0]).toBeLessThan(0)
    expect(o[40][0]).toBeGreaterThan(0)
  })

  it('has every new value in range with defaults that change nothing', () => {
    for (const k of ['earTipLean', 'earInnerCurve', 'earOuterCurve', 'earNotch'] as const) expect(PARAM_DEF_MAP[k].default).toBe(0)
    for (const k of EAR_SIDE_KEYS) expect(PARAM_DEF_MAP[k].group).toBe('ears')
  })
})

describe('left and right ears', () => {
  it('match unless the right ear has its own values', () => {
    const d = defaultDesign()
    expect(d.earRight).toBeNull()
    expect(earsDiffer(d)).toBe(false)
    expect(earParamsFor(d, 'right')).toBe(d.params)
    // Its own values, equal to the left: still matching.
    expect(earsDiffer({ ...d, earRight: earSideShape(d.params) })).toBe(false)
    const a = asymmetric()
    expect(earsDiffer(a)).toBe(true)
    expect(isSymmetric(a)).toBe(false)
    const r = earParamsFor(a, 'right')
    expect(r.earHeight).toBe(d.params.earHeight - 35)
    expect(r.earSpread).toBe(d.params.earSpread)
    expect(earParamsFor(a, 'left').earHeight).toBe(d.params.earHeight)
  })

  it('survive saving and loading, clamped, with missing values from the left ear', () => {
    const a = asymmetric()
    const back = sanitizeDesign(JSON.parse(JSON.stringify(a)))
    expect(back.earRight).toEqual(a.earRight)
    expect(back.params.earNotch).toBe(0.5)
    const odd = sanitizeDesign({ ...a, earRight: { earHeight: 9999, earTiltOut: 'x' } })
    expect(odd.earRight!.earHeight).toBe(PARAM_DEF_MAP.earHeight.max)
    expect(odd.earRight!.earTiltOut).toBe(a.params.earTiltOut)
    expect(sanitizeDesign({ ...a, earRight: 5 }).earRight).toBeNull()
    // Older designs have neither.
    const old = sanitizeDesign({ params: { earHeight: 140 } })
    expect(old.earRight).toBeNull()
    expect(old.params.earNotch).toBe(0)
  })

  it('build their own 3D ears', () => {
    const a = asymmetric()
    const model = designHead(a)
    const top = (side: 'left' | 'right') => {
      let y = -Infinity
      for (const p of buildEarParts(model, a, side)) for (let i = 1; i < p.mesh.positions.length; i += 3) y = Math.max(y, p.mesh.positions[i])
      return y
    }
    // The shorter, drooping right ear reaches less high.
    expect(top('right')).toBeLessThan(top('left') - 20)
  })

  it('give left and right pattern pieces, ear inserts and guide text', () => {
    const same = buildPattern(defaultDesign(), draft)
    const earsOf = (r: typeof same) => r.pieces.filter((p) => /^(Ear|Inner ear)/.test(p.name))
    // A new design's ears have the wrap band: Ear back, Ear front, Inner ear and Ear insert, a pair of each.
    expect(earsOf(same).map((p) => p.quantity)).toEqual([2, 2, 2, 2])

    const a = asymmetric()
    const r = buildPattern(a, draft)
    const named = (n: string) => r.pieces.find((p) => p.name === n)!
    for (const n of ['Ear back', 'Ear front', 'Inner ear', 'Ear insert'])
      for (const side of ['left', 'right']) {
        const p = named(`${n} (${side})`)
        expect(p, `${n} (${side})`).toBeTruthy()
        expect(p.quantity).toBe(1)
        expect(p.mirrored).toBe(false)
      }
    // The right ear is shorter: smaller pieces.
    expect(named('Ear back (right)').stats.area).toBeLessThan(named('Ear back (left)').stats.area * 0.85)
    // Placed on the head: the left ear on +x, the right on −x.
    const shape = (n: string) => r.shapes!.find((s) => s.id === named(n).id)!
    const meanX = (s: ReturnType<typeof shape>) => {
      let x = 0
      for (let i = 0; i < s.positions.length; i += 3) x += s.positions[i]
      return x / (s.positions.length / 3)
    }
    expect(meanX(shape('Ear back (left)'))).toBeGreaterThan(30)
    expect(meanX(shape('Ear back (right)'))).toBeLessThan(-30)

    const guide = buildGuide(a, r)
    const text = guide.steps.flatMap((s) => s.text).join(' ')
    expect(text).toMatch(/left and right Ear inserts/)
  })

  it('print each ear from its own shape', () => {
    const a = asymmetric()
    const settings = { wall: 2.4, bed: [220, 220, 250] as [number, number, number], split: true, resolution: 'draft' as const, inset: 0, includeEars: true, includeEyes: false }
    const parts = buildPrint({ ...a, features: { ...a.features, baseType: 'printed' } }, settings).parts.filter((p) => p.kind === 'ear')
    const left = parts.find((p) => p.name === 'Ear left')!
    const right = parts.find((p) => p.name === 'Ear right')!
    expect(left.watertight).toBe(true)
    expect(right.watertight).toBe(true)
    // Printed standing on the base: the height is the ear's.
    expect(right.size[2]).toBeLessThan(left.size[2] - 20)
  })

  it('take ear styles one ear at a time, keeping a notch', () => {
    const a = asymmetric()
    const feline = EAR_STYLES.find((s) => s.id === 'feline')!
    const r = applyEarStyle(a, feline, 'right')
    expect(r.earRight!.earHeight).toBe(feline.shape.earHeight)
    expect(r.earRight!.earInnerCurve).toBe(0)
    expect(r.earRight!.earTiltOut).toBe(60)
    expect(r.params).toBe(a.params)
    expect(activeEarStyle(r, 'right')?.id).toBe('feline')
    expect(activeEarStyle(r, 'left')).toBeNull()
    const l = applyEarStyle(a, feline, 'left')
    expect(l.params.earTipLean).toBe(0)
    expect(l.params.earNotch).toBe(0.5)
    expect(l.earRight).toBe(a.earRight)
    // With matching ears a style changes both.
    const both = applyEarStyle(defaultDesign(), feline, 'right')
    expect(both.earRight).toBeNull()
    expect(both.params.earHeight).toBe(feline.shape.earHeight)
  })

  it('scale with the head', () => {
    const a = asymmetric()
    const s = scaleSizes(a.earRight!, 1.2)
    expect(s.earHeight).toBeCloseTo(a.earRight!.earHeight * 1.2, 0)
    expect(s.earWidth).toBeCloseTo(a.earRight!.earWidth * 1.2, 0)
    expect(s.earTiltOut).toBe(a.earRight!.earTiltOut)
    expect(s.earNotch).toBe(a.earRight!.earNotch)
  })
})
