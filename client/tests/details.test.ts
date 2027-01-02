import { describe, expect, it } from 'vitest'
import { buildHead } from '../src/model/bases'
import { sanitizeDesign, type Design } from '../src/model/design'
import { designHead, hasAddedDetails } from '../src/model/designHead'
import { DETAIL_MAX, SCULPT_NU, SCULPT_NV, detailField, hasDetails, sanitizeDetails, sculptAt, shapeFrame, shapeProfile, type DetailShape, type Details } from '../src/model/details'
import { computeFit } from '../src/model/fit'
import { buildRegions } from '../src/model/regions'
import { buildPattern } from '../src/pattern/buildPattern'
import { buildPrint } from '../src/print/buildPrint'
import { checkBaseInvariants } from './baseInvariants'
import { loadStyledPresets } from './presetLoader'

// Details: shapes and sculpting between the sliders' head and the fur, on two layers: sculpted
// into the base (printed or cut with it, and part of the fit) or added on top of it (the base
// stays plain under it; the fur goes over it).

const fox = (base = 'maskCrown'): Design => structuredClone(loadStyledPresets('toony', base).find((p) => p.id === 'fox')!.design)
const shape = (over: Partial<DetailShape> = {}): DetailShape => ({ id: 'd1', name: 'Brow', layer: 'base', u: 0.75, v: 0.42, length: 40, width: 16, angle: 0, height: 8, sharp: 0.2, mirror: true, ...over })
const withShapes = (d: Design, ...shapes: DetailShape[]): Design => ({ ...d, details: { shapes, sculpt: {} } })
const dist = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

