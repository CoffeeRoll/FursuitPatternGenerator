import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BASES, TOONY_BASE_PRESETS, TOONY_HEAD_SHAPES, isToonyHeadShape, presetBase, setToonyBase, setToonyChoice, toonyBase, toonyBaseOverride, toonyHeadShape } from '../src/model/bases'
import { loadToonyHeadShape, saveToonyHeadShape } from '../src/model/baseStyle'
import { chooseHeadShape, isUntouchedToonyPreset, presetDesign, reloadOnHeadShape } from '../src/model/headShapeChoice'
import { defaultDesign } from '../src/model/design'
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

describe('the Toony head shape choice', () => {
  it('offers classic, B and C only, in that order, with their own labels', () => {
    expect(TOONY_HEAD_SHAPES.map((s) => s.id)).toEqual(['classic', 'protoB', 'protoC'])
    expect(TOONY_HEAD_SHAPES.map((s) => s.label)).toEqual(['Classic', 'B · Cage', 'C · Profiles'])
    expect(BASES.protoB.label).toBe('B · Cage')
    expect(BASES.protoC.label).toBe('C · Profiles')
    for (const id of ['protoA', 'stub', 'nope', null, undefined]) expect(isToonyHeadShape(id)).toBe(false)
    expect(toonyHeadShape('protoA').id).toBe('classic')
  })

  it('is stored between visits: classic by default and for an unknown or unoffered value', () => {
    expect(loadToonyHeadShape()).toBe('classic')
    for (const id of ['protoB', 'protoC', 'classic']) {
      saveToonyHeadShape(id)
      expect(localStorage.getItem(KEY)).toBe(id)
      expect(loadToonyHeadShape()).toBe(id)
    }
    for (const bad of ['protoA', 'stub', 'garbage', '']) {
      localStorage.setItem(KEY, bad)
      expect(loadToonyHeadShape()).toBe('classic')
    }
    globalThis.localStorage = {
      getItem: () => {
        throw new Error('blocked')
      },
    } as unknown as Storage
    expect(loadToonyHeadShape()).toBe('classic')
  })

  it('sets the base of the Toony presets; the ?toonyBase= override wins while it is set', () => {
    expect(toonyBase()).toBe('classic')
    setToonyChoice('protoB')
    expect(toonyBase()).toBe('protoB')
    setToonyBase('protoA')
    expect(toonyBaseOverride()).toBe('protoA')
    expect(toonyBase()).toBe('protoA')
    setToonyBase('nope')
    expect(toonyBaseOverride()).toBe(null)
    expect(toonyBase()).toBe('protoB')
    setToonyChoice('protoA') // not offered: classic
    expect(toonyBase()).toBe('classic')
    setToonyChoice('protoC')
    expect(toonyBase()).toBe('protoC')
  })

  it.each(['protoB', 'protoC'])('loads the Toony mammals on %s; the dragon and every Realistic preset stay classic', (id) => {
    setToonyChoice(id)
    for (const { id: pid, design } of loadStyledPresets('toony')) {
      if (TOONY_BASE_PRESETS.includes(pid)) expect(design.base, pid).toBe(id)
      else expect(design.base, pid).toBeUndefined()
    }
    for (const { design } of loadStyledPresets('realistic')) expect(design.base).toBeUndefined()
    expect(presetBase('dragon', 'toony')).toBe('classic')
    expect(presetBase('fox', 'realistic')).toBe('classic')
  })

  it('reloads the current Toony mammal preset on the new shape, and nothing else', () => {
    const fox = presetDesign('fox', 'toony')!.design
    expect(fox.base).toBeUndefined()
    setToonyChoice('protoB')
    const again = reloadOnHeadShape(fox, null)!
    expect(again.name).toBe('Red fox')
    expect(again.design.base).toBe('protoB')
    expect(again.design.presetId).toBe('fox')
    // The same as loading the fox from Presets on B (generated marking ids aside).
    const noIds = (x: unknown) => JSON.parse(JSON.stringify(x, (k, v) => (k === 'id' ? undefined : v)))
    expect(noIds(again.design)).toEqual(noIds(presetDesign('fox', 'toony')!.design))
    // An edited fox keeps its shape and its edits (only the choice changes).
    const edited = { ...fox, colors: { ...fox.colors, base: '#123456' } }
    expect(isUntouchedToonyPreset(fox)).toBe(true)
    expect(isUntouchedToonyPreset(edited)).toBe(false)
    expect(reloadOnHeadShape(edited, null)).toBeNull()
    expect(reloadOnHeadShape({ ...fox, name: 'My fox' }, null)).toBeNull()
    expect(reloadOnHeadShape({ ...fox, params: { ...fox.params, headWidth: fox.params.headWidth + 10 } }, null)).toBeNull()
    // A fox saved or exported unedited and opened again (JSON round trip, new marking ids) still counts as the preset.
    const roundTrip = JSON.parse(JSON.stringify(fox, (k, v) => (k === 'id' ? `${v}x` : v)))
    expect(reloadOnHeadShape(roundTrip, null)!.design.base).toBe('protoB')
    // The generic base preset reloads too; the untouched default design is not a preset.
    expect(reloadOnHeadShape(presetDesign('base', 'toony', 'classic')!.design, null)!.design.base).toBe('protoB')
    expect(reloadOnHeadShape(defaultDesign(), null)).toBeNull()
    // Already on that shape, opened from Saved, Realistic, or the dragon: only the choice changes.
    expect(reloadOnHeadShape(again.design, null)).toBeNull()
    expect(reloadOnHeadShape(fox, 'saved-1')).toBeNull()
    expect(reloadOnHeadShape(presetDesign('fox', 'realistic')!.design, null)).toBeNull()
    expect(reloadOnHeadShape(presetDesign('dragon', 'toony')!.design, null)).toBeNull()
    // Back to classic.
    setToonyChoice('classic')
    expect(reloadOnHeadShape(again.design, null)!.design.base).toBeUndefined()
  })

  it('switching is one undo step', () => {
    const fox = presetDesign('fox', 'toony')!.design
    useStore.getState().loadDesign(fox)
    const { design, savedId } = useStore.getState()
    const pick = chooseHeadShape('protoC', design, savedId)!
    expect(pick.toast).toBe('Loaded Red fox on C · Profiles. Undo (Ctrl+Z) to go back.')
    useStore.getState().loadDesign(pick.load!)
    expect(useStore.getState().design.base).toBe('protoC')
    useStore.getState().undo()
    expect(useStore.getState().design.base).toBeUndefined()
    expect(useStore.getState().design.presetId).toBe('fox')
  })

  it('picking a shape stores it, replaces the address override and says what happened', () => {
    const fox = presetDesign('fox', 'toony')!.design
    // The shape already in effect with the design on it: nothing to do.
    expect(chooseHeadShape('classic', fox, null)).toBeNull()
    expect(localStorage.getItem(KEY)).toBeNull()
    // B: the fox reloads on B and the choice is stored.
    const toB = chooseHeadShape('protoB', fox, null)!
    expect(toB.load!.base).toBe('protoB')
    expect(localStorage.getItem(KEY)).toBe('protoB')
    expect(toonyBase()).toBe('protoB')
    // After Undo the design is the classic fox again while B is still picked: picking B reloads it.
    const again = chooseHeadShape('protoB', fox, null)!
    expect(again.load!.base).toBe('protoB')
    expect(again.toast).toBe('Loaded Red fox on B · Cage. Undo (Ctrl+Z) to go back.')
    // An edited fox on B: it stays, the choice changes, and the toast says both.
    const edited = { ...toB.load!, colors: { ...toB.load!.colors, base: '#123456' } }
    const toC = chooseHeadShape('protoC', edited, null)!
    expect(toC.load).toBeNull()
    expect(toC.toast).toBe('This design stays on B · Cage. Toony presets will load on C · Profiles: pick one below to see it.')
    expect(localStorage.getItem(KEY)).toBe('protoC')
    // Opened from Saved in this session: it stays too.
    setToonyChoice('classic')
    expect(chooseHeadShape('protoB', fox, 'saved-1')!.load).toBeNull()
    // A fresh visitor's design: only the choice changes.
    setToonyChoice('classic')
    const fresh = chooseHeadShape('protoC', defaultDesign(), null)!
    expect(fresh.load).toBeNull()
    expect(fresh.toast).toBe('This design stays on Classic. Toony presets will load on C · Profiles: pick one below to see it.')
    // The ?toonyBase= override: picking the shape it names still clears it.
    setToonyChoice('protoB')
    setToonyBase('protoB')
    const pickB = chooseHeadShape('protoB', toB.load!, null)!
    expect(pickB.load).toBeNull()
    expect(toonyBaseOverride()).toBeNull()
    setToonyBase('protoA')
    const fromA = chooseHeadShape('classic', presetDesign('fox', 'toony')!.design, null)!
    expect(fromA.load!.base).toBeUndefined()
    expect(toonyBaseOverride()).toBeNull()
    expect(localStorage.getItem(KEY)).toBe('classic')
  })
})
