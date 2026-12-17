import { describe, expect, it } from 'vitest'
import { HeadModel, WEARER_PADDING } from '../src/model/headModel'
import { buildRegions } from '../src/model/regions'
import { computeFit } from '../src/model/fit'
import { defaultDesign } from '../src/model/design'
import { defaultParams } from '../src/model/params'
import { TEMPLATE_RADII, headSdf, mannequinMesh, mannequinSdf, wearerFrame } from '../src/model/mannequin'
import { clearanceFor, scaleParams, scaleToFit } from '../src/model/scaleToFit'

describe('wearer mannequin', () => {
  it('meshes a closed head, neck and shoulders whose head fills the wearer box', () => {
    const m = mannequinMesh()
    const n = m.positions.length / 3
    expect(n).toBeGreaterThan(10000)
    expect(m.index.length % 3).toBe(0)
    let top = -Infinity
    let back = Infinity
    let side = 0
    let low = Infinity
    for (let v = 0; v < n; v++) {
      const [x, y, z] = [m.positions[v * 3], m.positions[v * 3 + 1], m.positions[v * 3 + 2]]
      expect(Math.abs(mannequinSdf(x, y, z))).toBeLessThan(1)
      low = Math.min(low, y)
      if (!m.onHead[v]) continue
      top = Math.max(top, y)
      back = Math.min(back, z)
      if (y > 0) side = Math.max(side, Math.abs(x))
    }
    expect(top).toBeCloseTo(TEMPLATE_RADII[1], -0.5)
    expect(back).toBeCloseTo(-TEMPLATE_RADII[2], -0.5)
    expect(side).toBeLessThan(TEMPLATE_RADII[0] + 2)
    // Shoulders well below the head.
    expect(low).toBeLessThan(-300)
    // Every edge is shared by two triangles: no holes.
    const edges = new Map<string, number>()
    for (let i = 0; i < m.index.length; i += 3)
      for (let k = 0; k < 3; k++) {
        const a = m.index[i + k]
        const b = m.index[i + ((k + 1) % 3)]
        const key = a < b ? `${a},${b}` : `${b},${a}`
        edges.set(key, (edges.get(key) ?? 0) + 1)
      }
    const open = [...edges.values()].filter((c) => c !== 2).length
    expect(open / edges.size).toBeLessThan(0.002)
  })

  it('has a face: nose in front, eyes set back, ears at the sides', () => {
    expect(headSdf(0, -31, 110)).toBeLessThan(0.5) // nose tip
    expect(headSdf(31, 1, 84)).toBeGreaterThan(0) // eye socket is hollow in front of the eye
    expect(headSdf(78, -14, -14)).toBeLessThan(0.5) // ear
    expect(headSdf(0, -200, -20)).toBeGreaterThan(0) // neck is not part of the head
    expect(mannequinSdf(0, -200, -20)).toBeLessThan(0)
  })

  it('rests the wearer the padding gap under the top and in front of the back', () => {
    // The realistic generic head: its fullest lower head leaves the top and back as the closest
    // foam. (The toony default tucks in below the cheeks, so its sides come a little closer.)
    const d = { ...defaultDesign(), params: defaultParams() }
    const model = new HeadModel(d.params)
    const fit = computeFit(model, buildRegions(model, d))
    expect(fit.status).toBe('ok')
    expect(fit.minClearance).toBeGreaterThan(WEARER_PADDING - 1)
    expect(fit.minClearance).toBeLessThan(WEARER_PADDING + 1)
    expect(fit.samples.length % 7).toBe(0)
    // Offsets move the wearer by exactly that much.
    const moved = new HeadModel({ ...d.params, wearerOffsetY: -20, wearerOffsetZ: 10 })
    const a = wearerFrame(model).center
    const b = wearerFrame(moved).center
    expect(b[1] - a[1]).toBeCloseTo(-20, 5)
    expect(b[2] - a[2]).toBeCloseTo(10, 5)
  })

  it('flags a head too small for the wearer, and shows it on the mannequin samples', () => {
    const d = defaultDesign()
    const small = scaleParams({ ...d.params, wearerCircumference: 640 }, 0.82).params
    const model = new HeadModel(small)
    const fit = computeFit(model, buildRegions(model, d))
    expect(fit.status).toBe('collision')
    let negative = 0
    for (let i = 6; i < fit.samples.length; i += 7) if (fit.samples[i] < 0) negative++
    expect(negative).toBeGreaterThan(0)
  })
})

describe('scale to fit', () => {
  it('scales every length but not the fit settings, ratios or angles', () => {
    const p = defaultDesign().params
    const { params } = scaleParams(p, 1.1)
    expect(params.headWidth).toBeCloseTo(p.headWidth * 1.1, 0)
    expect(params.eyeSize).toBeCloseTo(p.eyeSize * 1.1, 0)
    expect(params.foamThickness).toBe(p.foamThickness)
    expect(params.wearerCircumference).toBe(p.wearerCircumference)
    expect(params.followMeDepth).toBe(p.followMeDepth)
    expect(params.craniumRoundness).toBe(p.craniumRoundness)
    expect(params.earTiltOut).toBe(p.earTiltOut)
  })

  it('enlarges a head that is too small until the target room is reached', () => {
    const p = { ...scaleParams(defaultDesign().params, 0.85).params, wearerCircumference: 620 }
    expect(clearanceFor(p)).toBeLessThan(0)
    const r = scaleToFit(p, 10)
    expect(r.reached).toBe(true)
    expect(r.scale).toBeGreaterThan(1)
    expect(r.clearance).toBeGreaterThanOrEqual(10)
    // Just enough: one step smaller would not fit.
    expect(clearanceFor(scaleParams(p, r.scale - 0.02).params)).toBeLessThan(10)
  }, 30000)

  it('shrinks a roomy head and reports a target it cannot reach', () => {
    const p = { ...defaultDesign().params, wearerCircumference: 520 }
    const r = scaleToFit(p, 8)
    expect(r.scale).toBeLessThan(1)
    expect(r.clearance).toBeGreaterThanOrEqual(8)
    const far = scaleToFit(defaultDesign().params, WEARER_PADDING + 6)
    expect(far.reached).toBe(false)
    expect(far.clearance).toBeLessThan(WEARER_PADDING + 6)
  }, 30000)
})
