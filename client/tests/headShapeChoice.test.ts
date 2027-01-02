import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BASES, TOONY_BASE_PRESETS, TOONY_HEAD_SHAPES, isToonyHeadShape, presetBase, setToonyBase, setToonyChoice, toonyBase, toonyHeadShape } from '../src/model/bases'
import { loadToonyHeadShape, saveToonyHeadShape } from '../src/model/baseStyle'
import { isUntouchedToonyPreset, newHeadDesign, presetDesign } from '../src/model/headShapeChoice'
import { sanitizeDesign } from '../src/model/design'
import { DESIGN_WEARER, sizedForWearer } from '../src/model/wearerSize'
import { loadStyledPresets } from './presetLoader'
import { useStore } from '../src/state/store'

class MemoryStorage {
  data = new Map<string, string>()
  getItem(k: string) {
    return this.data.has(k) ? this.data.get(k)! : null
  }
  setItem(k: string, v: string) {
    this.data.set(k, String(v))
  }
  removeItem(k: string) {
    this.data.delete(k)
  }
}
const KEY = 'fursuit-designer:toony-head-shape'

beforeEach(() => {
  globalThis.localStorage = new MemoryStorage() as unknown as Storage
})
afterEach(() => {
  setToonyChoice(null)
  setToonyBase(null)
})

describe('the Toony head shape', () => {
  it('is one of the masks or the Toony helmet, a mask first: the earlier heads are no longer offered', () => {
    expect(TOONY_HEAD_SHAPES.map((s) => s.id)).toEqual(['maskCrown', 'maskFace', 'maskToony', 'toony'])
    expect(TOONY_HEAD_SHAPES[3].label).toBe('Helmet')
    for (const id of ['classic', 'protoA', 'protoB', 'protoC', 'stub', 'nope', null, undefined]) expect(isToonyHeadShape(id)).toBe(false)
    expect(toonyHeadShape('protoB').id).toBe('maskCrown')
    expect(toonyBase()).toBe('maskCrown')
  })

  it('ignores a head shape stored by an earlier version', () => {
    expect(loadToonyHeadShape()).toBe('maskCrown')
    for (const old of ['classic', 'protoB', 'protoC', 'garbage', '']) {
      localStorage.setItem(KEY, old)
      expect(loadToonyHeadShape()).toBe('maskCrown')
    }
    // Someone who had picked the helmet keeps it.
    saveToonyHeadShape('toony')
    expect(loadToonyHeadShape()).toBe('toony')
  })

  it('loads the Toony mammals on it; the dragon and every Realistic preset stay classic', () => {
    for (const { id, design } of loadStyledPresets('toony')) {
      if (TOONY_BASE_PRESETS.includes(id)) expect(design.base, id).toBe('toony')
      else expect(design.base, id).toBeUndefined()
    }
    for (const { design } of loadStyledPresets('realistic')) expect(design.base).toBeUndefined()
    expect(presetBase('dragon', 'toony')).toBe('classic')
    expect(presetBase('fox', 'realistic')).toBe('classic')
  })

  it('keeps the earlier heads for designs saved on them and for the ?toonyBase= override', () => {
    for (const id of ['protoB', 'protoC'] as const) {
      const d = presetDesign('fox', 'toony', id)!.design
      expect(d.base).toBe(id)
      expect(sanitizeDesign(JSON.parse(JSON.stringify(d))).base).toBe(id)
      expect(BASES[id].build(d.params, {})).toBeTruthy()
    }
    // A classic design (saved before bases existed) stays classic.
    const classic = presetDesign('fox', 'toony', 'classic')!.design
    expect(classic.base).toBeUndefined()
    expect(sanitizeDesign(JSON.parse(JSON.stringify(classic))).base).toBeUndefined()
    setToonyBase('protoB')
    expect(toonyBase()).toBe('protoB')
    expect(presetDesign('fox', 'toony')!.design.base).toBe('protoB')
  })
})

describe('sized for the wearer', () => {
  const wearer = { circumference: 607, eyeSpacing: 66 }

  it('loads a preset scaled by the wearer’s head round over the default’s, the openings kept beside their eyes', () => {
    const fox = presetDesign('fox', 'toony')!.design
    const big = presetDesign('fox', 'toony', undefined, wearer)!.design
    const s = 607 / DESIGN_WEARER.circumference
    expect(big.params.wearerCircumference).toBe(607)
    expect(big.params.wearerEyeSpacing).toBe(66)
    expect(big.params.headHeight).toBeCloseTo(fox.params.headHeight * s, 0)
    expect(big.params.eyeSize).toBeCloseTo(fox.params.eyeSize * s, 0)
    expect(big.params.eyeSpacing).toBeCloseTo(66 + s * (fox.params.eyeSpacing - DESIGN_WEARER.eyeSpacing), 0)
    // The default wearer: only the measurements are set.
    const same = sizedForWearer(fox, DESIGN_WEARER)
    expect(same.params).toEqual(fox.params)
  })

  it('still counts a sized preset as the untouched preset', () => {
    const big = presetDesign('fox', 'toony', undefined, wearer)!.design
    expect(isUntouchedToonyPreset(big)).toBe(true)
    expect(isUntouchedToonyPreset({ ...big, params: { ...big.params, headWidth: big.params.headWidth + 10 } })).toBe(false)
  })

  it('starts a new head on the generic mask head, sized for the wearer', () => {
    const d = newHeadDesign(wearer, 'Ash')
    expect(d.name).toBe('Ash')
    expect(d.base).toBe('maskCrown')
    expect(d.presetId).toBe('base')
    expect(d.baseStyle).toBe('toony')
    expect(d.params.wearerCircumference).toBe(607)
    const st = useStore.getState()
    st.newProject('Ash')
    st.setWearer({ headCircumference: 607, eyeSpacing: 66 })
    st.openPiece('head')
    const head = useStore.getState().design
    expect(head.base).toBe('maskCrown')
    expect(head.params.wearerCircumference).toBe(607)
    expect(head.params.headHeight).toBe(d.params.headHeight)
  })
})
