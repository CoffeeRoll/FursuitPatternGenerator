import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sanitizeDesign, type Design } from '../src/model/design'
import { HeadModel } from '../src/model/headModel'
import { HairModel, puffFurLook, puffOf } from '../src/model/hair'
import { buildHairMesh } from '../src/render/hairGeometry'
import { generateStrands } from '../src/render/strands'
import { buildPattern } from '../src/pattern/buildPattern'
import { buildGuide } from '../src/guide/assembly'
import { loadStyledPresets } from './presetLoader'

/**
 * Hair built from locks must leave every saved hair puff as it was: a saved design holds its puff
 * without a `kind`, and it must load, look, cut and guide exactly as before the locks came in.
 *
 * The fingerprints in hairBaseline.json were taken from the code before hair locks (79aa1db):
 * - the puff's render mesh (positions, triangles, texture coordinates, comb) and the head fur it
 *   hides, for every preset in both base sets with each of the five puff styles;
 * - the saved design, the pattern pieces and the guide steps for three heads with each style.
 * The Realistic strands of those puffs (`strands`: the puff surface the 3D view grows them on, with its colour, pile and
 * lift) were taken from 92745df, the code before the hair work with every other change in, with the same functions.
 * To take them again (only ever from that code):
 *   HAIR_BASELINE_WRITE=1 npx vitest run tests/hairBaseline.test.ts
 */
const FILE = new URL('./hairBaseline.json', import.meta.url)
const WRITE = !!process.env.HAIR_BASELINE_WRITE
const draft = { seamAllowance: 6.35, quality: 'draft' } as const
const STYLES = ['tuft', 'fringe', 'mohawk', 'pompadour', 'swept'] as const

/** Puff settings as a saved design holds them (no `kind`), per style, with a few non-default ones. */
function savedPuff(style: (typeof STYLES)[number], i: number): Record<string, unknown> {
  const extra: Record<string, unknown>[] = [
    {},
    { size: 1.2, width: 0.8, offset: -12, color: '#aa5522' },
    { puff: 0, lift: 0.9, pile: 120 },
    { side: 'right', size: 0.8, offset: 20 },
    { width: 1.4, puff: 35, lift: 0.1 },
  ]
  return { enabled: true, style, ...extra[i % extra.length] }
}

/** A design as loaded from storage: the saved JSON with this puff, through the loader's sanitize. */
function load(d: Design, hair: Record<string, unknown>): Design {
  return sanitizeDesign({ ...structuredClone(d), hair } as unknown)
}

function hash(s: string): string {
  let a = 0x811c9dc5
  let b = 0x01000193
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i)
    a = Math.imul(a ^ c, 16777619)
    b = Math.imul(b ^ c, 2246822519) ^ (b >>> 13)
  }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0')
}

const num = (_k: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)
const rounded = (a: ArrayLike<number>, k: number) => Array.from(a, (x) => Math.round(x * k)).join(',')

/** Number the design's generated ids in order of appearance, so fingerprints do not change from run to run. */
function idNamer(design: Design): (s: string) => string {
  const ids: string[] = []
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === 'object')
      for (const [k, x] of Object.entries(v)) {
        if (k === 'id' && typeof x === 'string') {
          if (x.length >= 8 && !ids.includes(x)) ids.push(x)
        } else walk(x)
      }
  }
  walk(design)
  return (s) => ids.reduce((t, id, i) => t.split(id).join(`<id${i}>`), s)
}

/** The puff's mesh and the head fur it hides (the fur mask samples `covers`). */
function meshPrint(design: Design): Record<string, string | null> {
  const model = new HeadModel(design.params)
  const puff = puffOf(design.hair)
  if (!puff) throw new Error('a saved hair without a kind must load as a puff')
  const hm = buildHairMesh(model, puff)
  const patch = new HairModel(model, puff)
  let mask = ''
  for (let i = 0; i < 96; i++)
    for (let j = 0; j < 64; j++) mask += patch.covers(-Math.PI + (2 * Math.PI * (i + 0.5)) / 96, (j + 0.5) / 64) ? '1' : '0'
  return {
    mesh: hm
      ? hash(
          [
            rounded(hm.mesh.positions, 1e2),
            Array.from(hm.mesh.indices ?? []).join(','),
            rounded(hm.mesh.uvs ?? [], 1e4),
            rounded(hm.mesh.flow ?? [], 1e3),
          ].join('|'),
        )
      : null,
    outline: hash(rounded(patch.outlineUV.flat(), 1e4)),
    mask: hash(mask),
  }
}

