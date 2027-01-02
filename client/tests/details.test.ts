import { describe, expect, it } from 'vitest'
import { buildGuide } from '../src/guide/assembly'
import { ADD_ON_EDGE, buildAddOns } from '../src/model/addOns'
import { buildHead } from '../src/model/bases'
import { sanitizeDesign, type Design } from '../src/model/design'
import { designHead, hasAddedDetails } from '../src/model/designHead'
import { newShapeSpot } from '../src/model/detailSpots'
import { DETAIL_MAX, SCULPT_NU, SCULPT_NV, SHAPE_PRESETS, detailField, hasDetails, sanitizeDetails, sculptAt, shapeFrame, shapeOutline, shapeProfile, type DetailShape, type Details } from '../src/model/details'
import { pointInRing } from '../src/model/paramPath'
import { computeFit } from '../src/model/fit'
import { buildRegions } from '../src/model/regions'
import { sculptNodes, stamp } from '../src/model/sculpt'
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
    const vol = (dd: Design) => buildPrint({ ...dd, features: { ...dd.features, baseType: 'printed' } }, STORE)
        .parts.filter((p) => p.kind === 'head')
        .reduce((a, p) => a + p.volume, 0)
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

describe('where new shapes start', () => {
  it('on the base, clear of the eyes, of a mask’s hood and of each other, on the helmet and every mask', () => {
    for (const base of ['toony', 'maskCrown', 'maskFace', 'maskToony']) {
      for (const id of ['fox', 'rabbit', 'bear']) {
        const d = structuredClone(loadStyledPresets('toony', base).find((p) => p.id === id)!.design)
        const m = buildHead(d)
        const eye = buildRegions(m, d).eyes.L as [number, number][]
        const shapes: DetailShape[] = []
        // Six in a row, as the Add a shape buttons would place them.
        for (let k = 0; k < 6; k++) {
          const preset = SHAPE_PRESETS[k % SHAPE_PRESETS.length]
          const at = newShapeSpot(m, eye, preset.shape, shapes)
          expect(at, `${base} ${id} shape ${k}`).not.toBeNull()
          const s: DetailShape = { id: `s${k}`, name: preset.label, layer: 'base', u: at![0], v: at![1], mirror: true, ...preset.shape }
          const ring = shapeOutline({ at: (u, v) => m.plainAt!(u, v) }, s, 24)
          for (const [u, v] of ring) {
            expect(pointInRing(u, v, eye), `${base} ${id} ${preset.label} on the eye`).toBe(false)
            expect(u).toBeGreaterThan(0)
            if (m.shellEdge) expect(m.shellEdge.behind(m.plainAt!(u, v)), `${base} ${id} ${preset.label} on the hood`).toBeLessThan(0)
          }
          for (const o of shapes) {
            const a = m.plainAt!(o.u, o.v)
            const b = m.plainAt!(s.u, s.v)
            expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThan(20)
          }
          shapes.push(s)
        }
        // The first is above the eye (the brow), the second below and outside it (the cheek).
        const vTop = Math.max(...eye.map((q) => q[1]))
        const uOut = Math.max(...eye.map((q) => q[0]))
        expect(shapes[0].v).toBeGreaterThan(vTop)
        expect(shapes[1].u).toBeGreaterThan(uOut)
      }
    }
    // A head with no plain surface to measure on (the classic head) gives no place; the store then uses its own.
    const classic = structuredClone(loadStyledPresets('realistic').find((p) => p.id === 'fox')!.design)
    const cm = buildHead(classic)
    expect(newShapeSpot(cm, buildRegions(cm, classic).eyes.L as [number, number][], SHAPE_PRESETS[0].shape, [])).toBeNull()
  })
})

