import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { sanitizeDesign, type Design } from '../src/model/design'
import { HAIR_BASE_OFFSET, HAIR_LIMITS, HAIR_STYLES, HairModel, defaultHair, hairStyleSettings, sanitizeHair, type Hair, type HairStyle } from '../src/model/hair'
import { buildPattern } from '../src/pattern/buildPattern'
import { buildHairMesh } from '../src/render/hairGeometry'
import { furDirections } from '../src/render/furMaterial'
import { generateStrands, vertexNormals } from '../src/render/strands'
import { buildParamMesh } from '../src/render/headGeometry'
import { loadStyledPresets } from './presetLoader'

const fox = loadStyledPresets('toony').find((p) => p.id === 'fox')!.design
const withHair = (d: Design, style: HairStyle, extra: Partial<Hair> = {}): Design => ({
  ...d,
  hair: { ...defaultHair(), enabled: true, ...hairStyleSettings(style), ...extra },
})

describe('hair settings', () => {
  it('default to no hair, and old designs load without it', () => {
    expect(defaultHair().enabled).toBe(false)
    const d = sanitizeDesign({ name: 'Old' })
    expect(d.hair).toEqual(defaultHair())
  })

  it('are clamped and cleaned when loaded', () => {
    const h = sanitizeHair({ enabled: true, style: 'beehive', size: 9, pile: -4, puff: 1e9, lift: 'up', color: 'red', side: 'up' })
    expect(h.enabled).toBe(true)
    expect(h.style).toBe('tuft')
    expect(h.size).toBe(HAIR_LIMITS.size.max)
    expect(h.pile).toBe(HAIR_LIMITS.pile.min)
    expect(h.puff).toBe(HAIR_LIMITS.puff.max)
    expect(h.lift).toBe(hairStyleSettings('tuft').lift)
    expect(h.color).toBeNull()
    expect(h.side).toBe('left')
    expect(sanitizeHair({ style: 'mohawk', color: '#AABBCC' })).toMatchObject({ style: 'mohawk', color: '#aabbcc', pile: hairStyleSettings('mohawk').pile })
  })

  it('choosing a style sets its pile, puff and lift', () => {
    for (const st of HAIR_STYLES) expect(hairStyleSettings(st.id)).toEqual({ style: st.id, pile: st.pile, puff: st.puff, lift: st.lift })
  })
})

