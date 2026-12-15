import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { defaultDesign, defaultSkirt, sanitizeDesign, sanitizeSkirt, type NeckSkirt } from '../src/model/design'
import { SIDE_U, buildSkirt, buildSkirtMesh, skirtLength, skirtPanels, tierV } from '../src/model/neckSkirt'
import { headSdf, mannequinSdf, wearerFrame } from '../src/model/mannequin'
import { buildPattern } from '../src/pattern/buildPattern'

const on = (k: Partial<NeckSkirt> = {}): NeckSkirt => ({ ...defaultSkirt(), enabled: true, ...k })
const OPTS = { seamAllowance: 6.35, quality: 'draft' } as const
const isNeck = (name: string) => /^(Upper neck|Lower neck|Neck) /.test(name)

describe('fur neck settings', () => {
  it('is off by default and sanitises its settings', () => {
    expect(defaultDesign().skirt.enabled).toBe(false)
    expect(sanitizeDesign({}).skirt).toEqual(defaultSkirt())
    const s = sanitizeSkirt({
      enabled: true,
      front: 9999,
      back: -5,
      shoulder: 'x',
      upper: 1,
      layout: 'six',
      color: '#ABCDEF',
      throat: 'red',
    })
    expect(s).toEqual({ ...defaultSkirt(), enabled: true, front: 400, back: 80, upper: 30, color: '#abcdef', throat: null })
    expect(sanitizeSkirt({ layout: 'simple', throat: '#F0E0D0' })).toMatchObject({ layout: 'simple', throat: '#f0e0d0' })
  })

  it('blends the front, back and shoulder lengths around the neck', () => {
    const s = on({ front: 300, back: 200, shoulder: 100 })
    expect(skirtLength(s, 0)).toBeCloseTo(300)
    expect(skirtLength(s, Math.PI)).toBeCloseTo(200)
    expect(skirtLength(s, Math.PI / 2)).toBeCloseTo(100)
    expect(skirtLength(s, -Math.PI / 2)).toBeCloseTo(100)
  })
})

describe('mannequin', () => {
  it('has a short neck: the shoulders start about a head-height below the chin, not further', () => {
    // Template frame: head radii [80, 116, 100] about the origin; the chin is near y = -116.
    let chin = 0
    while (headSdf(0, chin - 1, 40) < 0 || headSdf(0, chin - 1, 0) < 0) chin -= 1
    let shoulder = -100
    while (mannequinSdf(120, shoulder, -20) > 0) shoulder -= 1
    const neck = chin - shoulder
    expect(neck).toBeGreaterThan(30)
    expect(neck).toBeLessThan(110)
  })
})

describe('fur neck surface', () => {
  const d = defaultDesign()
  const model = new HeadModel(d.params)
  const skirt = on()
  const s = buildSkirt(model, skirt)!
  const along = (u: number, v0 = 0, v1 = 1) => {
    let L = 0
    for (let j = 0; j < 200; j++) {
      const a = s.eval(u, v0 + ((v1 - v0) * j) / 200)
      const b = s.eval(u, v0 + ((v1 - v0) * (j + 1)) / 200)
      L += Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    }
    return L
  }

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

  it('is as long as asked along the fur', () => {
    expect(along(0)).toBeCloseTo(skirt.front, -1)
    expect(along(Math.PI)).toBeCloseTo(skirt.back, -1)
    expect(along(Math.PI / 2)).toBeCloseTo(skirt.shoulder, -1)
    // The upper neck band is the same depth all round.
    for (const u of [0, Math.PI / 2, Math.PI]) expect(along(u, 0, tierV(skirt, u))).toBeCloseTo(skirt.upper, -1)
  })

  it('runs taut out to the shoulders (the triangle) and hangs straight at the front and back', () => {
    const zc = model.wearerHead().center[2]
    const radius = (u: number, v: number) => {
      const p = s.eval(u, v)
      return Math.hypot(p[0], p[2] - zc)
    }
    // At the side it widens steadily all the way down: a straight, sloping line.
    const side = [0, 0.25, 0.5, 0.75, 1].map((v) => radius(Math.PI / 2, v))
    for (let i = 1; i < side.length; i++) expect(side[i]).toBeGreaterThan(side[i - 1] + 10)
    const top = s.eval(Math.PI / 2, 0)
    const mid = s.eval(Math.PI / 2, 0.5)
    const hem = s.eval(Math.PI / 2, 1)
    const straight =
      Math.abs((mid[0] - top[0]) * (hem[1] - top[1]) - (mid[1] - top[1]) * (hem[0] - top[0])) / Math.hypot(hem[0] - top[0], hem[1] - top[1])
    expect(straight).toBeLessThan(6)
    // The front and back do not flare much.
    expect(radius(0, 1) - radius(0, 0)).toBeLessThan(25)
    expect(radius(Math.PI, 1) - radius(Math.PI, 0)).toBeLessThan(25)
  })

  it('clears the wearer by about the ease', () => {
    const { center, scale } = wearerFrame(model)
    let worst = Infinity
    for (let i = 0; i < 48; i++)
      for (let j = 2; j <= 20; j++) {
        const p = s.eval(-Math.PI + (2 * Math.PI * i) / 48, j / 20)
        worst = Math.min(worst, mannequinSdf((p[0] - center[0]) / scale, (p[1] - center[1]) / scale, (p[2] - center[2]) / scale) * scale)
      }
    expect(worst).toBeGreaterThan(skirt.ease - 4)
    expect(s.hemY).toBeLessThan(s.eval(0, 0)[1] - 100)
    // Normals face outward at the front.
    const mesh = buildSkirtMesh(s)
    expect(mesh.normals[80 * 3 + 2]).toBeGreaterThan(0.5)
  })
})

