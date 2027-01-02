import { describe, expect, it } from 'vitest'
import { HeadModel, WEARER_PADDING } from '../src/model/headModel'
import { buildRegions } from '../src/model/regions'
import { computeFit } from '../src/model/fit'
import { defaultDesign } from '../src/model/design'
import { PARAM_DEF_MAP, defaultParams, sanitizeParams } from '../src/model/params'
import { TEMPLATE_EYE, TEMPLATE_RADII, faceZ, headSdf, mannequinFace, mannequinMesh, mannequinSdf, pupilZ, wearerFrame } from '../src/model/mannequin'
import { EYE_TARGET, clearanceFor, eyesLinedUp, scaleForRoom, scaleHead, scaleParams, scaleToFit } from '../src/model/scaleToFit'
import { presetDesign } from '../src/model/headShapeChoice'
import { buildHead } from '../src/model/bases'
import { openingAboveEyes } from '../src/model/vision'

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

  it('has an egg for a head with a soft nose and ears, the face as deep as a real one, the pupils under it', () => {
    expect(headSdf(0, -31, 109)).toBeLessThan(0.5) // nose tip
    expect(headSdf(0, -31, 114)).toBeGreaterThan(0)
    expect(headSdf(78, -14, -14)).toBeLessThan(0.5) // ear
    expect(headSdf(84, -14, -14)).toBeGreaterThan(0)
    // Up from the eyes and down from under the nose the egg only ever curves back: no brow ridge,
    // lips or chin standing out.
    const curvesBack = (from: number, step: number, to: number) => {
      let last = faceZ(0, from)
      for (let y = from + step; step > 0 ? y <= to : y >= to; y += step) {
        const z = faceZ(0, y)
        expect(z).toBeLessThan(last + 0.2)
        last = z
      }
    }
    curvesBack(0, 5, 60)
    curvesBack(-50, -5, -90)
    // Still about as deep as a real face, where the foam might come close.
    expect(faceZ(0, -60)).toBeGreaterThan(88)
    expect(faceZ(0, -85)).toBeGreaterThan(82)
    // The face runs smoothly over the eyes, a little in front of the pupils.
    const front = faceZ(TEMPLATE_EYE[0], TEMPLATE_EYE[1])
    expect(front - TEMPLATE_EYE[2]).toBeGreaterThan(2)
    expect(front - TEMPLATE_EYE[2]).toBeLessThan(16)
    for (let z = TEMPLATE_EYE[2]; z < front - 0.5; z += 1) expect(headSdf(TEMPLATE_EYE[0], TEMPLATE_EYE[1], z)).toBeLessThan(0)
    expect(headSdf(0, -200, -20)).toBeGreaterThan(0) // neck is not part of the head
    expect(mannequinSdf(0, -200, -20)).toBeLessThan(0)
  })

  it('has shoulders that slope out from the neck and meet in the middle without a crease', () => {
    // Sloping down and out from the neck to the tips of the shoulders.
    const top = (x: number) => {
      for (let y = -100; y > -350; y -= 0.5) if (mannequinSdf(x, y, -16) < 0) return y
      return -Infinity
    }
    for (let x = 60; x < 180; x += 20) expect(top(x + 20)).toBeLessThan(top(x))
    expect(top(180)).toBeGreaterThan(-230)
    expect(top(210)).toBe(-Infinity)
    // Across the middle of the chest and the back the surface is level, not creased.
    for (const z of [-40, 0, 40])
      for (const y of [-200, -230, -260]) {
        const d0 = mannequinSdf(0, y, z)
        expect(Math.abs(mannequinSdf(0.5, y, z) - d0)).toBeLessThan(0.02)
      }
  })

  it('draws a :3 on the face: dot eyes where the wearer’s eyes are, and an ω mouth under them', () => {
    const face = mannequinFace(TEMPLATE_EYE[0])
    const { L, R } = face.eyes
    for (const e of [L, R]) {
      expect(Math.abs(headSdf(...e.at))).toBeLessThan(0.5)
      expect(e.normal[2]).toBeGreaterThan(0.6) // facing forward
      expect(e.at[1]).toBeCloseTo(TEMPLATE_EYE[1], 6)
      // In front of the wearer's pupil.
      expect(e.at[2]).toBeGreaterThan(pupilZ(e.at[0]))
    }
    expect(L.at[0]).toBeCloseTo(TEMPLATE_EYE[0], 6)
    expect(R.at[0]).toBeCloseTo(-TEMPLATE_EYE[0], 6)
    // Wider-set eyes sit further round the face.
    expect(mannequinFace(40).eyes.L.at[2]).toBeLessThan(L.at[2])
    const [left, right] = face.mouth
    for (const line of [left, right]) {
      for (const q of line) {
        expect(Math.abs(headSdf(...q))).toBeLessThan(0.5)
        expect(q[1]).toBeLessThan(-40) // well under the eyes
        expect(q[1]).toBeGreaterThan(-60)
      }
      // From a corner to the middle, dipping lower in between than at either end.
      const mid = line[line.length - 1]
      expect(mid[0]).toBeCloseTo(0, 6)
      const lowest = Math.min(...line.map((q) => q[1]))
      expect(lowest).toBeLessThan(mid[1] - 4)
      expect(lowest).toBeLessThan(line[0][1] - 4)
    }
    // The two halves mirror each other and meet in the middle.
    expect(left[0][0]).toBeCloseTo(-right[0][0], 6)
    expect(left[left.length - 1][1]).toBeCloseTo(right[right.length - 1][1], 6)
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

describe('wearer measurements', () => {
  it('gives designs saved before the eye spacing an average one, and keeps it in range', () => {
    const old = { ...defaultParams() } as Partial<Record<string, unknown>>
    delete old.wearerEyeSpacing
    expect(sanitizeParams(old).wearerEyeSpacing).toBe(63)
    expect(sanitizeParams({ ...old, wearerEyeSpacing: 120 }).wearerEyeSpacing).toBe(PARAM_DEF_MAP.wearerEyeSpacing.max)
    expect(sanitizeParams({ ...old, wearerEyeSpacing: 10 }).wearerEyeSpacing).toBe(PARAM_DEF_MAP.wearerEyeSpacing.min)
    // Covers nearly every adult (about 50–78 mm).
    expect(PARAM_DEF_MAP.wearerEyeSpacing.min).toBeLessThanOrEqual(50)
    expect(PARAM_DEF_MAP.wearerEyeSpacing.max).toBeGreaterThanOrEqual(78)
    expect(PARAM_DEF_MAP.wearerEyeSpacing.group).toBe('fit')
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
    expect(params.wearerEyeSpacing).toBe(p.wearerEyeSpacing)
    expect(params.followMeDepth).toBe(p.followMeDepth)
    expect(params.craniumRoundness).toBe(p.craniumRoundness)
    expect(params.earTiltOut).toBe(p.earTiltOut)
  })

  it('finds the smallest scale that leaves the room asked for', () => {
    const p = { ...scaleParams(defaultDesign().params, 0.85).params, wearerCircumference: 620 }
    expect(clearanceFor(p)).toBeLessThan(0)
    const r = scaleForRoom(p, 10)
    expect(r.reached).toBe(true)
    expect(r.scale).toBeGreaterThan(1)
    expect(clearanceFor(scaleHead(p, r.scale).params)).toBeGreaterThanOrEqual(10)
    // Just enough: one step smaller would not fit.
    expect(clearanceFor(scaleHead(p, r.scale - 0.02).params)).toBeLessThan(10)
  }, 30000)

  it('shrinks a roomy head to the room asked for, and reports a room it cannot reach', () => {
    const p = { ...defaultDesign().params, wearerCircumference: 520 }
    const r = scaleForRoom(p, 8)
    expect(r.scale).toBeLessThan(1)
    expect(clearanceFor(scaleHead(p, r.scale).params)).toBeGreaterThanOrEqual(8)
    const far = scaleForRoom(defaultDesign().params, WEARER_PADDING + 6)
    expect(far.reached).toBe(false)
  }, 30000)

  it('keeps the eye openings beside the wearer’s eyes when it scales', () => {
    const p = defaultDesign().params
    const w = p.wearerEyeSpacing
    const big = scaleHead(p, 1.2).params
    expect(big.headWidth).toBeCloseTo(p.headWidth * 1.2, 0)
    expect(big.eyeSpacing).toBeCloseTo(w + 1.2 * (p.eyeSpacing - w), 0)
  })

  it('leaves a Toony preset that already fits as it is', () => {
    const fox = presetDesign('fox', 'toony', 'toony')!.design
    const r = scaleToFit(fox.params, 10, fox.base)
    expect(r.scale).toBe(1)
    expect(r.params).toBe(fox.params)
    expect(r.clearance).toBeGreaterThanOrEqual(10)
    expect(eyesLinedUp(r.eyes)).toBe(true)
  }, 30000)

  it('scales a head made for the default wearer to a bigger wearer: the eyes line up and it keeps its proportions', () => {
    // The user's case: a 607 mm head on a head made for 570 mm.
    const fox = presetDesign('fox', 'toony', 'toony')!.design
    const p = { ...fox.params, wearerCircumference: 607 }
    const before = openingAboveEyes(buildHead({ ...fox, params: p }))
    const r = scaleToFit(p, 10, fox.base)
    expect(r.scale).toBeGreaterThan(1.02)
    expect(r.scale).toBeLessThan(1.12)
    expect(r.clearance).toBeGreaterThanOrEqual(10)
    expect(Math.abs(r.eyes - EYE_TARGET)).toBeLessThan(Math.max(2, Math.abs(before - EYE_TARGET)))
    expect(eyesLinedUp(r.eyes)).toBe(true)
    // Evenly: the head is as tall for its width as before (no extra forehead).
    expect(r.params.headHeight / r.params.headWidth).toBeCloseTo(p.headHeight / p.headWidth, 2)
  }, 60000)

  it('shrinks a head too big for the wearer until the eye openings come up to their eyes', () => {
    const fox = presetDesign('fox', 'toony', 'toony')!.design
    const p = scaleHead(fox.params, 1.25, fox.base).params
    expect(eyesLinedUp(openingAboveEyes(buildHead({ ...fox, params: p })))).toBe(false)
    const r = scaleToFit(p, 10, fox.base)
    expect(r.scale).toBeLessThan(0.9)
    expect(r.clearance).toBeGreaterThanOrEqual(10)
    expect(Math.abs(r.eyes - EYE_TARGET)).toBeLessThan(3)
  }, 60000)
})