describe('hair on the head', () => {
  for (const style of ['toony', 'realistic'] as const)
    it(`sits on top of every ${style} head, in every style`, () => {
      for (const { id, design } of loadStyledPresets(style)) {
        const model = new HeadModel(design.params)
        for (const st of HAIR_STYLES) {
          const h = new HairModel(model, { ...defaultHair(), enabled: true, ...hairStyleSettings(st.id) })
          const where = `${id} ${st.id}`
          // the scalp frame maps back and forth
          for (const [s, w] of h.outlineSW) {
            const [u, v] = h.toParam(s, w)
            const [s2, w2] = h.fromParam(u, v)
            expect(Math.hypot(s - s2, w - w2), where).toBeLessThan(0.1)
          }
          // counter-clockwise in the head's (u, v), on the upper half of the head
          let area = 0
          const ring = h.outlineUV
          for (let i = 0; i < ring.length; i++) {
            const [x1, y1] = ring[i]
            const [x2, y2] = ring[(i + 1) % ring.length]
            area += x1 * y2 - x2 * y1
            expect(Math.abs(ring[i][0]), where).toBeLessThan(Math.PI / 2)
          }
          expect(area, where).toBeGreaterThan(0)
          // the top of the hair is above the eyes
          const [uc, vc] = h.toParam(h.center[0], 0)
          expect(model.evalUV(uc, vc)[1], where).toBeGreaterThan(model.eye.center[1] + 40)
        }
      }
    }, 60_000)

  it('domes up by the puff height in the middle and meets the head at its edge', () => {
    const model = new HeadModel(fox.params)
    const h = new HairModel(model, { ...defaultHair(), enabled: true, ...hairStyleSettings('pompadour'), puff: 30 })
    const [uc, vc] = h.toParam(h.center[0], h.center[1])
    expect(h.height(uc, vc)).toBeCloseTo(HAIR_BASE_OFFSET + 30, 3)
    for (const [u, v] of h.outlineUV.filter((_, i) => i % 7 === 0)) expect(h.height(u, v)).toBeLessThan(HAIR_BASE_OFFSET + 0.5)
    expect(h.covers(uc, vc)).toBe(true)
    expect(h.covers(uc, vc + 0.3)).toBe(false)
  })

  it('is combed the way the style goes', () => {
    const model = new HeadModel(fox.params)
    const combAtCentre = (hair: Hair) => {
      const h = new HairModel(model, hair)
      return h.comb(...h.toParam(h.center[0], 0))
    }
    const base = { ...defaultHair(), enabled: true }
    expect(combAtCentre({ ...base, ...hairStyleSettings('mohawk') })[2]).toBeLessThan(-0.9) // back
    expect(combAtCentre({ ...base, ...hairStyleSettings('fringe') })[2]).toBeGreaterThan(0.9) // forward
    expect(combAtCentre({ ...base, ...hairStyleSettings('swept'), side: 'left' })[0]).toBeGreaterThan(0.5)
    expect(combAtCentre({ ...base, ...hairStyleSettings('swept'), side: 'right' })[0]).toBeLessThan(-0.5)
    // a swept style mirrors its outline too
    const l = new HairModel(model, { ...base, ...hairStyleSettings('swept'), side: 'left' })
    const r = new HairModel(model, { ...base, ...hairStyleSettings('swept'), side: 'right' })
    const n = l.outlineSW.length
    l.outlineSW.forEach(([s, w], i) => {
      const [s2, w2] = r.outlineSW[(n - i) % n]
      expect(s2).toBeCloseTo(s, 6)
      expect(w2).toBeCloseTo(-w, 6)
    })
  })

  it('size, width and offset move and scale the patch', () => {
    const model = new HeadModel(fox.params)
    const base = { ...defaultHair(), enabled: true, ...hairStyleSettings('tuft') }
    const a = new HairModel(model, base)
    expect(new HairModel(model, { ...base, size: 1.5 }).footprintArea / a.footprintArea).toBeCloseTo(2.25, 2)
    expect(new HairModel(model, { ...base, width: 1.5 }).footprintArea / a.footprintArea).toBeCloseTo(1.5, 2)
    expect(new HairModel(model, { ...base, offset: 20 }).center[0] - a.center[0]).toBeCloseTo(20, 6)
  })
})

describe('hair render mesh', () => {
  it('faces outward and carries a tangent comb', () => {
    const model = new HeadModel(fox.params)
    for (const st of HAIR_STYLES) {
      const hm = buildHairMesh(model, { ...defaultHair(), enabled: true, ...hairStyleSettings(st.id) })!
      const { positions: P, normals: N, flow: F, indices } = hm.mesh
      expect(indices.length).toBeGreaterThan(300)
      for (let i = 0; i < P.length / 3; i += 5) {
        const q = model.paramOf([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]])
        const n = model.normal(q.z, q.theta)
        expect(N[i * 3] * n[0] + N[i * 3 + 1] * n[1] + N[i * 3 + 2] * n[2], st.id).toBeGreaterThan(0.3)
        const f = [F![i * 3], F![i * 3 + 1], F![i * 3 + 2]]
        expect(Math.hypot(f[0], f[1], f[2])).toBeCloseTo(1, 4)
        expect(Math.abs(f[0] * n[0] + f[1] * n[1] + f[2] * n[2]), st.id).toBeLessThan(0.2)
      }
    }
  })

  it('raises strands and shells that stand up', () => {
    const m = buildParamMesh((u, v) => [u * 100, v * 100, 0], 0, 1, 0, 1, 10, 10)
    const mesh = { ...m, normals: vertexNormals(m.positions, m.indices) }
    const strands = (lift?: number) =>
      generateStrands([{ mesh, flow: [0, -1, 0], color: [1, 1, 1], pile: 40, lift }], { maxStrands: 200, density: 1, seed: 1 })
    const len = (s: ReturnType<typeof strands>, i: number) => Math.hypot(s.comb[i * 3], s.comb[i * 3 + 1], s.comb[i * 3 + 2])
    const flat = strands()
    const up = strands(0.6)
    for (let i = 0; i < 50; i++) {
      expect(len(flat, i)).toBeCloseTo(1, 4)
      expect(len(up, i)).toBeCloseTo(1.6, 4)
    }
    const lean = (lift: number) => furDirections([0, 0, 1], [0, -1, 0], undefined, lift)
    expect(lean(0)[1]).toBeCloseTo(-1, 6)
    expect(lean(1)[1]).toBeCloseTo(-0.2, 6)
  })
})

