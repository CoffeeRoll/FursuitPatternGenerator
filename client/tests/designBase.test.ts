import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { BASES } from '../src/model/bases'
import { defaultDesign, designBase, sanitizeDesign } from '../src/model/design'

const FIXTURES = join(__dirname, 'fixtures')

describe('Design.base', () => {
  // A second base, registered for this file only, so a known non-classic id exists.
  beforeAll(() => {
    BASES.other = { ...BASES.classic, id: 'other', label: 'Other' }
  })
  afterAll(() => {
    delete BASES.other
  })

  it('is missing on the default design and on designs that do not name a base', () => {
    expect('base' in defaultDesign()).toBe(false)
    expect('base' in sanitizeDesign({ name: 'x' })).toBe(false)
    expect('base' in sanitizeDesign(undefined)).toBe(false)
    expect(designBase({})).toBe('classic')
  })

  it('drops unknown bases and an explicit classic (classic is stored as no base)', () => {
    for (const base of ['nope', 'classic', 3, null, '']) {
      const d = sanitizeDesign({ ...defaultDesign(), base })
      expect('base' in d).toBe(false)
      expect(designBase(d)).toBe('classic')
    }
  })

  it('keeps a known base through export and import', () => {
    const d = sanitizeDesign({ ...defaultDesign(), base: 'other' })
    expect(d.base).toBe('other')
    const again = sanitizeDesign(JSON.parse(JSON.stringify(d)))
    expect(again.base).toBe('other')
    expect(again).toEqual(d)
  })

  it('leaves saved design files on classic and saves them back unchanged', () => {
    const files = readdirSync(FIXTURES).filter((f) => f.endsWith('.fursuit.json'))
    expect(files.length).toBeGreaterThan(0)
    for (const f of files) {
      const raw = JSON.parse(readFileSync(join(FIXTURES, f), 'utf8'))
      const d = sanitizeDesign(raw)
      expect('base' in d).toBe(false)
      expect(JSON.stringify(sanitizeDesign(JSON.parse(JSON.stringify(d))))).toBe(JSON.stringify(d))
    }
  })
})