describe('fur neck pieces', () => {
  it('cuts the usual upper and lower neck, front and back, each twice mirrored', () => {
    const ps = skirtPanels(on())
    expect(ps.map((p) => [p.name, p.side])).toEqual([
      ['Upper neck front', 'L'],
      ['Upper neck back', 'L'],
      ['Lower neck front', 'L'],
      ['Lower neck back', 'L'],
    ])
    // Side seams a little behind the shoulders.
    expect(SIDE_U).toBeGreaterThan(Math.PI / 2)
    const simple = skirtPanels(on({ layout: 'simple' }))
    expect(simple.map((p) => [p.name, p.side])).toEqual([
      ['Neck front', 'C'],
      ['Neck back', 'C'],
    ])
    const throat = skirtPanels(on({ throat: '#ffffff' }))
    expect(throat.filter((p) => p.throat).map((p) => p.name)).toEqual(['Upper neck throat', 'Lower neck chest'])
    expect(throat).toHaveLength(6)
  })

  it('adds lettered pieces with the nap down, labelled edges and little stretch', () => {
    const d = { ...defaultDesign(), skirt: on() }
    const r = buildPattern(d, OPTS)
    const ps = r.pieces.filter((p) => isNeck(p.name))
    expect(ps.map((p) => [p.name, p.quantity])).toEqual([
      ['Upper neck front', 2],
      ['Upper neck back', 2],
      ['Lower neck front', 2],
      ['Lower neck back', 2],
    ])
    for (const p of ps) {
      const texts = p.labels.map((l) => l.text)
      expect(texts).toContain(p.name.startsWith('Upper') ? 'Sew to the head' : 'Hem')
      expect(p.arrow).not.toBeNull()
      expect(p.stats.maxStretch).toBeLessThan(0.1)
    }
    // Centre front, centre back, the two side seams and the seam between the bands (front and back).
    const seams = r.seams.filter((s) => isNeck(s.a) && isNeck(s.b))
    expect(seams.length).toBeGreaterThanOrEqual(6)
    // The head's neck edge says where the fur neck goes.
    expect(r.pieces.some((p) => p.labels.some((l) => l.text === 'Neck opening · sew fur neck here'))).toBe(true)
    // Without a fur neck there are no neck pieces.
    const plain = buildPattern(defaultDesign(), OPTS)
    expect(plain.pieces.some((p) => isNeck(p.name))).toBe(false)
  }, 30000)

  it('cuts the throat panel in its own colour, and the simple layout in two pieces', () => {
    const throat = buildPattern({ ...defaultDesign(), skirt: on({ throat: '#f0e0d0', color: '#884422' }) }, OPTS)
    const ps = throat.pieces.filter((p) => isNeck(p.name))
    expect(ps.find((p) => p.name === 'Upper neck throat')?.color).toBe('#f0e0d0')
    expect(ps.find((p) => p.name === 'Lower neck chest')?.color).toBe('#f0e0d0')
    expect(ps.find((p) => p.name === 'Lower neck back')?.color).toBe('#884422')
    const simple = buildPattern({ ...defaultDesign(), skirt: on({ layout: 'simple' }) }, OPTS)
    expect(simple.pieces.filter((p) => isNeck(p.name)).map((p) => [p.name, p.quantity])).toEqual([
      ['Neck front', 1],
      ['Neck back', 1],
    ])
  }, 60000)
})