/** The puff's Realistic strands as the 3D view grows them (its surface, colour, pile and lift), on a small budget. */
function strandPrint(design: Design): string | null {
  const puff = puffOf(design.hair)
  const look = puffFurLook(design)
  if (!puff || !look) throw new Error('a saved hair without a kind must load as a puff')
  const hm = buildHairMesh(new HeadModel(design.params), puff)
  if (!hm) return null
  const n = parseInt(look.color.slice(1), 16)
  const color: [number, number, number] = [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
  const set = generateStrands([{ mesh: hm.mesh, flow: [0, 0, -1], color, pile: look.pile, lift: look.lift }], { maxStrands: 3000, density: 12, seed: 7 })
  return hash([set.count, ...[set.root, set.normal, set.comb, set.color, set.clump, set.params].map((a) => rounded(a, 1e3))].join('|'))
}

function patternPrint(design: Design): Record<string, unknown> {
  const n = idNamer(design)
  const saved = hash(n(JSON.stringify(sanitizeDesign(structuredClone(design)), num)))
  const r = buildPattern(design, draft)
  const pieces = r.pieces.map((p) => {
    const shape = r.shapes?.find((s) => s.id === p.id)
    return {
      id: n(p.id),
      piece: hash(n(JSON.stringify({ ...p, id: undefined }, num))),
      shape: shape ? hash(rounded(shape.positions, 1e2) + '|' + Array.from(shape.indices ?? []).join(',')) : null,
    }
  })
  const guide = buildGuide(design, r, design.name).steps.map((s) => ({
    title: s.title,
    text: hash(n(JSON.stringify(s.text))),
    parts: n(s.parts.join(',')),
  }))
  return { saved, pieces, warnings: r.warnings.map(n), guide }
}

const toony = loadStyledPresets('toony')
const realistic = loadStyledPresets('realistic')

function meshCases(): [string, Design][] {
  const out: [string, Design][] = []
  for (const [style, set] of [['toony', toony], ['realistic', realistic]] as const)
    for (const p of set) STYLES.forEach((st, i) => out.push([`${style}/${p.id}/${st}`, load(p.design, savedPuff(st, i + set.indexOf(p)))]))
  return out
}

function patternCases(): [string, Design][] {
  const heads = [
    ['toony/fox', toony.find((p) => p.id === 'fox')!.design],
    ['toony/husky', toony.find((p) => p.id === 'husky')!.design],
    [`realistic/${realistic[0].id}`, realistic[0].design],
  ] as const
  const out: [string, Design][] = []
  for (const [name, d] of heads) STYLES.forEach((st, i) => out.push([`${name}/${st}`, load(d, savedPuff(st, i))]))
  return out
}

describe('saved hair puffs look, cut and guide as before hair locks', () => {
  const stored: { mesh: Record<string, unknown>; pattern: Record<string, unknown>; strands: Record<string, unknown> } = WRITE
    ? { mesh: {}, pattern: {}, strands: {} }
    : JSON.parse(readFileSync(FILE, 'utf8'))
  const meshes = meshCases()
  const patterns = patternCases()

  it('every saved puff in both base sets keeps its 3D mesh and the head fur it hides', () => {
    for (const [name, design] of meshes) {
      const fp = meshPrint(design)
      if (WRITE) stored.mesh[name] = fp
      else expect(fp, name).toEqual(stored.mesh[name])
    }
  }, 240_000)

  it.each(patterns)('%s keeps its saved design, pattern pieces and guide steps', (name, design) => {
    const fp = patternPrint(design)
    if (WRITE) stored.pattern[name] = fp
    else expect(fp).toEqual(stored.pattern[name])
  }, 180_000)

  it.each(patterns)('%s keeps the Realistic strands of its puff', (name, design) => {
    const fp = strandPrint(design)
    if (WRITE) stored.strands[name] = fp
    else expect(fp).toEqual(stored.strands[name])
  }, 60_000)

  it('covers every case in the stored fingerprints', () => {
    if (WRITE) writeFileSync(FILE, JSON.stringify(stored, null, 1) + '\n')
    expect(Object.keys(stored.mesh).sort()).toEqual(meshes.map((x) => x[0]).sort())
    expect(Object.keys(stored.pattern).sort()).toEqual(patterns.map((x) => x[0]).sort())
    expect(Object.keys(stored.strands).sort()).toEqual(patterns.map((x) => x[0]).sort())
  })
})
