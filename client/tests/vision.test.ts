import { describe, expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { defaultParams, type HeadParams } from '../src/model/params'
import { headSdf, wearerFrame } from '../src/model/mannequin'
import { MIN_BRIDGE, TEMPLATE_EYE, alignEyes, computeVision, eyeOpeningClean, wearerEyes, wearerOffsetForEyes } from '../src/model/vision'
import { buildEyeRing } from '../src/model/regions'
import { loadStyledPresets } from './presetLoader'

const fox = (): HeadParams => loadStyledPresets('toony').find((p) => p.id === 'fox')!.design.params
const changed = (a: HeadParams, b: HeadParams) => (Object.keys(a) as (keyof HeadParams)[]).filter((k) => a[k] !== b[k]).sort()

describe('wearer vision', { timeout: 60000 }, () => {
  it('puts the wearer’s eyes on the mannequin’s eyes, a pupil distance apart', () => {
    expect(Math.abs(headSdf(...TEMPLATE_EYE))).toBeLessThan(3)
    const model = new HeadModel(defaultParams())
    const { L, R } = wearerEyes(model)
    const { center, scale } = wearerFrame(model)
    expect(L[0]).toBeCloseTo(-R[0], 6)
    expect(L[1]).toBeCloseTo(R[1], 6)
    // About 62 mm between the pupils for an average head.
    expect(L[0] - R[0]).toBeGreaterThan(55)
    expect(L[0] - R[0]).toBeLessThan(70)
    // Near the middle of the wearer's head height, at the front of the face.
    expect(Math.abs(L[1] - center[1])).toBeLessThan(15 * scale)
    expect(L[2]).toBeGreaterThan(center[2] + 60 * scale)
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

  it('finds every preset’s eye openings sitting cleanly on the face', () => {
    for (const style of ['toony', 'realistic'] as const)
      for (const { id, design } of loadStyledPresets(style)) expect(eyeOpeningClean(new HeadModel(design.params)), `${style} ${id}`).toBe(true)
  })

  it('flags eyes pushed into each other as torn', () => {
    const p = { ...fox(), eyeSpacing: 70 }
    const m = new HeadModel(p)
    expect(Math.min(...buildEyeRing(m).map(([u, v]) => m.evalUV(u, v)[0]))).toBeLessThan(MIN_BRIDGE / 2)
    expect(eyeOpeningClean(m)).toBe(false)
  })

  it('never tears the face to line up large eyes; falls back to moving the eyes alone', () => {
    // The ferret's large eyes would run onto its small muzzle if the whole face moved down.
    for (const id of ['ferret', 'cat']) {
      const p = loadStyledPresets('toony').find((x) => x.id === id)!.design.params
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
    const p = loadStyledPresets('toony').find((x) => x.id === 'cat')!.design.params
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
})