describe('hair pattern', () => {
  it('cuts each style as fur pieces that lie flat, with the hair line on the head fur', () => {
    for (const st of HAIR_STYLES) {
      const d = withHair(fox, st.id, { color: '#3a2a1a' })
      const r = buildPattern(d)
      const hair = r.pieces.filter((p) => p.id.startsWith('fur:hair'))
      expect(hair.length, st.id).toBeGreaterThan(0)
      for (const p of hair) {
        expect(p.group).toBe('fur')
        expect(p.color).toBe('#3a2a1a')
        expect(p.name).toContain(st.name)
        expect(p.arrow, st.id).not.toBeNull()
        expect(p.stats.maxStretch, `${p.name} stretch`).toBeLessThan(0.15)
        expect(p.info.some((t) => t.includes(`${st.pile} mm`)), p.info.join(' / ')).toBe(true)
        expect(p.info.some((t) => t.startsWith('Hair: sew it onto the head fur'))).toBe(true)
        expect(p.labels.some((l) => l.text.includes('hair line'))).toBe(true)
      }
      if (st.puff >= 3) expect(hair[0].info.some((t) => t.startsWith('Stuff it'))).toBe(true)
      const marked = r.pieces.filter((p) => p.group === 'fur' && p.labels.some((l) => l.text === 'Hair line'))
      expect(marked.length, st.id).toBeGreaterThan(0)
      for (const p of marked) expect(p.guides.length).toBeGreaterThan(0)
    }
  }, 60000)

  it('cuts a puffy dome in gores, mirrored when the style is symmetric', () => {
    const flat = buildPattern(withHair(fox, 'pompadour', { puff: 0 })).pieces.filter((p) => p.id.startsWith('fur:hair'))
    expect(flat.map((p) => p.id)).toEqual(['fur:hair-whole'])
    const puffy = buildPattern(withHair(fox, 'pompadour', { puff: 35 })).pieces.filter((p) => p.id.startsWith('fur:hair'))
    expect(puffy.length).toBeGreaterThanOrEqual(1)
    for (const p of puffy) {
      expect(p.quantity).toBe(2)
      expect(p.mirrored).toBe(true)
    }
    // the halves meet along the middle: a lettered seam
    expect(puffy.some((p) => p.labels.some((l) => /^[A-Z]+$/.test(l.text)))).toBe(true)
    // a stuffed piece is bigger than the flat one
    const area = (ps: typeof puffy) => ps.reduce((a, p) => a + p.stats.area * p.quantity, 0)
    expect(area(puffy)).toBeGreaterThan(area(flat) * 1.4)
    // the swept style is not symmetric: its gores are cut one each
    const swept = buildPattern(withHair(fox, 'swept', { puff: 40 })).pieces.filter((p) => p.id.startsWith('fur:hair'))
    expect(swept.length).toBeGreaterThanOrEqual(2)
    for (const p of swept) expect(p.mirrored).toBe(false)
  }, 60000)

  it('adds nothing when the hair is off', () => {
    const r = buildPattern(fox)
    expect(r.pieces.some((p) => p.id.startsWith('fur:hair'))).toBe(false)
    expect(r.pieces.some((p) => p.labels.some((l) => l.text === 'Hair line'))).toBe(false)
  }, 30000)
})
