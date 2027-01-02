import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { defaultParams, type HeadParams } from '../src/model/params'
import { headSdf, wearerFrame } from '../src/model/mannequin'
import {
  MIN_BRIDGE,
  TEMPLATE_EYE,
  alignDesignEyes,
  alignEyes,
  blazeFollowingEyes,
  computeVision,
  eyeInnerCorner,
  eyeOpeningClean,
  wearerEyes,
  wearerOffsetForEyes,
} from '../src/model/vision'
import { buildEyeRing, stripeSize, stripeWidth } from '../src/model/regions'
import { loadStyledPresets } from './presetLoader'
import { clearanceFor } from '../src/model/scaleToFit'
import { checkShape } from '../src/model/shapeCheck'

const fox = (): HeadParams => loadStyledPresets('toony', 'classic').find((p) => p.id === 'fox')!.design.params
const changed = (a: HeadParams, b: HeadParams) => (Object.keys(a) as (keyof HeadParams)[]).filter((k) => a[k] !== b[k]).sort()

describe('wearer vision', { timeout: 60000 }, () => {
  it('puts the wearer’s eyes in the mannequin’s face, the measured eye spacing apart', () => {
    // Just under the smooth face.
    expect(headSdf(...TEMPLATE_EYE)).toBeLessThan(0)
    expect(headSdf(...TEMPLATE_EYE)).toBeGreaterThan(-15)
    const model = new HeadModel(defaultParams())
    const { L, R } = wearerEyes(model)
    const { center, scale } = wearerFrame(model)
    expect(L[0]).toBeCloseTo(-R[0], 6)
    expect(L[1]).toBeCloseTo(R[1], 6)
    expect(L[0] - R[0]).toBeCloseTo(defaultParams().wearerEyeSpacing, 6)
    expect(defaultParams().wearerEyeSpacing).toBe(63)
    // Near the middle of the wearer's head height, at the front of the face.
    expect(Math.abs(L[1] - center[1])).toBeLessThan(15 * scale)
    expect(L[2]).toBeGreaterThan(center[2] + 60 * scale)
  })

  it('takes the eye spacing as measured, whatever the head circumference', () => {
    for (const wearerCircumference of [500, 570, 640])
      for (const wearerEyeSpacing of [52, 63, 78]) {
        const { L, R } = wearerEyes(new HeadModel({ ...defaultParams(), wearerCircumference, wearerEyeSpacing }))
        expect(L[0] - R[0]).toBeCloseTo(wearerEyeSpacing, 6)
      }
    // Pupils set wider apart follow the face back round its sides; the height stays.
    const near = wearerEyes(new HeadModel({ ...defaultParams(), wearerEyeSpacing: 52 })).L
    const far = wearerEyes(new HeadModel({ ...defaultParams(), wearerEyeSpacing: 78 })).L
    expect(far[2]).toBeLessThan(near[2])
    expect(far[1]).toBeCloseTo(near[1], 6)
  })

  it('looks out from the measured eyes: wider-set eyes move the sight lines out', () => {
    const narrow = computeVision(new HeadModel({ ...defaultParams(), wearerEyeSpacing: 54 }))
    const wide = computeVision(new HeadModel({ ...defaultParams(), wearerEyeSpacing: 74 }))
    expect(wide.lines.L.from[0] - narrow.lines.L.from[0]).toBeCloseTo(10, 6)
    expect(wide.lines.R.from[0] - narrow.lines.R.from[0]).toBeCloseTo(-10, 6)
    // The front-view gap to the middle of the opening shrinks by as much as the eye moved out.
    expect(narrow.offset.x - wide.offset.x).toBeCloseTo(10, 0)
  })

  it('finds the fox preset’s eye openings above the wearer’s line of sight', () => {
    const v = computeVision(new HeadModel(fox()))
    expect(v.status).toBe('blocked')
    expect(v.offset.y).toBeGreaterThan(15)
    expect(v.field.horizontal).toBe(0)
    // Both straight-ahead lines stop on the inside of the foam, ahead of the eyes.
    for (const l of [v.lines.L, v.lines.R]) {
      expect(l.clear).toBe(false)
      expect(l.to[2]).toBeGreaterThan(l.from[2])
    }
  })

  it('maps the view of both eyes as mirror images', () => {
    const v = computeVision(new HeadModel(alignEyes(fox()).params))
    const { yaws, pitches, L, R } = v.map
    expect(L.length).toBe(yaws.length * pitches.length)
    let clear = 0
    let mismatch = 0
    for (let j = 0; j < pitches.length; j++)
      for (let i = 0; i < yaws.length; i++) {
        const l = L[j * yaws.length + i]
        const r = R[j * yaws.length + (yaws.length - 1 - i)]
        if (l) clear++
        if (l !== r) mismatch++
      }
    expect(clear).toBeGreaterThan(50)
    expect(mismatch).toBeLessThanOrEqual(clear * 0.05)
  })

  it('lines the eyes up by moving the face, keeping its proportions', () => {
    const p = fox()
    const a = alignEyes(p, 'face')
    expect(a.reached).toBe(true)
    expect(a.mode).toBe('face')
    expect(eyeOpeningClean(new HeadModel(a.params))).toBe(true)
    expect(a.moved).toBeLessThan(0)
    expect(changed(p, a.params)).toEqual(
      ['cheekHeight', 'eyeHeight', 'eyeSpacing', 'muzzleVertical'].filter((k) => a.spacing || k !== 'eyeSpacing'),
    )
    // The eyes, muzzle and cheeks move together.
    expect(a.params.eyeHeight - p.eyeHeight).toBeCloseTo(a.moved, 6)
    expect(a.params.muzzleVertical - p.muzzleVertical).toBeCloseTo(a.moved, 6)
    expect(a.params.cheekHeight - p.cheekHeight).toBeCloseTo(a.moved, 6)
    const v = computeVision(new HeadModel(a.params))
    expect(v.status).toBe('clear')
    expect(v.lines.L.clear && v.lines.R.clear).toBe(true)
    expect(v.field.horizontal).toBeGreaterThan(60)
    expect(v.field.vertical).toBeGreaterThan(20)
  })

  it('lines the eyes up with more head room, leaving the face as it is', () => {
    const p = fox()
    const a = alignEyes(p, 'headroom')
    expect(a.mode).toBe('headroom')
    expect(a.reached).toBe(true)
    // The head grows taller; the face moves down by half of that, so the chin and jaw keep their
    // place on the face and all the new height is above it.
    expect(a.taller).toBeGreaterThan(10)
    expect(a.params.headHeight - p.headHeight).toBe(a.taller)
    for (const k of ['eyeHeight', 'muzzleVertical', 'cheekHeight'] as const) expect(a.params[k] - p[k]).toBeCloseTo(-a.taller / 2, 6)
    for (const k of changed(p, a.params)) expect(['headHeight', 'eyeHeight', 'muzzleVertical', 'cheekHeight', 'eyeSpacing']).toContain(k)
    const before = new HeadModel(p)
    const after = new HeadModel(a.params)
    // The wearer rises with the top of the head, by about as much as it grew.
    expect(after.wearerHead().center[1] - before.wearerHead().center[1]).toBeCloseTo(a.taller / 2, -1)
    const v = computeVision(after)
    expect(v.status).toBe('clear')
    expect(Math.abs(v.offset.y)).toBeLessThan(15)
    expect(eyeOpeningClean(after)).toBe(true)
    // It keeps the eye spacing closer to the original than moving the face does.
    expect(Math.abs(a.spacing)).toBeLessThanOrEqual(Math.abs(alignEyes(p, 'face').spacing))
  })

  it('gives every preset a clear view with more head room (or the eyes, where that would fold the head), without crowding the wearer', () => {
    for (const style of ['toony', 'realistic'] as const)
      for (const { id, design } of loadStyledPresets(style, 'classic')) {
        const a = alignEyes(design.params, 'headroom')
        expect(a.reached, `${style} ${id}`).toBe(true)
        expect(checkShape(new HeadModel(a.params)).ok, `${style} ${id}`).toBe(true)
        expect(a.taller, `${style} ${id}`).toBeLessThanOrEqual(50)
        // Where more head room would fold the head, the eyes move instead.
        expect(Math.abs(a.spacing), `${style} ${id}`).toBeLessThanOrEqual(a.mode === 'headroom' ? 32 : 40)
        // The wearer keeps their room in the head (moving the eyes can change it by a hair).
        expect(clearanceFor(a.params), `${style} ${id}`).toBeGreaterThanOrEqual(Math.min(clearanceFor(design.params), 12) - 0.5)
      }
  }, 600000)

  it('never takes head room away: openings below the eyes move the eyes instead', () => {
    const p = { ...fox(), wearerOffsetY: 70 }
    expect(computeVision(new HeadModel(p)).offset.y).toBeLessThan(-10)
    const a = alignEyes(p, 'headroom')
    expect(a.taller).toBe(0)
    expect(a.params.headHeight).toBe(p.headHeight)
    expect(a.mode).toBe('eyes')
    expect(a.reached).toBe(true)
    expect(a.moved).toBeGreaterThan(0)
  })

  it('finds every preset’s eye openings sitting cleanly on the face', () => {
    for (const style of ['toony', 'realistic'] as const)
      for (const { id, design } of loadStyledPresets(style, 'classic')) expect(eyeOpeningClean(new HeadModel(design.params)), `${style} ${id}`).toBe(true)
  })

  it('makes eyes smaller when no place for them lets the wearer see out cleanly', () => {
    // Very large eyes set close together: the openings run into each other wherever they go.
    const p = { ...fox(), eyeSize: 150, eyeSpacing: 90 }
    expect(eyeOpeningClean(new HeadModel(p))).toBe(false)
    const a = alignEyes(p, 'face')
    expect(a.reached).toBe(true)
    expect(a.resized).toBeLessThan(0)
    expect(a.params.eyeSize).toBe(p.eyeSize + a.resized)
    const m = new HeadModel(a.params)
    expect(eyeOpeningClean(m)).toBe(true)
    expect(checkShape(m).ok).toBe(true)
  }, 120000)

  it('never lines the eyes up by folding the head', () => {
    // Moving the toony cat's whole face down creases its muzzle where it meets the forehead.
    const cat = loadStyledPresets('toony', 'classic').find((x) => x.id === 'cat')!.design.params
    const a = alignEyes(cat, 'face')
    expect(a.reached).toBe(true)
    expect(checkShape(new HeadModel(a.params)).ok).toBe(true)
  }, 120000)

  it('flags eyes pushed into each other as torn', () => {
    const p = { ...fox(), eyeSpacing: 70 }
    const m = new HeadModel(p)
    expect(Math.min(...buildEyeRing(m).map(([u, v]) => m.evalUV(u, v)[0]))).toBeLessThan(MIN_BRIDGE / 2)
    expect(eyeOpeningClean(m)).toBe(false)
  })

  it('never tears the face to line up large eyes; falls back to moving the eyes alone', () => {
    // The ferret's large eyes would run onto its small muzzle if the whole face moved down.
    for (const id of ['ferret', 'cat']) {
      const p = loadStyledPresets('toony', 'classic').find((x) => x.id === id)!.design.params
      const a = alignEyes(p, 'face')
      const m = new HeadModel(a.params)
      expect(eyeOpeningClean(m), id).toBe(true)
      expect(a.reached, id).toBe(true)
      expect(computeVision(m).status, id).toBe('clear')
      if (id === 'ferret') {
        expect(a.mode).toBe('eyes')
        expect(a.params.muzzleVertical).toBe(p.muzzleVertical)
      }
    }
  })

  it('can move the eyes alone', () => {
    const p = loadStyledPresets('toony', 'classic').find((x) => x.id === 'cat')!.design.params
    const a = alignEyes(p, 'eyes')
    for (const k of changed(p, a.params)) expect(['eyeHeight', 'eyeSpacing']).toContain(k)
    expect(computeVision(new HeadModel(a.params)).status === 'clear').toBe(a.reached)
  })

  it('leaves eyes that already line up alone', () => {
    const lined = alignEyes(fox()).params
    const again = alignEyes(lined)
    expect(Math.abs(again.moved)).toBeLessThanOrEqual(3)
    expect(Math.abs(again.spacing)).toBeLessThanOrEqual(6)
    expect(again.reached).toBe(true)
  })

  it('can move the wearer to the eye openings instead', () => {
    const p = fox()
    const v = computeVision(new HeadModel(p))
    const { wearerOffsetY, limited } = wearerOffsetForEyes(p, v)
    expect(limited).toBe(false)
    expect(wearerOffsetY).toBeGreaterThan(p.wearerOffsetY)
    const after = computeVision(new HeadModel({ ...p, wearerOffsetY }))
    expect(Math.abs(after.offset.y)).toBeLessThan(2)
  })

  describe('the blaze follows the eyes', () => {
    const preset = (style: 'toony' | 'realistic', id: string) => loadStyledPresets(style, 'classic').find((x) => x.id === id)!.design
    const blaze = (d: { markings: { type: string; size: number }[] }) => d.markings.find((m) => m.type === 'stripe')!

    it('narrows with eyes set closer together, keeping its share of the gap', () => {
      const d = preset('toony', 'ferret')
      const r = alignDesignEyes(d)
      expect(r.spacing).toBeLessThan(0)
      expect(r.blaze).toHaveLength(1)
      expect(r.blaze[0].id).toBe(d.markings.find((m) => m.type === 'stripe')!.id)
      expect(r.blaze[0].size).toBeLessThan(blaze(d).size)
      // Seen from the front at the inner eye corners, the blaze's share of the gap is kept.
      const share = (p: HeadParams, size: number) => {
        const m = new HeadModel(p)
        const c = eyeInnerCorner(m)
        // The stripe's edge, at the inner corner's height, on the front of the head.
        let best = { x: 0, z: -Infinity }
        const w = (stripeWidth(size) * Math.PI) / 180
        for (let i = 0; i < 400; i++) {
          const a = m.evalUV(w, i / 400)
          const b = m.evalUV(w, (i + 1) / 400)
          if ((a[1] - c.y) * (b[1] - c.y) <= 0 && a[1] !== b[1] && a[2] > best.z) best = { x: Math.abs(a[0]), z: a[2] }
        }
        return best.x / c.x
      }
      expect(share(r.params, r.blaze[0].size)).toBeCloseTo(share(d.params, blaze(d).size), 1)
    })

    it('widens with eyes set further apart', () => {
      const d = preset('toony', 'husky')
      const wider = { ...d.params, eyeSpacing: d.params.eyeSpacing + 24 }
      const [b] = blazeFollowingEyes(d.markings, d.params, wider)
      expect(b.size).toBeGreaterThan(blaze(d).size)
    })

    it('never widens when the eyes come closer, nor changes more than they do', () => {
      for (const style of ['toony', 'realistic'] as const) {
        for (const { design: d } of loadStyledPresets(style, 'classic')) {
          if (!d.markings.some((m) => m.type === 'stripe')) continue
          const r = alignDesignEyes(d)
          const ratio = eyeInnerCorner(new HeadModel(r.params)).x / eyeInnerCorner(new HeadModel(d.params)).x
          const was = stripeWidth(blaze(d).size)
          const now = stripeWidth(r.blaze[0]?.size ?? blaze(d).size)
          const [lo, hi] = ratio < 1 ? [was * ratio, was] : [was, was * ratio]
          // Sizes are rounded to the slider's 0.01 steps.
          const step = stripeWidth(0.01) - stripeWidth(0)
          expect(now).toBeGreaterThanOrEqual(lo - step)
          expect(now).toBeLessThanOrEqual(hi + step)
        }
      }
    })

    it('leaves other markings, disabled blazes and unmoved eyes alone', () => {
      const d = preset('toony', 'ferret')
      expect(blazeFollowingEyes(d.markings, d.params, d.params)).toEqual([])
      const closer = { ...d.params, eyeSpacing: d.params.eyeSpacing - 20 }
      const off = d.markings.map((m) => (m.type === 'stripe' ? { ...m, enabled: false } : m))
      expect(blazeFollowingEyes(off, d.params, closer)).toEqual([])
      const moved = blazeFollowingEyes(d.markings, d.params, closer)
      expect(moved.map((b) => d.markings.find((m) => m.id === b.id)!.type)).toEqual(['stripe'])
      expect(stripeSize(stripeWidth(0.42))).toBeCloseTo(0.42)
    })
  })
})
