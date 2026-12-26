import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { sanitizeDesign, type Design } from '../src/model/design'
import {
  CHEEK_FLUFF_LIMITS,
  CHEEK_FLUFF_STYLES,
  CheekFluffModel,
  cheekFluffStyleSettings,
  defaultCheekFluff,
  sanitizeCheekFluff,
  type CheekFluff,
  type CheekFluffStyle,
} from '../src/model/cheekFluff'
import { PATCH_BASE_OFFSET } from '../src/model/furPatch'
import { applyPick, describePick } from '../src/model/picking'
import { buildPattern } from '../src/pattern/buildPattern'
import { buildCheekFluffMesh } from '../src/render/hairGeometry'
import { buildGuide } from '../src/guide/assembly'
import { loadStyledPresets } from './presetLoader'

const fox = loadStyledPresets('toony').find((p) => p.id === 'fox')!.design
const fluffy = (style: CheekFluffStyle, extra: Partial<CheekFluff> = {}): CheekFluff => ({
  ...defaultCheekFluff(),
  enabled: true,
  ...cheekFluffStyleSettings(style),
  ...extra,
})
const withFluff = (d: Design, style: CheekFluffStyle, extra: Partial<CheekFluff> = {}): Design => ({ ...d, cheekFluff: fluffy(style, extra) })

describe('cheek fluff settings', () => {
  it('default to none, and old designs load without it', () => {
    expect(defaultCheekFluff().enabled).toBe(false)
    expect(sanitizeDesign({ name: 'Old' }).cheekFluff).toEqual(defaultCheekFluff())
  })

  it('are clamped and cleaned when loaded', () => {
    const c = sanitizeCheekFluff({ enabled: true, style: 'mutton chops', size: 9, length: 0, pile: -4, puff: 1e9, lift: 'out', color: 'white', height: 500 })
    expect(c.enabled).toBe(true)
    expect(c.style).toBe('soft')
    expect(c.size).toBe(CHEEK_FLUFF_LIMITS.size.max)
    expect(c.length).toBe(CHEEK_FLUFF_LIMITS.length.min)
    expect(c.pile).toBe(CHEEK_FLUFF_LIMITS.pile.min)
    expect(c.puff).toBe(CHEEK_FLUFF_LIMITS.puff.max)
    expect(c.lift).toBe(cheekFluffStyleSettings('soft').lift)
    expect(c.height).toBe(CHEEK_FLUFF_LIMITS.height.max)
    expect(c.color).toBeNull()
    expect(sanitizeCheekFluff({ style: 'ruff', color: '#AABBCC' })).toMatchObject({ style: 'ruff', color: '#aabbcc', pile: cheekFluffStyleSettings('ruff').pile })
  })

  it('choosing a style sets its pile, puff and lift', () => {
    for (const st of CHEEK_FLUFF_STYLES) expect(cheekFluffStyleSettings(st.id)).toEqual({ style: st.id, pile: st.pile, puff: st.puff, lift: st.lift })
  })
})

