import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Design } from '../src/model/design'
import { designHead } from '../src/model/designHead'
import { buildRegions, type Region } from '../src/model/regions'
import { buildPattern } from '../src/pattern/buildPattern'
import { buildGuide } from '../src/guide/assembly'
import { buildPrint, type PrintSettingsLike } from '../src/print/buildPrint'
import { loadStyledPresets } from './presetLoader'

/**
 * The foam base has a seam layout of its own (Seams › Foam seams). A design that has never had its foam seams
 * edited (every saved design and every preset) must keep exactly the output it had before: the foam and fur
 * pieces on the head, the pattern pieces (outlines, holes, notches, labels, bevels, lines, notes, stretch), the
 * seams and their bevels, the guide steps and the printed parts. Every preset in both base sets is checked on a
 * foam base, with and without a moving jaw.
 *
 * The fingerprints in foamBaseline.json were taken from the code before the foam layout existed. To take them
 * again (only ever from that code):
 *   FOAM_BASELINE_WRITE=1 npx vitest run tests/foamBaseline.test.ts
 */
const FILE = new URL('./foamBaseline.json', import.meta.url)
const WRITE = !!process.env.FOAM_BASELINE_WRITE
const draft = { seamAllowance: 6.35, quality: 'draft' } as const
const PRINT: PrintSettingsLike = { wall: 2.4, bed: [220, 220, 250], split: true, resolution: 'draft', inset: 0, includeEars: true, includeEyes: true, jawHinge: 'bolt' }

function designs(): { name: string; design: Design }[] {
  const out: { name: string; design: Design }[] = []
  for (const style of ['toony', 'realistic'] as const)
    for (const p of loadStyledPresets(style, 'classic'))
      for (const movingJaw of [false, true]) {
        const design = structuredClone(p.design)
        design.features = { ...design.features, baseType: 'foam', movingJaw }
        out.push({ name: `${style}/${p.id}${movingJaw ? '+jaw' : ''}`, design })
      }
  return out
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
/** The pieces on the head in (u, v): far finer than any visible change. */
const fine = (_k: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)
const rounded = (a: ArrayLike<number>, k: number) => Array.from(a, (x) => Math.round(x * k)).join(',')

/**
 * Markings and other design items get ids made from the time they were loaded: number them in the order they
 * appear in the design instead, so the fingerprints do not change from run to run.
 */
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

function regionPrint(list: Region[], n: (s: string) => string): string[] {
  return list.map((r) =>
    n(`${r.id}|${r.name}|${r.panelId}|${r.side}|${r.color}|${r.lowerJaw ? 'jaw' : ''}|${r.marking?.id ?? ''}|${r.fill?.id ?? ''}|`) +
    hash(JSON.stringify(r.geom, fine)),
  )
}

function fingerprint(design: Design): Record<string, unknown> {
  const n = idNamer(design)
  const regions = buildRegions(designHead(design), design)
  const r = buildPattern(design, draft)
  const pieces = r.pieces.map((p) => {
    const shape = r.shapes?.find((s) => s.id === p.id)
    return {
      id: n(p.id),
      name: p.name,
      piece: hash(n(JSON.stringify({ ...p, id: undefined }, num))),
      shape: shape ? hash(rounded(shape.positions, 1e2) + '|' + Array.from(shape.indices ?? []).join(',')) : null,
    }
  })
  const seams = hash(n(JSON.stringify(r.seams, num)))
  const bevels = r.seams.filter((s) => s.bevel).map((s) => n(JSON.stringify(s, num)))
  const guide = buildGuide(design, r, design.name).steps.map((s) => ({
    title: s.title,
    text: hash(n(JSON.stringify(s.text))),
    parts: n(s.parts.join(',')),
  }))
  const print = buildPrint(design, PRINT)
  const parts = print.parts.map((p) => ({
    id: p.id,
    name: p.name,
    kind: p.kind,
    mesh: hash(rounded(p.positions, 1e2) + '|' + rounded(p.printPositions, 1e2) + '|' + Array.from(p.indices).join(',')),
    size: p.size.map((x) => Math.round(x * 100) / 100),
    volume: Math.round(p.volume),
    watertight: p.watertight,
    fits: p.fits,
    note: p.note,
  }))
  return {
    foam: regionPrint(regions.foam, n),
    fur: regionPrint(regions.fur, n),
    pieces,
    seams,
    bevels,
    warnings: r.warnings.map(n),
    guide,
    print: { parts, warnings: print.warnings },
  }
}

describe('a foam base whose seams were never edited gives the output from before the foam layout', () => {
  const all = designs()
  const stored: Record<string, unknown> = WRITE ? {} : JSON.parse(readFileSync(FILE, 'utf8'))

  it.each(all.map((x) => [x.name, x.design] as const))('%s', (name, design) => {
    const fp = fingerprint(design)
    if (WRITE) stored[name] = fp
    else expect(fp).toEqual(stored[name])
  }, 180_000)

  it('covers every design in the stored fingerprints', () => {
    if (WRITE) writeFileSync(FILE, JSON.stringify(stored, null, 1) + '\n')
    expect(Object.keys(stored).sort()).toEqual(all.map((x) => x.name).sort())
  })
})
