import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { BIRD_PRESETS } from '../src/bases/bird'
import {
  ANIMAL_CLASSES,
  BASES,
  BIRD_HEAD_SHAPES,
  BIRD_PRESET_IDS,
  baseClass,
  baseHasBeak,
  buildHead,
  chosenShape,
  designClass,
  headShape,
  isHeadShape,
  presetBase,
  presetClass,
  setShapeChoice,
  setToonyBase,
  setToonyChoice,
  toonyBase,
} from '../src/model/bases'
import { buildBeakMesh, mandibleEnd } from '../src/model/beak'
import { loadHeadShape, saveHeadShape, styledPreset } from '../src/model/baseStyle'
import { BEAK_TIP_MAX, defaultBeak, sanitizeDesign, type Design } from '../src/model/design'
import { chooseHeadShape } from '../src/model/headShapeChoice'
import { buildRegions } from '../src/model/regions'
import { PRESETS } from '../src/presets'
import { buildBeakPieces } from '../src/render/beakGeometry'
import { buildEarParts } from '../src/render/featureGeometry'
import { buildPattern } from '../src/pattern/buildPattern'
import { buildPrint } from '../src/print/buildPrint'
import { buildGuide } from '../src/guide/assembly'
import { checkBaseInvariants } from './baseInvariants'

// The bird bases (four head shapes, experimental) and the crow, macaw and toucan presets on each.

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

beforeEach(() => {
  globalThis.localStorage = new MemoryStorage() as unknown as Storage
})
afterEach(() => {
  setShapeChoice('bird', null)
  setToonyChoice(null)
  setToonyBase(null)
})

const SHAPES = ['birdRound', 'birdSleek', 'birdFace', 'birdSleekFace']

/** A bird preset as Start › Presets loads it with `shape` picked. */
function birdPreset(id: string, shape: string, style: 'toony' | 'realistic' = 'toony'): Design {
  setShapeChoice('bird', shape)
  const p = PRESETS.find((x) => x.id === id)!
  return sanitizeDesign(styledPreset(sanitizeDesign(p.design), style, p.variants))
}

describe.each(SHAPES)('%s', (base) => {
  it.each(BIRD_PRESET_IDS)('builds a sound head and beak for the %s', (id) => {
    const design = birdPreset(id, base)
    expect(design.base).toBe(base)
    expect(design.baseStyle).toBe('toony')
    const preset = PRESETS.find((x) => x.id === id)!
    expect(design.beak?.upper).toBe((preset.design.beak as { upper: string }).upper)
    expect(design.features.movingJaw).toBe(false)
    const head = buildHead(design)
    expect(head.earless).toBe(true)
    expect(head.beak).toBeDefined()

    const inv = checkBaseInvariants(head)
    expect(inv.mirror).toBeLessThan(1e-6)
    expect(inv.folds).toBe(0)
    expect(inv.noseCentreInside).toBe(true)
    // The front pole sits well inside the beak's base.
    expect(inv.noseMargin).toBeGreaterThan(3)

    // The beak's base outline runs round from the top centre to the bottom centre.
    const outline = head.noseOutline()
    expect(outline[0][0]).toBe(0)
    expect(outline[outline.length - 1][0]).toBeCloseTo(Math.PI, 9)
    for (let i = 1; i < outline.length; i++) expect(outline[i][0]).toBeGreaterThan(outline[i - 1][0])

    // Both halves of the beak are finite, closed and open.
    for (const open of [0, 24])
      for (const part of ['upper', 'lower'] as const) {
        const { mesh } = buildBeakMesh(head.beak!, part, part === 'lower' ? open : 0)
        expect(mesh.positions.every(Number.isFinite)).toBe(true)
        expect(mesh.indices.length).toBeGreaterThan(0)
      }

    expect(() => buildRegions(head, design)).not.toThrow()
    expect(buildEarParts(head, design, 'left')).toEqual([])
  })
})