describe('cheek fluff on the head', () => {
  for (const style of ['toony', 'realistic'] as const)
    it(`sits on the cheeks of every ${style} head, in every style`, () => {
      for (const { id, design } of loadStyledPresets(style)) {
        const model = new HeadModel(design.params)
        for (const st of CHEEK_FLUFF_STYLES) {
          const c = new CheekFluffModel(model, fluffy(st.id))
          const where = `${id} ${st.id}`
          // the cheek frame maps back and forth
          for (const [s, w] of c.outlineSW) {
            const [u, v] = c.toParam(s, w)
            const [s2, w2] = c.fromParam(u, v)
            expect(Math.hypot(s - s2, w - w2), where).toBeLessThan(0.1)
          }
          // the left patch is counter-clockwise in (u, v) and stays on the left side of the head
          let area = 0
          const ring = c.outlineUV
          for (let i = 0; i < ring.length; i++) {
            const [x1, y1] = ring[i]
            const [x2, y2] = ring[(i + 1) % ring.length]
            area += x1 * y2 - x2 * y1
            expect(ring[i][0], where).toBeGreaterThan(0.1)
            expect(ring[i][0], where).toBeLessThan(Math.PI - 0.1)
          }
          expect(area, where).toBeGreaterThan(0)
          // the middle of the patch is on the side of the face, below the eyes and behind the nose
          const p = model.evalUV(...c.toParam(c.center[0], c.center[1]))
          expect(p[0], where).toBeGreaterThan(40)
          expect(p[1], where).toBeLessThan(model.eye.center[1])
          expect(p[2], where).toBeLessThan(model.eye.center[2] + 20)
          // and the right patch is its mirror image
          const [left, right] = c.outlinesUV()
          expect(right.length).toBe(left.length)
          expect(right[0][0]).toBeCloseTo(-left[left.length - 1][0], 9)
        }
      }
    }, 120000)

  it('domes up by the puff height in the middle and meets the head at its edge', () => {
    const model = new HeadModel(fox.params)
    const c = new CheekFluffModel(model, fluffy('soft', { puff: 20 }))
    const [uc, vc] = c.toParam(c.center[0], c.center[1])
    expect(c.height(uc, vc)).toBeCloseTo(PATCH_BASE_OFFSET + 20, 3)
    for (const [u, v] of c.outlineUV.filter((_, i) => i % 7 === 0)) expect(c.height(u, v)).toBeLessThan(PATCH_BASE_OFFSET + 0.5)
    expect(c.covers(uc, vc)).toBe(true)
    expect(c.covers(-uc, vc)).toBe(false)
  })

  it('is combed back toward the ears', () => {
    const model = new HeadModel(fox.params)
    for (const st of CHEEK_FLUFF_STYLES) {
      const c = new CheekFluffModel(model, fluffy(st.id))
      const comb = c.comb(...c.toParam(c.center[0], c.center[1]))
      expect(comb[2], st.id).toBeLessThan(-0.3) // back
      expect(comb[1], st.id).toBeLessThan(0.2) // not up
    }
  })

  it('size, length and position move and scale the patch', () => {
    const model = new HeadModel(fox.params)
    const base = fluffy('soft')
    const a = new CheekFluffModel(model, base)
    expect(new CheekFluffModel(model, { ...base, size: 1.4 }).footprintArea / a.footprintArea).toBeCloseTo(1.96, 2)
    expect(new CheekFluffModel(model, { ...base, length: 1.5 }).footprintArea / a.footprintArea).toBeCloseTo(1.5, 2)
    expect(new CheekFluffModel(model, { ...base, offset: 20 }).center[0] - a.center[0]).toBeCloseTo(20, 6)
    // up moves it toward the top of the head (w runs down the side)
    expect(new CheekFluffModel(model, { ...base, height: 15 }).center[1] - a.center[1]).toBeCloseTo(-15, 6)
    const y = (c: CheekFluffModel) => model.evalUV(...c.toParam(c.center[0], c.center[1]))[1]
    expect(y(new CheekFluffModel(model, { ...base, height: 15 }))).toBeGreaterThan(y(a) + 8)
  })

  it('points stick out of the back edge', () => {
    const model = new HeadModel(fox.params)
    // sharp peaks in the distance from the centre along the back of the outline, one per point
    const tips = (style: CheekFluffStyle) => {
      const c = new CheekFluffModel(model, fluffy(style))
      const d = c.outlineSW.map(([s, w]) => Math.hypot(s - c.center[0], w - c.center[1]))
      let n = 0
      for (let i = 0; i < d.length; i++) {
        const back = c.outlineSW[i][0] > c.center[0]
        const near = Array.from({ length: 13 }, (_, k) => d[(i + k - 6 + d.length) % d.length])
        const sharp = 0.88 * d[i] > Math.min(...near)
        if (back && sharp && d[i] > d[(i + d.length - 1) % d.length] && d[i] >= d[(i + 1) % d.length]) n++
      }
      return n
    }
    expect(tips('soft')).toBe(0)
    expect(tips('ruff')).toBe(0)
    expect(tips('swept')).toBe(2)
    expect(tips('spiky')).toBe(3)
  })
})