describe('add-ons (details added on top of the base)', () => {
  const STORE = { wall: 2.4, bed: [220, 220, 250] as [number, number, number], split: true, resolution: 'normal' as const, inset: 0, includeEars: false, includeEyes: false, jawHinge: 'bolt' as const }
  const added = (over: Partial<DetailShape> = {}) => shape({ layer: 'added', name: 'Brow', length: 38, width: 18, angle: 0.3, height: 7, sharp: 0.3, ...over })
  const addOnsOf = (d: Design) => buildAddOns(designHead(d, undefined, 'base'), d.details)

  it('are one per patch of added material: a mirrored pair at the side, one piece across the middle', () => {
    const d = fox()
    expect(addOnsOf(d).addOns).toEqual([])
    expect(addOnsOf(withShapes(d, shape({ layer: 'base' }))).addOns).toEqual([])
    const side = addOnsOf(withShapes(d, added())).addOns
    expect(side).toHaveLength(1)
    expect(side[0]).toMatchObject({ name: 'Brow', pair: true, height: 7, step: 2 })
    // Its outline is one closed ring on the left of the head (u > 0), round the shape's middle.
    expect(side[0].outline).toHaveLength(1)
    const ring = side[0].outline[0]
    expect(ring[0]).toEqual(ring[ring.length - 1])
    expect(Math.min(...ring.map((p) => p[0]))).toBeGreaterThan(0)
    // A contour for every 2 mm of its height, each inside the one before.
    expect(side[0].contours.map((c) => c.height)).toEqual([2, 4, 6])
    const span = (r: [number, number][]) => Math.max(...r.map((p) => p[0])) - Math.min(...r.map((p) => p[0]))
    expect(span(side[0].contours[0].lines[0])).toBeLessThan(span(ring))
    expect(span(side[0].contours[2].lines[0])).toBeLessThan(span(side[0].contours[0].lines[0]))
    // Across the top centre line, and across the back one (its ring runs on past PI, in one piece).
    const crest = addOnsOf(withShapes(d, added({ name: 'Crest', u: 0, v: 0.55, length: 50, width: 20, height: 14, angle: Math.PI / 2 }))).addOns
    expect(crest).toHaveLength(1)
    expect(crest[0]).toMatchObject({ name: 'Crest', pair: false, step: 5 })
    const chin = addOnsOf(withShapes(d, added({ name: 'Chin', u: Math.PI, v: 0.3, length: 30, width: 20, height: 5 }))).addOns
    expect(chin).toHaveLength(1)
    expect(chin[0].pair).toBe(false)
    expect(Math.max(...chin[0].outline[0].map((p) => p[0]))).toBeGreaterThan(Math.PI)
    // Two shapes apart are two add-ons; sculpted material is one too, named by number.
    const two = addOnsOf(withShapes(d, added(), added({ id: 'b', name: 'Cheek', u: 1.7, v: 0.45, length: 30, width: 30, height: 10 }))).addOns
    expect(two.map((a) => a.name).sort()).toEqual(['Brow', 'Cheek'])
    const plain = buildHead(d)
    const nodes = sculptNodes({ at: (u, v) => plain.plainAt!(u, v) })
    let map: number[] | undefined
    for (let k = 0; k < 8; k++) map = stamp(map, nodes, plain.plainAt!(-0.25 + k * 0.07, 0.62), { tool: 'raise', size: 20, strength: 2 }, 'added')
    const sculpted = addOnsOf({ ...d, details: { shapes: [], sculpt: { added: map } } }).addOns
    expect(sculpted).toHaveLength(1)
    expect(sculpted[0]).toMatchObject({ name: 'Add-on 1', pair: false })
    expect(sculpted[0].height).toBeGreaterThan(ADD_ON_EDGE)
    // On the tip of the nose there is no template: it says so.
    const nose = addOnsOf(withShapes(d, added({ name: 'Nose', u: 0, v: 0, length: 20, width: 20 })))
    expect(nose.addOns).toEqual([])
    expect(nose.warnings.join(' ')).toMatch(/Nose covers the tip of the nose/)
  })

  it('brush strokes are the same on both sides, raise and carve by the strength, and stay within the layer’s limits', () => {
    const plain = buildHead(fox())
    const nodes = sculptNodes({ at: (u, v) => plain.plainAt!(u, v) })
    const at = plain.plainAt!(0.9, 0.5)
    const raised = stamp(undefined, nodes, at, { tool: 'raise', size: 24, strength: 2 }, 'base')
    expect(sculptAt(raised, 0.9, 0.5)).toBeGreaterThan(1.5)
    expect(sculptAt(raised, 0.9, 0.5)).toBeLessThanOrEqual(2.01)
    expect(sculptAt(raised, -0.9, 0.5)).toBeCloseTo(sculptAt(raised, 0.9, 0.5), 6)
    expect(sculptAt(raised, 2.5, 0.5)).toBe(0)
    const carved = stamp(raised, nodes, at, { tool: 'carve', size: 24, strength: 5 }, 'base')
    expect(sculptAt(carved, 0.9, 0.5)).toBeLessThan(-2)
    // Added material cannot go below the base.
    expect(Math.min(...stamp(raised, nodes, at, { tool: 'carve', size: 24, strength: 5 }, 'added'))).toBe(0)
    // Smooth evens a bump out; erase takes it away.
    const peak = Math.max(...raised)
    expect(Math.max(...stamp(raised, nodes, at, { tool: 'smooth', size: 40, strength: 1 }, 'base'))).toBeLessThan(peak)
    let gone = raised
    for (let k = 0; k < 12; k++) gone = stamp(gone, nodes, at, { tool: 'erase', size: 40, strength: 1 }, 'base')
    expect(Math.max(...gone.map(Math.abs))).toBeLessThanOrEqual(1)
    // A stroke on the middle line counts once, not twice.
    const mid = stamp(undefined, nodes, plain.plainAt!(0, 0.6), { tool: 'raise', size: 24, strength: 2 }, 'base')
    expect(sculptAt(mid, 0, 0.6)).toBeLessThanOrEqual(2.01)
  })

  it('get a cutting template with their height as contour lines, and their outline on the foam pieces', () => {
    const d = withShapes(fox(), added(), added({ id: 'b', name: 'Crest', u: 0, v: 0.55, length: 50, width: 20, height: 14, angle: Math.PI / 2 }))
    const p = buildPattern(d, { seamAllowance: 0, quality: 'draft' })
    const brow = p.pieces.find((x) => x.group === 'template' && x.name === 'Brow')!
    const crest = p.pieces.find((x) => x.group === 'template' && x.name === 'Crest')!
    expect(brow).toMatchObject({ group: 'template', quantity: 2, mirrored: true })
    expect(crest).toMatchObject({ group: 'template', quantity: 1, mirrored: false })
    // The template is the add-on's footprint: about the area of the shape's oval, a little inside its edge.
    const oval = Math.PI * 38 * 18
    expect(brow.stats.area).toBeGreaterThan(oval * 0.6)
    expect(brow.stats.area).toBeLessThan(oval * 1.05)
    expect(brow.guides).toHaveLength(3)
    // The outermost line says its height; the note says how far apart the lines are.
    const heights = brow.labels.map((l) => l.text).filter((t) => / mm/.test(t))
    expect(heights).toHaveLength(1)
    expect(heights[0]).toMatch(/^2\.0 mm/)
    expect(brow.info.join(' ')).toMatch(/2\.0 mm[^,:]* apart from the outermost in/)
    expect(brow.info.join(' ')).toMatch(/Up to 7\.0 mm.*thick/)
    expect(brow.info.join(' ')).toMatch(/stack 4 layers/)
    expect(crest.guides).toHaveLength(2)
    // The foam pieces under them carry their outline, by name; the plain fox's foam has none.
    const marked = p.pieces.filter((x) => x.group === 'foam' && x.labels.some((l) => l.text === 'Brow' || l.text === 'Crest'))
    expect(marked.length).toBeGreaterThanOrEqual(2)
    const plainFoam = buildPattern(fox(), { seamAllowance: 0, quality: 'draft' }).pieces.filter((x) => x.group === 'foam')
    const foam = p.pieces.filter((x) => x.group === 'foam')
    expect(foam.reduce((n, x) => n + x.guides.length, 0)).toBeGreaterThan(plainFoam.reduce((n, x) => n + x.guides.length, 0))
    // The foam itself is the plain base's: the same pieces, the same size.
    expect(foam.map((x) => x.id)).toEqual(plainFoam.map((x) => x.id))
    expect(foam.reduce((n, x) => n + x.stats.area, 0)).toBeCloseTo(plainFoam.reduce((n, x) => n + x.stats.area, 0), 0)
    // The guide has a step for them.
    const guide = buildGuide(d, p, 'Fox')
    const step = guide.steps.find((s) => s.title === 'Add the details on top of the base')!
    expect(step.parts).toEqual([brow.id, crest.id])
    expect(step.text.join(' ')).toMatch(/Brow \(×2\) and Crest/)
    expect(guide.cut.find((c) => c.title === 'Templates')!.pieces.map((x) => x.name)).toEqual(expect.arrayContaining(['Brow', 'Crest']))
    expect(buildGuide(fox(), buildPattern(fox(), { seamAllowance: 0, quality: 'draft' }), 'Fox').steps.some((s) => s.title === 'Add the details on top of the base')).toBe(false)
  }, 120_000)

  it('can be printed: a watertight part each (left and right of a pair), the base printed without them', () => {
    const d = withShapes(fox(), added(), added({ id: 'b', name: 'Crest', u: 0, v: 0.55, length: 50, width: 20, height: 14, angle: Math.PI / 2 }))
    const printed = (dd: Design) => buildPrint({ ...dd, features: { ...dd.features, baseType: 'printed' } }, STORE)
    const r = printed(d)
    const parts = r.parts.filter((x) => x.kind === 'addon')
    expect(parts.map((x) => x.name)).toEqual(['Brow left', 'Brow right', 'Crest'])
    for (const part of parts) {
      expect(part.watertight, part.name).toBe(true)
      expect(part.fits, part.name).toBe(true)
      expect(part.volume, part.name).toBeGreaterThan(1500)
    }
    // A mound 7 mm tall over the oval holds about a third to a half of the oval's block.
    const block = Math.PI * 38 * 18 * 7
    expect(parts[0].volume).toBeGreaterThan(block * 0.25)
    expect(parts[0].volume).toBeLessThan(block * 0.6)
    expect(parts[1].volume).toBeCloseTo(parts[0].volume, 3)
    // Laid down for printing: no taller than its height on the curve of the base under it.
    expect(parts[0].size[2]).toBeLessThan(20)
    // The shell is the plain fox's.
    const shell = (res: ReturnType<typeof printed>) => res.parts.filter((x) => x.kind === 'head').reduce((n, x) => n + x.volume, 0)
    expect(shell(r)).toBeCloseTo(shell(printed(fox())), 3)
    expect(printed(fox()).parts.some((x) => x.kind === 'addon')).toBe(false)
  }, 120_000)
})