describe('the animal picker', () => {
  it('offers mammals, birds and reptiles, each with its own head shapes', () => {
    expect(ANIMAL_CLASSES.map((c) => c.id)).toEqual(['mammal', 'bird', 'reptile'])
    expect(BIRD_HEAD_SHAPES.map((s) => s.id)).toEqual(SHAPES)
    for (const id of SHAPES) {
      expect(BASES[id].animalClass).toBe('bird')
      expect(baseClass(id)).toBe('bird')
      expect(baseHasBeak(id)).toBe(true)
      expect(isHeadShape(id, 'bird')).toBe(true)
      expect(isHeadShape(id, 'mammal')).toBe(false)
    }
    for (const id of ['classic', 'protoB', 'protoC']) {
      expect(baseClass(id)).toBe('mammal')
      expect(baseHasBeak(id)).toBe(false)
      expect(isHeadShape(id, 'bird')).toBe(false)
    }
    // Birds come in Toony only.
    expect(ANIMAL_CLASSES.find((c) => c.id === 'bird')!.styles).toEqual(['toony'])
    expect(headShape('protoB', 'bird').id).toBe('birdRound')
  })

  it('sorts every preset into a kind of animal', () => {
    const of = (cls: string) => PRESETS.filter((p) => p.animalClass === cls).map((p) => p.id)
    expect(of('bird')).toEqual(['crow', 'parrot', 'toucan'])
    expect(of('reptile')).toEqual(['dragon'])
    expect(of('mammal')).toContain('fox')
    expect(of('mammal')).toContain('base')
    expect(BIRD_PRESET_IDS.sort()).toEqual(Object.keys(BIRD_PRESETS).sort())
    for (const id of BIRD_PRESET_IDS) expect(presetClass(id)).toBe('bird')
    expect(presetClass(undefined)).toBe('mammal')
    // The open design's kind: its base, or its preset on the classic head.
    expect(designClass(birdPreset('crow', 'birdFace'))).toBe('bird')
    expect(designClass(sanitizeDesign(PRESETS.find((p) => p.id === 'dragon')!.design))).toBe('reptile')
    expect(designClass(sanitizeDesign({}))).toBe('mammal')
  })

  it('loads the bird presets on the chosen bird shape (Toony even in Realistic), apart from the mammals', () => {
    expect(chosenShape('bird')).toBe('birdRound')
    setToonyChoice('protoB')
    setShapeChoice('bird', 'birdSleek')
    expect(presetBase('crow', 'toony')).toBe('birdSleek')
    expect(presetBase('crow', 'realistic')).toBe('birdSleek')
    expect(presetBase('fox', 'toony')).toBe('protoB')
    expect(toonyBase()).toBe('protoB')
    const realistic = birdPreset('toucan', 'birdFace', 'realistic')
    expect(realistic.base).toBe('birdFace')
    expect(realistic.baseStyle).toBe('toony')
    // A mammal head shape is no bird shape (and the other way round).
    setShapeChoice('bird', 'protoC')
    expect(chosenShape('bird')).toBe('birdRound')
  })

  it('remembers the bird shape apart from the mammal shape', () => {
    expect(loadHeadShape('bird')).toBeNull()
    saveHeadShape('bird', 'birdSleekFace')
    expect(loadHeadShape('bird')).toBe('birdSleekFace')
    expect(localStorage.getItem('fursuit-designer:toony-head-shape')).toBeNull()
    localStorage.setItem('fursuit-designer:bird-head-shape', 'protoB')
    expect(loadHeadShape('bird')).toBeNull()
  })

  it('moves an untouched bird preset to the shape picked, and leaves the mammal shape alone', () => {
    setToonyChoice('protoC')
    const crow = birdPreset('crow', 'birdRound')
    const pick = chooseHeadShape('birdSleekFace', crow, null)
    expect(pick?.load?.base).toBe('birdSleekFace')
    expect(pick?.load?.presetId).toBe('crow')
    expect(pick?.toast).toMatch(/Crow/)
    expect(chosenShape('bird')).toBe('birdSleekFace')
    expect(loadHeadShape('bird')).toBe('birdSleekFace')
    expect(toonyBase()).toBe('protoC')
    // A saved design stays where it is.
    const kept = chooseHeadShape('birdFace', crow, 'saved-1')
    expect(kept?.load).toBeNull()
    expect(kept?.toast).toMatch(/Bird presets will load on/)
  })
})

