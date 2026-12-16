import { beforeEach, describe, expect, it } from 'vitest'
import { PRESETS, findPreset } from '../src/presets'
import { createDesign, deleteDesign, getDesign, listDesigns, updateDesign } from '../src/state/savedDesigns'
import { sanitizeDesign, type Design } from '../src/model/design'

/** An in-memory Storage, with an optional size limit to test a full browser storage. */
class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  limit = Infinity
  get length() {
    return this.map.size
  }
  clear() {
    this.map.clear()
  }
  getItem(key: string) {
    return this.map.get(key) ?? null
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null
  }
  removeItem(key: string) {
    this.map.delete(key)
  }
  setItem(key: string, value: string) {
    const used = [...this.map].reduce((n, [k, v]) => n + (k === key ? 0 : k.length + v.length), 0)
    if (used + key.length + value.length > this.limit) throw new DOMException('The quota has been exceeded.', 'QuotaExceededError')
    this.map.set(key, value)
  }
}

describe('presets', () => {
  it('are bundled in menu order', () => {
    expect(PRESETS.length).toBeGreaterThanOrEqual(10)
    expect(PRESETS[0].id).toBe('base')
    expect(PRESETS.map((p) => p.id)).toContain('ferret')
  })

  it('carry their id, name and base colour into the design', () => {
    const wolf = findPreset('Wolf')!
    expect(wolf.design.presetId).toBe('wolf')
    expect(wolf.design.name).toBe('Wolf')
    expect(wolf.baseColor).toMatch(/^#[0-9a-f]{6}$/i)
    expect(sanitizeDesign(wolf.design).presetId).toBe('wolf')
    expect(findPreset('unicorn')).toBeUndefined()
  })

  it('keep their per-style variants', () => {
    expect(findPreset('dragon')!.variants?.toony?.params?.cheekSize).toBeDefined()
  })
})

describe('saved designs', () => {
  let storage: MemoryStorage
  beforeEach(() => {
    storage = new MemoryStorage()
    globalThis.localStorage = storage
  })

  const design = (name: unknown, headWidth = 260) =>
    ({ ...sanitizeDesign({}), name, params: { ...sanitizeDesign({}).params, headWidth } }) as Design

  it('round-trip: create, list, update, get, delete', () => {
    const rec = createDesign(design('My wolf'))
    expect(rec.name).toBe('My wolf')
    expect(listDesigns().map((d) => d.id)).toContain(rec.id)

    const renamed = updateDesign(rec.id, design('Renamed', 270))
    expect(renamed.id).toBe(rec.id)
    expect(renamed.createdAt).toBe(rec.createdAt)
    const got = getDesign(rec.id)!
    expect(got.name).toBe('Renamed')
    expect((got.design as Design).params.headWidth).toBe(270)

    expect(deleteDesign(rec.id)).toBe(true)
    expect(getDesign(rec.id)).toBeNull()
    expect(deleteDesign(rec.id)).toBe(false)
  })

  it('lists the most recently changed first', async () => {
    const a = createDesign(design('A'))
    await new Promise((r) => setTimeout(r, 5))
    const b = createDesign(design('B'))
    await new Promise((r) => setTimeout(r, 5))
    updateDesign(a.id, design('A2'))
    expect(listDesigns().map((d) => d.id)).toEqual([a.id, b.id])
  })

  it('falls back to a default name and trims long names', () => {
    expect(createDesign(design(42)).name).toBe('Untitled head')
    expect(createDesign(design('   ')).name).toBe('Untitled head')
    expect(createDesign(design('x'.repeat(200))).name).toHaveLength(80)
  })

  it('saves as new when the design was deleted elsewhere', () => {
    const rec = updateDesign('missing', design('Lost'))
    expect(rec.id).not.toBe('missing')
    expect(getDesign(rec.id)!.name).toBe('Lost')
  })

  it('ignores other and broken entries', () => {
    storage.setItem('fursuit-designer:base-style', 'toony')
    storage.setItem('fursuit-designer:design:broken', '{not json')
    createDesign(design('Good'))
    expect(listDesigns().map((d) => d.name)).toEqual(['Good'])
  })

  it('explains a full browser storage', () => {
    storage.limit = 100
    expect(() => createDesign(design('Big'))).toThrow(/storage is full/)
  })
})
