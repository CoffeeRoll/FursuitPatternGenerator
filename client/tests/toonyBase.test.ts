import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { BASES, SHARED_PARAM_DEFS, TOONY_BASE, defineBase, presetBase, setToonyBase, toonyBase } from '../src/model/bases'
import { styledPreset } from '../src/model/baseStyle'
import { sanitizeDesign } from '../src/model/design'
import { PARAM_DEF_MAP } from '../src/model/params'
import { loadPresets, loadStyledPresets } from './presetLoader'

describe('the base of the Toony presets', () => {
  beforeAll(() => {
    BASES.toonyTest = defineBase({
      id: 'toonyTest',
      label: 'Toony test',
      hint: '',
      shapeDefs: [{ ...PARAM_DEF_MAP.headWidth, min: 150, max: 260, default: 180 }],
      toony: { base: { headWidth: 200 }, fox: { headWidth: 222, eyeSize: PARAM_DEF_MAP.eyeSize.min } },
      roles: { faceMove: ['eyeHeight'], headroom: null },
      build: BASES.classic.build,
    })
  })
  afterAll(() => {
    delete BASES.toonyTest
    setToonyBase(null)
  })

  it('is the first mask by default (the test loader keeps the Toony helmet); Realistic presets stay classic', () => {
    expect(TOONY_BASE).toBe('toony')
    expect(toonyBase()).toBe('maskCrown')
    for (const { id, design } of loadStyledPresets('toony')) expect(design.base, id).toBe(id === 'dragon' ? undefined : 'toony')
    for (const { design } of loadStyledPresets('realistic')) expect('base' in design).toBe(false)
  })

  it('moves the mammals Toony presets to the chosen base, never the dragon or a Realistic preset', () => {
    setToonyBase('toonyTest')
    try {
      expect(presetBase('fox', 'toony')).toBe('toonyTest')
      expect(presetBase('dragon', 'toony')).toBe('classic')
      expect(presetBase('fox', 'realistic')).toBe('classic')
      const classicToony = new Map(loadPresets().map((p) => [p.id, styledPreset(p.design, 'toony', p.variants)]))
      setToonyBase('toonyTest')
      for (const { id, design, variants } of loadPresets()) {
        const d = styledPreset(design, 'toony', variants)
        const r = styledPreset(design, 'realistic', variants)
        expect(r.base).toBeUndefined()
        if (id === 'dragon') {
          expect(d.base).toBeUndefined()
          continue
        }
        expect(d.base).toBe('toonyTest')
        expect(d.baseStyle).toBe('toony')
        // Own values per species (the generic base's for the rest); shared sliders from the classic Toony preset.
        expect(d.params.headWidth).toBe(id === 'fox' ? 222 : 200)
        for (const def of SHARED_PARAM_DEFS) {
          if (id === 'fox' && def.key === 'eyeSize') expect(d.params.eyeSize).toBe(PARAM_DEF_MAP.eyeSize.min)
          else expect(d.params[def.key]).toBe(classicToony.get(id)!.params[def.key])
        }
        // It survives saving and loading.
        expect(sanitizeDesign(JSON.parse(JSON.stringify(d)))).toEqual(d)
      }
    } finally {
      setToonyBase(null)
    }
  })

  it('ignores an unknown base', () => {
    setToonyBase('nope')
    expect(toonyBase()).toBe('maskCrown')
  })
})
