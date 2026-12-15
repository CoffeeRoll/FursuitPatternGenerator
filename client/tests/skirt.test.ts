import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { defaultDesign, defaultSkirt, sanitizeDesign, sanitizeSkirt, type NeckSkirt } from '../src/model/design'
import { buildSkirt, buildSkirtMesh, skirtLength } from '../src/model/neckSkirt'
import { mannequinSdf, wearerFrame } from '../src/model/mannequin'
import { buildPattern } from '../src/pattern/buildPattern'

const on = (k: Partial<NeckSkirt> = {}): NeckSkirt => ({ ...defaultSkirt(), enabled: true, ...k })

describe('neck skirt settings', () => {
  it('is off by default and sanitises its settings', () => {
    expect(defaultDesign().skirt.enabled).toBe(false)
    expect(sanitizeDesign({}).skirt).toEqual(defaultSkirt())
    const s = sanitizeSkirt({ enabled: true, length: 9999, bib: -5, ease: 'x', pieces: 3, color: '#ABCDEF' })
    expect(s).toEqual({ enabled: true, length: 350, bib: 0, ease: defaultSkirt().ease, pieces: 4, color: '#abcdef' })
    expect(sanitizeSkirt({ color: 'red' }).color).toBeNull()
  })
})

describe('neck skirt surface', () => {
  const d = defaultDesign()
  const model = new HeadModel(d.params)
  const skirt = on()
  const s = buildSkirt(model, skirt)!

  it('starts on the edge of the head and is symmetric', () => {
    for (let i = 0; i < 24; i++) {
      const u = -Math.PI + (2 * Math.PI * i) / 24
      const top = s.eval(u, 0)
      expect(Math.abs(model.radialOffset(top))).toBeLessThan(2.5)
      for (const v of [0, 0.5, 1]) {
        const a = s.eval(u, v)
        const b = s.eval(-u, v)
        expect(a[0]).toBeCloseTo(-b[0], 3)
        expect(a[1]).toBeCloseTo(b[1], 3)
        expect(a[2]).toBeCloseTo(b[2], 3)
      }
    }
  })

  it('is as long as asked along the fur, longer at the front for the bib', () => {
    const along = (u: number) => {
      let L = 0
      for (let j = 0; j < 200; j++) {
        const a = s.eval(u, j / 200)
        const b = s.eval(u, (j + 1) / 200)
        L += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
      }
      return L
    }
    expect(along(Math.PI)).toBeCloseTo(skirt.length, -1)
    expect(along(0)).toBeCloseTo(skirt.length + skirt.bib, -1)
    expect(skirtLength(skirt, Math.PI / 2)).toBeCloseTo(skirt.length + skirt.bib / 4)
  })

  it('clears the wearer by about the ease and drapes over the shoulders', () => {
    const { center, scale } = wearerFrame(model)
    let worst = Infinity
    for (let i = 0; i < 48; i++)
      for (let j = 2; j <= 20; j++) {
        const p = s.eval(-Math.PI + (2 * Math.PI * i) / 48, j / 20)
        worst = Math.min(worst, mannequinSdf((p[0] - center[0]) / scale, (p[1] - center[1]) / scale, (p[2] - center[2]) / scale) * scale)
      }
    expect(worst).toBeGreaterThan(skirt.ease - 4)
    // Out over the shoulder at the side, straight down at the back.
    const top = s.eval(Math.PI / 2, 0)
    const hem = s.eval(Math.PI / 2, 1)
    expect(Math.abs(hem[0])).toBeGreaterThan(Math.abs(top[0]) + 30)
    expect(s.hemY).toBeLessThan(top[1] - 100)
    const mesh = buildSkirtMesh(s)
    // Normals face outward at the front.
    const front = mesh.normals[(0 * 161 + 80) * 3 + 2]
    expect(front).toBeGreaterThan(0.5)
  })
})

describe('neck skirt pattern', () => {
  it('adds lettered skirt pieces with the nap down and labelled edges', () => {
    const d = { ...defaultDesign(), skirt: on() }
    const r = buildPattern(d, { seamAllowance: 6.35, quality: 'draft' })
    const sk = r.pieces.filter((p) => p.name.startsWith('Neck skirt'))
    expect(sk.map((p) => [p.name, p.quantity])).toEqual([
      ['Neck skirt front', 1],
      ['Neck skirt side', 2],
      ['Neck skirt back', 1],
    ])
    for (const p of sk) {
      const texts = p.labels.map((l) => l.text)
      expect(texts).toContain('Sew to neck opening')
      expect(texts).toContain('Hem')
      expect(p.arrow).not.toBeNull()
      expect(p.stats.maxStretch).toBeLessThan(0.15)
    }
    const seams = r.seams.filter((s) => s.a.startsWith('Neck skirt') && s.b.startsWith('Neck skirt'))
    expect(seams.length).toBe(2)
    // The head's neck edge says where the skirt goes.
    expect(r.pieces.some((p) => p.labels.some((l) => l.text === 'Neck opening · sew skirt here'))).toBe(true)
    // Without a skirt there are no skirt pieces.
    const plain = buildPattern(defaultDesign(), { seamAllowance: 6.35, quality: 'draft' })
    expect(plain.pieces.some((p) => p.name.startsWith('Neck skirt'))).toBe(false)
  }, 30000)

  it('cuts 2 or 6 pieces, and warns when a long, loose skirt has to stretch', () => {
    const two = buildPattern({ ...defaultDesign(), skirt: on({ pieces: 2 }) }, { seamAllowance: 6.35, quality: 'draft' })
    expect(two.pieces.filter((p) => p.name.startsWith('Neck skirt')).map((p) => p.name)).toEqual(['Neck skirt front', 'Neck skirt back'])
    const six = buildPattern({ ...defaultDesign(), skirt: on({ pieces: 6 }) }, { seamAllowance: 6.35, quality: 'draft' })
    expect(six.pieces.filter((p) => p.name.startsWith('Neck skirt')).reduce((n, p) => n + p.quantity, 0)).toBe(6)
    const long = buildPattern(
      { ...defaultDesign(), skirt: on({ length: 300, bib: 200, ease: 40 }) },
      { seamAllowance: 6.35, quality: 'draft' },
    )
    expect(long.warnings.some((w) => w.includes('cut the neck skirt in more pieces'))).toBe(true)
  }, 60000)
})