describe('details', () => {
  it('raise the head by a shape’s height at its middle, along the normal, and nowhere beyond its edge', () => {
    const d = fox()
    const plain = buildHead(d)
    const s = shape()
    const head = buildHead(withShapes(d, s))
    const c = plain.evalUV(s.u, s.v)
    const n = plain.normal(plain.zOfV(s.v), s.u)
    const q = head.evalUV(s.u, s.v)
    expect(dist(q, c)).toBeCloseTo(8, 1)
    expect((q[0] - c[0]) * n[0] + (q[1] - c[1]) * n[1] + (q[2] - c[2]) * n[2]).toBeCloseTo(8, 1)
    // Mirrored on the other side; untouched far from it.
    expect(dist(head.evalUV(-s.u, s.v), plain.evalUV(-s.u, s.v))).toBeCloseTo(8, 1)
    for (const [u, v] of [[2.6, 0.5], [0.1, 0.9], [1.6, 0.15], [0, 0.02]]) expect(dist(head.evalUV(u, v), plain.evalUV(u, v))).toBeLessThan(1e-9)
    // A hollow carves.
    const carved = buildHead(withShapes(d, shape({ height: -6 })))
    const r = carved.evalUV(s.u, s.v)
    expect((r[0] - c[0]) * n[0] + (r[1] - c[1]) * n[1] + (r[2] - c[2]) * n[2]).toBeCloseTo(-6, 1)
  })

  it('keep the surface sound under a tall, sharp shape and a carved one', () => {
    const d = fox()
    for (const s of [shape({ height: 30, sharp: 0.8, length: 30, width: 30 }), shape({ height: -15 }), shape({ u: 0.4, v: 0.7, height: 20, length: 80, width: 40 })]) {
      const r = checkBaseInvariants(buildHead(withShapes(d, s)))
      expect(r.mirror).toBeLessThan(1e-6)
      expect(r.folds).toBe(0)
    }
  })

  it('give a shape a frame on the head: the normal outward, the length round the head, turned by its angle', () => {
    const plain = buildHead(fox())
    const at = { at: (u: number, v: number) => plain.evalUV(u, v) }
    for (const [u, v] of [[0.75, 0.42], [2.2, 0.6], [0.02, 0.3], [1.2, 0.9]]) {
      const f = shapeFrame(at, { u, v, angle: 0 })
      const n = plain.normal(plain.zOfV(v), u)
      expect(f.n[0] * n[0] + f.n[1] * n[1] + f.n[2] * n[2]).toBeGreaterThan(0.99)
      const g = shapeFrame(at, { u, v, angle: Math.PI / 2 })
      expect(g.t1[0] * f.t2[0] + g.t1[1] * f.t2[1] + g.t1[2] * f.t2[2]).toBeCloseTo(1, 6)
    }
    expect(shapeProfile(0, 0.3)).toBe(1)
    expect(shapeProfile(1, 0.3)).toBe(0)
    expect(shapeProfile(0.5, 0.9)).toBe(1)
    expect(shapeProfile(0.5, 0)).toBeCloseTo(0.5625, 6)
  })

  it('read a sculpted height map between its nodes, wrapping round the head', () => {
    const map = new Array<number>(SCULPT_NU * SCULPT_NV).fill(0)
    const j = 40
    map[j * SCULPT_NU + 0] = 50 // 5 mm at u = -PI
    map[j * SCULPT_NU + SCULPT_NU - 1] = 30
    const v = j / (SCULPT_NV - 1)
    expect(sculptAt(map, -Math.PI, v)).toBeCloseTo(5, 6)
    expect(sculptAt(map, Math.PI, v)).toBeCloseTo(5, 6)
    expect(sculptAt(map, Math.PI - Math.PI / SCULPT_NU, v)).toBeCloseTo(4, 6)
    expect(sculptAt(map, 0, v)).toBe(0)
    const d = fox()
    const plain = buildHead(d)
    const head = buildHead({ ...d, details: { shapes: [], sculpt: { added: map } } })
    expect(dist(head.evalUV(Math.PI, v), plain.evalUV(Math.PI, v))).toBeCloseTo(5, 1)
  })

  it('keep two surfaces: the base’s own without what is added on top, and the one under the fur with it', () => {
    const d = fox()
    const baked = shape({ id: 'a', layer: 'base', height: 7 })
    const added = shape({ id: 'b', layer: 'added', u: 0.3, v: 0.6, height: 9, length: 30, width: 30 })
    const both = withShapes(d, baked, added)
    expect(hasAddedDetails(both)).toBe(true)
    expect(hasAddedDetails(withShapes(d, baked))).toBe(false)
    const plain = buildHead(d)
    const fur = designHead(both)
    const base = designHead(both, undefined, 'base')
    // The baked shape is on both; the added one only under the fur.
    expect(dist(fur.evalUV(baked.u, baked.v), plain.evalUV(baked.u, baked.v))).toBeCloseTo(7, 1)
    expect(dist(base.evalUV(baked.u, baked.v), plain.evalUV(baked.u, baked.v))).toBeCloseTo(7, 1)
    expect(dist(fur.evalUV(added.u, added.v), plain.evalUV(added.u, added.v))).toBeCloseTo(9, 1)
    expect(dist(base.evalUV(added.u, added.v), plain.evalUV(added.u, added.v))).toBeLessThan(1e-9)
    // The wearer sits in the base: the same place under both.
    expect(fur.wearerHead()).toEqual(base.wearerHead())
    const helmet = withShapes(fox('toony'), shape({ layer: 'added', u: 0.2, v: 0.75, height: 25, length: 90, width: 90 }))
    expect(designHead(helmet).wearerHead()).toEqual(designHead(helmet, undefined, 'base').wearerHead())
    expect(designHead(helmet).wearerHead()).toEqual(buildHead(fox('toony')).wearerHead())
  })

  it('fit and print the base’s own surface, and cut the fur for the surface with everything on it', () => {
    const d = fox()
    const where = { u: 0.5, v: 0.5, length: 60, width: 50, height: 14 }
    const area = (dd: Design, group: string) => {
      const p = buildPattern(dd, { seamAllowance: 0, quality: 'draft' })
      return p.pieces.filter((x) => x.group === group).reduce((a, x) => a + x.stats.area, 0)
    }
    const added = withShapes(d, shape({ layer: 'added', ...where }))
    const baked = withShapes(d, shape({ layer: 'base', ...where }))
    // Added on top: more fur, the same foam. Sculpted in: more of both.
    expect(area(added, 'fur')).toBeGreaterThan(area(d, 'fur') + 100)
    expect(Math.abs(area(added, 'foam') - area(d, 'foam'))).toBeLessThan(1)
    expect(area(baked, 'foam')).toBeGreaterThan(area(d, 'foam') + 100)
    // A hollow carved into the base takes room from the wearer; one added on top cannot.
    const inward = { u: 0.25, v: 0.45, length: 50, width: 50, height: -14 }
    const fitOf = (dd: Design) => {
      const base = designHead(dd, undefined, 'base')
      return computeFit(base, buildRegions(designHead(dd), dd), dd).minClearance
    }
    expect(fitOf(withShapes(d, shape({ layer: 'base', ...inward })))).toBeLessThan(fitOf(d) - 3)
    expect(fitOf(added)).toBeCloseTo(fitOf(d), 6)
    // The print is the base: the added shape leaves it as it was, the baked one changes it.
    const STORE = { wall: 2.4, bed: [400, 400, 400] as [number, number, number], split: false, resolution: 'draft' as const, inset: 0, includeEars: false, includeEyes: false, jawHinge: 'bolt' as const }
    const vol = (dd: Design) => buildPrint({ ...dd, features: { ...dd.features, baseType: 'printed' } }, STORE).parts.reduce((a, p) => a + p.volume, 0)
    expect(vol(added)).toBeCloseTo(vol(d), 3)
    expect(Math.abs(vol(baked) - vol(d))).toBeGreaterThan(50)
  }, 120_000)

  it('survive a save: shapes and maps are clamped, the added layer only raises, a classic head has none', () => {
    const raw = { shapes: [{ id: 'x', name: ' Cheek ', layer: 'added', u: 9, v: -1, length: 999, width: 1, angle: 0.3, height: -20, sharp: 2 }, 'junk'], sculpt: { base: new Array(SCULPT_NU * SCULPT_NV).fill(-9999), added: [1, 2, 3] } }
    const clean = sanitizeDetails(raw) as Details
    expect(clean.shapes).toHaveLength(1)
    expect(clean.shapes[0]).toMatchObject({ layer: 'added', u: Math.PI, v: 0, length: 140, width: 6, height: 0, sharp: 1, mirror: true })
    expect(clean.sculpt.base![0]).toBe(-250)
    expect(clean.sculpt.added).toBeUndefined()
    expect(sanitizeDetails({ shapes: [], sculpt: {} })).toBeUndefined()
    expect(sanitizeDetails(null)).toBeUndefined()
    expect(hasDetails(clean, 'added')).toBe(false)
    expect(hasDetails(clean, 'base')).toBe(true)
    const d = withShapes(fox(), shape())
    expect(sanitizeDesign(JSON.parse(JSON.stringify(d))).details).toEqual(d.details)
    expect(sanitizeDesign(JSON.parse(JSON.stringify(fox()))).details).toBeUndefined()
    const classic = loadStyledPresets('realistic').find((p) => p.id === 'fox')!.design
    expect(sanitizeDesign({ ...JSON.parse(JSON.stringify(classic)), details: d.details }).details).toBeUndefined()
    expect(detailField({ at: () => [0, 0, 0] }, undefined, 'all')).toBeNull()
    expect(DETAIL_MAX).toBeGreaterThan(20)
  })
})