describe('cheek fluff in the 3D view', () => {
  it('makes a left patch facing outward and a mirrored right one', () => {
    const model = new HeadModel(fox.params)
    for (const st of CHEEK_FLUFF_STYLES) {
      const m = buildCheekFluffMesh(model, fluffy(st.id))!
      const { positions: P, normals: N, flow: F, indices } = m.left
      expect(indices.length).toBeGreaterThan(300)
      for (let i = 0; i < P.length / 3; i += 5) {
        expect(P[i * 3], st.id).toBeGreaterThan(0)
        const q = model.paramOf([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]])
        const n = model.normal(q.z, q.theta)
        expect(N[i * 3] * n[0] + N[i * 3 + 1] * n[1] + N[i * 3 + 2] * n[2], st.id).toBeGreaterThan(0.3)
        const f = [F![i * 3], F![i * 3 + 1], F![i * 3 + 2]]
        expect(Math.hypot(f[0], f[1], f[2])).toBeCloseTo(1, 4)
        expect(Math.abs(f[0] * n[0] + f[1] * n[1] + f[2] * n[2]), st.id).toBeLessThan(0.2)
        expect(m.right.positions[i * 3]).toBeCloseTo(-P[i * 3], 6)
        expect(m.right.flow![i * 3]).toBeCloseTo(-F![i * 3], 6)
      }
    }
  })

  it('can be clicked to change its colour and pile', () => {
    const d = withFluff(fox, 'swept')
    const info = describePick(d, null, { kind: 'cheekFluff' })!
    expect(info.title).toBe('Cheek fluff')
    expect(info.color).toBe(d.colors.base)
    expect(info.pile?.value).toBe(cheekFluffStyleSettings('swept').pile)
    const next = applyPick(d, null, { kind: 'cheekFluff' }, null, { color: '#ffffff', pile: 999 })
    expect(next.cheekFluff.color).toBe('#ffffff')
    expect(next.cheekFluff.pile).toBe(CHEEK_FLUFF_LIMITS.pile.max)
    expect(applyPick(next, null, { kind: 'cheekFluff' }, null, { reset: true }).cheekFluff.color).toBeNull()
  })
})

describe('cheek fluff pattern', () => {
  it('cuts each style as a mirror pair that lies flat, with the fluff line on the head fur', () => {
    for (const st of CHEEK_FLUFF_STYLES) {
      const r = buildPattern(withFluff(fox, st.id, { color: '#fafafa' }))
      const pieces = r.pieces.filter((p) => p.id.startsWith('fur:cheekfluff'))
      expect(pieces.length, st.id).toBeGreaterThan(0)
      for (const p of pieces) {
        expect(p.group).toBe('fur')
        expect(p.color).toBe('#fafafa')
        expect(p.name).toContain(st.name)
        expect(p.quantity).toBe(2)
        expect(p.mirrored).toBe(true)
        expect(p.arrow, st.id).not.toBeNull()
        expect(p.stats.maxStretch, `${p.name} stretch`).toBeLessThan(0.2)
        expect(p.info.some((t) => t.includes(`${st.pile} mm`)), p.info.join(' / ')).toBe(true)
        expect(p.info.some((t) => t.startsWith('Cheek fluff: sew one piece onto each cheek'))).toBe(true)
        expect(p.labels.some((l) => l.text.includes('fluff line'))).toBe(true)
      }
      const marked = r.pieces.filter((p) => p.group === 'fur' && p.labels.some((l) => l.text === 'Cheek fluff line'))
      expect(marked.length, st.id).toBeGreaterThan(0)
      expect(r.warnings.filter((w) => /cheek fluff/i.test(w))).toEqual([])
    }
  }, 60000)

  it('gets its own step in the assembly guide', () => {
    const d = withFluff(fox, 'spiky')
    const r = buildPattern(d)
    const guide = buildGuide(d, r, 'Test', 'mm')
    const step = guide.steps.find((s) => s.title === 'Add the cheek fluff')!
    expect(step).toBeDefined()
    expect(step.parts.every((id) => id.startsWith('fur:cheekfluff'))).toBe(true)
    const coat = guide.steps.findIndex((s) => s.title === 'Sew the fur coat' || s.title === 'Start the fur coat')
    expect(guide.steps.indexOf(step)).toBeGreaterThan(coat)
  }, 60000)

  it('adds nothing when it is off', () => {
    const r = buildPattern(fox)
    expect(r.pieces.some((p) => p.id.startsWith('fur:cheekfluff'))).toBe(false)
    expect(r.pieces.some((p) => p.labels.some((l) => l.text === 'Cheek fluff line'))).toBe(false)
  }, 30000)
})
