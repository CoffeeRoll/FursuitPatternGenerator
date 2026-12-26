import { describe, expect, it } from 'vitest'
import { loadStyledPresets } from './presetLoader'
import { BASES, baseDef, buildHead, isBaseId, tableBuffers } from '../src/model/bases'
import { HeadModel } from '../src/model/headModel'

describe('head base registry', () => {
  const fox = loadStyledPresets('toony').find((p) => p.id === 'fox')!.design

  it('builds the classic head for a design with no base or an unknown one', () => {
    for (const base of [undefined, 'classic', 'nope']) {
      const m = buildHead({ ...fox, base })
      expect(m).toBeInstanceOf(HeadModel)
      expect(m.base).toBe('classic')
    }
    expect(baseDef('nope')).toBe(BASES.classic)
    expect(isBaseId('classic')).toBe(true)
    expect(isBaseId('toString')).toBe(false)
  })

  it('rebuilds from tagged tables and ignores tables of another base', () => {
    const m = buildHead(fox)
    const tables = { base: 'classic', data: m.tables }
    expect(tableBuffers(tables)).toHaveLength(4)
    const again = buildHead(fox, tables)
    expect(again.point(again.zFront - 40, 1)).toEqual(m.point(m.zFront - 40, 1))
    // Tables of another base would not fit: they are not used.
    const wrong = { base: 'other', data: { zFront: 0, zBack: 0, rT: new Float64Array(1), cyT: new Float64Array(1), gwT: new Float64Array(1), ghT: new Float64Array(1) } }
    expect(buildHead(fox, wrong).zFront).toBe(m.zFront)
  })
})
