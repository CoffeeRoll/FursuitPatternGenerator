import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BASES, SHARED_PARAM_DEFS, baseDef, baseDefaults, defineBase, lipSliderKeys, ownKey, sanitizeBaseParams } from '../src/model/bases'
import { sanitizeDesign } from '../src/model/design'
import { PARAM_DEFS, PARAM_DEF_MAP, defaultParams, sanitizeParams, type ParamDef } from '../src/model/params'
import { scaleParams } from '../src/model/scaleToFit'

const puff = ownKey('cheekPuff')
const lipPad = ownKey('lipPad')
const own: ParamDef[] = [
  { ...PARAM_DEF_MAP.headWidth, min: 150, max: 200, default: 180 },
  { key: puff, label: 'Cheek puff', group: 'cheeks', min: 0, max: 1, step: 0.01, default: 0.3 },
  { key: lipPad, label: 'Lip pads', group: 'mouth', min: 0, max: 1, step: 0.01, default: 0.5 },
]
const roles = { faceMove: ['eyeHeight' as const], headroom: null }

describe('sliders per base', () => {
  beforeAll(() => {
    BASES.sliderTest = defineBase({ id: 'sliderTest', label: 'Test', hint: '', shapeDefs: own, roles, build: BASES.classic.build })
  })
  afterAll(() => {
    delete BASES.sliderTest
  })

  it('keeps classic exactly as before', () => {
    const c = baseDef('classic')
    expect(c.paramDefs).toBe(PARAM_DEFS)
    expect(baseDefaults('classic')).toEqual(defaultParams())
    const raw = { headWidth: 999, eyeSize: -5, muzzleLength: 123.4, cheekPuff: 0.5 }
    expect(sanitizeBaseParams('classic', raw)).toEqual(sanitizeParams(raw))
    expect(Object.keys(sanitizeBaseParams(undefined, raw))).toEqual(Object.keys(defaultParams()))
  })

  it('adds the shared sliders to a base and refuses to redefine them', () => {
    const t = baseDef('sliderTest')
    expect(t.paramDefs.length).toBe(SHARED_PARAM_DEFS.length + own.length)
    expect(t.paramDefMap.eyeSize).toBe(PARAM_DEF_MAP.eyeSize)
    expect(t.paramDefMap.toothSize).toBe(PARAM_DEF_MAP.toothSize)
    expect(t.paramDefMap.lipPuff).toBeUndefined()
    expect(t.paramDefMap.headWidth?.max).toBe(200)
    expect(() =>
      defineBase({ id: 'bad', label: '', hint: '', shapeDefs: [PARAM_DEF_MAP.eyeSize], build: BASES.classic.build }),
    ).toThrow(/shared/)
  })

  it('refuses roles and main sliders the base does not have', () => {
    const spec = { id: 'bad', label: '', hint: '', shapeDefs: own, build: BASES.classic.build }
    // The classic roles move muzzleVertical, cheekHeight and headHeight, which this base lacks.
    expect(() => defineBase(spec)).toThrow(/muzzleVertical/)
    expect(() => defineBase({ ...spec, roles: { faceMove: ['eyeHeight'], headroom: 'headHeight' } })).toThrow(/headHeight/)
    expect(() => defineBase({ ...spec, roles, mainSliders: { head: { main: ['headWidth', 'headLength'], more: 'More' } } })).toThrow(/headLength/)
    expect(() => defineBase({ ...spec, roles, mainSliders: { head: { main: ['headWidth'], more: 'More' } } })).not.toThrow()
  })

  it('shows a base own lip sliders in the Mouth tab', () => {
    expect(lipSliderKeys(baseDef('classic').paramDefs)).toEqual(['mouthCornerOffset', 'philtrumLength', 'lipCurve', 'lipWidth', 'lipPuff'])
    expect(lipSliderKeys(baseDef('sliderTest').paramDefs)).toEqual([lipPad])
  })

  it('sanitizes a design against its base: own ranges, own keys, classic defaults for the rest', () => {
    const d = sanitizeDesign({ base: 'sliderTest', params: { headWidth: 400, cheekPuff: 0.5, muzzleLength: 999, eyeSize: 70 } })
    const p = d.params as unknown as Record<string, number>
    expect(d.base).toBe('sliderTest')
    expect(p.headWidth).toBe(200)
    expect(p.cheekPuff).toBe(0.5)
    expect(p.muzzleLength).toBe(PARAM_DEF_MAP.muzzleLength.default)
    expect(p.eyeSize).toBe(Math.min(70, PARAM_DEF_MAP.eyeSize.max))
    const fresh = sanitizeDesign({ base: 'sliderTest' }).params as unknown as Record<string, number>
    expect(fresh.headWidth).toBe(180)
    expect(fresh.cheekPuff).toBe(0.3)
  })

  it('scales sizes within the base own slider ranges', () => {
    const p = baseDefaults('sliderTest')
    const r = scaleParams(p, 1.2, 'sliderTest')
    expect(r.params.headWidth).toBe(200)
    expect(r.limited).toContain('headWidth')
    const c = scaleParams(defaultParams(), 1.2)
    expect(c.params.headWidth).toBeCloseTo(300, 6)
  })
})