describe('bird designs', () => {
  it('carry beak settings only on a beaked head; mammal designs save as before', () => {
    expect(sanitizeDesign({}).beak).toBeUndefined()
    // Beak settings on a mammal head are dropped.
    expect(sanitizeDesign({ beak: { upper: '#112233' } }).beak).toBeUndefined()
    expect(sanitizeDesign({ base: 'protoB', beak: { upper: '#112233' } }).beak).toBeUndefined()
    // A bird head always has them (the defaults when missing), with the lower half matching the upper.
    expect(sanitizeDesign({ base: 'birdRound' }).beak).toEqual(defaultBeak())
    const b = sanitizeDesign({ base: 'birdRound', beak: { upper: '#112233', tipLength: 5, moving: true } }).beak!
    expect(b).toMatchObject({ upper: '#112233', lower: '#112233', tipLength: BEAK_TIP_MAX, moving: true })
  })

  it('have no mammal jaw, teeth or tongue (the beak opens instead)', () => {
    const d = sanitizeDesign({ base: 'birdSleek', features: { movingJaw: true, teeth: 'full', tongue: true } })
    expect(d.features).toMatchObject({ movingJaw: false, teeth: 'none', tongue: false })
    // A mammal keeps them.
    const m = sanitizeDesign({ features: { movingJaw: true, teeth: 'full', tongue: true } })
    expect(m.features).toMatchObject({ movingJaw: true, teeth: 'full', tongue: true })
  })

  it('draw the beak in its colours, with the tip band on a ring of its own', () => {
    const design = birdPreset('toucan', 'birdRound')
    const head = buildHead(design)
    const beak = design.beak!
    const pieces = buildBeakPieces(head.beak!, beak)
    expect(pieces.map((p) => [p.part, p.tip])).toEqual([
      ['upper', false],
      ['upper', true],
      ['lower', false],
      ['lower', true],
    ])
    expect(pieces[0].color).toBe(beak.upper)
    expect(pieces[1].color).toBe(beak.tip)
    expect(pieces[2].color).toBe(beak.lower)
    for (const part of ['upper', 'lower'] as const) {
      const cut = mandibleEnd(head.beak!, part) - beak.tipLength
      const { mesh, along } = buildBeakMesh(head.beak!, part, 0, 64, 56, [cut])
      // A ring falls on the band's edge, and the two pieces share out every triangle.
      expect(Array.from(along).some((t) => Math.abs(t - cut) < 1e-6)).toBe(true)
      const [body, band] = pieces.filter((p) => p.part === part)
      expect(body.mesh.indices.length + band.mesh.indices.length).toBe(mesh.indices.length)
      for (let i = 0; i < band.mesh.indices.length; i++) expect(along[band.mesh.indices[i]]).toBeGreaterThan(cut - 1e-6)
    }
    // No band: one piece per half; opened, the lower half turns down.
    const plain = buildBeakPieces(head.beak!, { ...beak, tipLength: 0 })
    expect(plain.map((p) => p.color)).toEqual([beak.upper, beak.lower])
    const shut = buildBeakPieces(head.beak!, { ...beak, tipLength: 0 }, 0)[1].mesh.positions
    const open = buildBeakPieces(head.beak!, { ...beak, tipLength: 0 }, 25)[1].mesh.positions
    const lowest = (p: Float32Array) => Math.min(...Array.from(p).filter((_, i) => i % 3 === 1))
    expect(lowest(open)).toBeLessThan(lowest(shut) - 10)
  })

  it('give a pattern, a guide and printed parts with no ears, and a beak step in place of the nose', () => {
    const design = birdPreset('crow', 'birdSleekFace')
    const pattern = buildPattern(design)
    expect(pattern.pieces.length).toBeGreaterThan(5)
    expect(pattern.pieces.filter((p) => /ear/i.test(p.id) && !/near|year/i.test(p.id))).toEqual([])
    const guide = buildGuide(design, pattern, 'Crow', 'mm')
    const titles = guide.steps.map((s) => s.title)
    expect(titles).toContain('Beak and finishing')
    expect(titles).not.toContain('Nose and finishing')
    expect(titles).not.toContain('Make and attach the ears')
    const print = buildPrint(design, { wall: 2, bed: [220, 220, 250], split: true, resolution: 'draft', inset: 6, includeEars: true, includeEyes: true })
    expect(print.parts.length).toBeGreaterThan(0)
    expect(print.parts.filter((p) => /ear/i.test(p.name))).toEqual([])
  }, 60000)
})
