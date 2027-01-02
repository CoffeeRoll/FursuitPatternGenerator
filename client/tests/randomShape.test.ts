import { describe, expect, it } from 'vitest'
import { baseDef } from '../src/model/bases'
import { presetDesign } from '../src/model/headShapeChoice'
import { TIGHT } from '../src/model/fit'
import { nudgeParams, randomShape } from '../src/model/randomShape'
import { clearanceFor } from '../src/model/scaleToFit'
import { checkShape } from '../src/model/shapeCheck'
import { computeVision, eyeOpeningClean } from '../src/model/vision'
import type { HeadParams } from '../src/model/params'
import type { BaseId } from '../src/model/headBase'

/** A seeded random number generator (mulberry32), so each run nudges the same way. */
function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Clicks Randomise `n` times in a row, checking each head. */
function clicks(design: { base?: BaseId; params: HeadParams }, n: number, keepFit: boolean, seed: number, check: (p: HeadParams, i: number) => void) {
  const random = seeded(seed)
  let params = design.params
  for (let i = 0; i < n; i++) {
    const r = randomShape({ base: design.base, params }, { keepFit, random })
    expect(r.params, `click ${i}`).not.toBeNull()
    params = r.params!
    check(params, i)
  }
  return params
}

describe('random variation', () => {
  it('nudges only shape sliders, within their limits and on their steps', () => {
    const d = presetDesign('wolf', 'toony')!.design
    const def = baseDef(d.base)
    const p = nudgeParams(d.params, d.base, { amount: 1 }, seeded(3))
    let changed = 0
    for (const s of def.paramDefs) {
      const v = p[s.key]
      if (s.group === 'fit' || s.key === 'earNotch') {
        expect(v, s.key).toBe(d.params[s.key])
        continue
      }
      if (v !== d.params[s.key]) changed++
      expect(v, s.key).toBeGreaterThanOrEqual(s.min - 1e-9)
      expect(v, s.key).toBeLessThanOrEqual(s.max + 1e-9)
      expect(Math.abs(v / s.step - Math.round(v / s.step)), s.key).toBeLessThan(1e-6)
    }
    expect(changed).toBeGreaterThan(10)
    // No sliders chosen: nothing moves.
    expect(nudgeParams(d.params, d.base, { amount: 1, sliders: 0 }, seeded(3))).toEqual(d.params)
  })

  it('never gives a folded head or merged eye openings, click after click', () => {
    for (const [id, style] of [['fox', 'toony'], ['cat', 'toony'], ['crow', 'toony']] as const) {
      const d = presetDesign(id, style)!.design
      clicks(d, 15, false, 11, (p, i) => expect(checkShape(baseDef(d.base).build(p, {})).problems, `${id} click ${i}`).toEqual([]))
    }
  }, 600000)

  it('gets a head that already folds back to one that does not', () => {
    const cat = presetDesign('cat', 'toony', 'classic')!.design
    const p = cat.params
    const folded = { ...p, headHeight: p.headHeight + 40, eyeHeight: p.eyeHeight - 20, muzzleVertical: p.muzzleVertical - 20, cheekHeight: p.cheekHeight - 20 }
    expect(checkShape(baseDef(cat.base).build(folded, {})).ok).toBe(false)
    const r = randomShape({ base: cat.base, params: folded }, { keepFit: false, random: seeded(5) })
    expect(r.params).not.toBeNull()
    expect(checkShape(baseDef(cat.base).build(r.params!, {})).ok).toBe(true)
  }, 120000)

  it('keeps fitting the wearer: room inside, and a clear view out through clean openings', () => {
    // The toony cat starts with the view blocked: the first click lines it up, then it stays fitting.
    const d = presetDesign('cat', 'toony', 'classic')!.design
    expect(computeVision(baseDef(d.base).build(d.params, {})).status).not.toBe('clear')
    clicks(d, 3, true, 7, (p, i) => {
      const m = baseDef(d.base).build(p, {})
      expect(checkShape(m).ok, `click ${i}`).toBe(true)
      expect(clearanceFor(p, d.base), `click ${i}`).toBeGreaterThanOrEqual(TIGHT)
      expect(computeVision(m).status, `click ${i}`).toBe('clear')
      expect(eyeOpeningClean(m), `click ${i}`).toBe(true)
    })
  }, 300000)

  it('grows a head that is too tight for the wearer when keeping the fit', () => {
    const d = presetDesign('fox', 'toony', 'classic')!.design
    const tight = { ...d.params, wearerCircumference: 645 }
    expect(clearanceFor(tight, d.base)).toBeLessThan(TIGHT)
    const r = randomShape({ base: d.base, params: tight }, { keepFit: true, random: seeded(2) })
    expect(r.params).not.toBeNull()
    expect(r.grown).toBeGreaterThan(1)
    expect(r.params!.wearerCircumference).toBe(645)
    expect(clearanceFor(r.params!, d.base)).toBeGreaterThanOrEqual(TIGHT)
  }, 300000)
})
