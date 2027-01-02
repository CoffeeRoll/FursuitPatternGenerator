import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sanitizeDesign, type Design } from '../src/model/design'
import { buildPattern } from '../src/pattern/buildPattern'
import { buildGuide } from '../src/guide/assembly'
import { loadStyledPresets } from './presetLoader'

/**
 * The Seams view only shows the fur pattern: it changes no design data, so every preset in both base
 * sets, as it ships and with the fur neck, hair puff and cheek fluff on, keeps the same saved design,
 * the same pattern pieces (outlines, holes, notches, labels, lines, notes, stretch) and the same guide
 * steps as before the Seams view was reworked.
 *
 * The fingerprints in seamsBaseline.json were taken from the code before that change. To take them
 * again (only ever from that code):
 *   SEAMS_BASELINE_WRITE=1 npx vitest run tests/seamsBaseline.test.ts
 * Since then only these have been retaken: the saved-design hashes, when the wearer's eye spacing was
 * added (a new fit setting every saved design now holds), and the fur neck pieces with their seams, when
 * the mannequin they drape over became an egg head with new shoulders. Every other piece, warning and
 * guide step is still as before the Seams view was reworked.
 */
const FILE = new URL('./seamsBaseline.json', import.meta.url)
const WRITE = !!process.env.SEAMS_BASELINE_WRITE
const draft = { seamAllowance: 6.35, quality: 'draft' } as const

/** The design with the fur neck, hair puff and cheek fluff turned on. */
function dressed(d: Design): Design {
  const out = structuredClone(d)
  out.skirt = { ...out.skirt, enabled: true }
  out.hair = { ...out.hair, enabled: true }
  out.cheekFluff = { ...out.cheekFluff, enabled: true }
  return out
}

function designs(): { name: string; design: Design }[] {
  const out: { name: string; design: Design }[] = []
  for (const style of ['toony', 'realistic'] as const)
    for (const p of loadStyledPresets(style, 'classic')) {
      out.push({ name: `${style}/${p.id}`, design: p.design })
      out.push({ name: `${style}/${p.id}+neck+hair+cheeks`, design: dressed(p.design) })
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
const rounded = (a: ArrayLike<number>, k: number) => Array.from(a, (x) => Math.round(x * k)).join(',')

/**
 * Markings and other design items get ids made from the time they were loaded: number them in the
 * order they appear in the design instead, so the fingerprints do not change from run to run.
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

function fingerprint(design: Design): Record<string, unknown> {
  const n = idNamer(design)
  // What a saved design (browser storage or an exported file) holds after loading.
  const saved = hash(n(JSON.stringify(sanitizeDesign(structuredClone(design)), num)))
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
  const guide = buildGuide(design, r, design.name).steps.map((s) => ({
    title: s.title,
    text: hash(n(JSON.stringify(s.text))),
    parts: n(s.parts.join(',')),
  }))
  return { saved, pieces, seams, warnings: r.warnings.map(n), guide }
}

describe('the pattern, guide and saved designs are unchanged by the Seams view', () => {
  const all = designs()
  const stored: Record<string, unknown> = WRITE ? {} : JSON.parse(readFileSync(FILE, 'utf8'))

  it.each(all.map((x) => [x.name, x.design] as const))('%s gives the pattern from before', (name, design) => {
    const fp = fingerprint(design)
    if (WRITE) stored[name] = fp
    else expect(fp).toEqual(stored[name])
  }, 120_000)

  it('cover every design in the stored fingerprints', () => {
    if (WRITE) writeFileSync(FILE, JSON.stringify(stored, null, 1) + '\n')
    expect(Object.keys(stored).sort()).toEqual(all.map((x) => x.name).sort())
  })
})
