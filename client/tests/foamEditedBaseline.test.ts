import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Design, FoamLayout, SeamEdit } from '../src/model/design'
import { designHead } from '../src/model/designHead'
import { buildRegions, type Region } from '../src/model/regions'
import { buildPattern } from '../src/pattern/buildPattern'
import { buildGuide } from '../src/guide/assembly'
import { loadStyledPresets } from './presetLoader'

/**
 * A foam base whose seams were edited but that has no darts must keep cutting exactly as it did before darts
 * existed: the foam and fur pieces on the head, every pattern piece, the seams with their bevels, the warnings and
 * the guide steps. A few edited layouts (a drawn seam across the cheek, a moved built-in seam, a hidden seam with a
 * drawn one, with and without a moving jaw) are checked against fingerprints taken from the code before darts.
 *
 * To take them again (only ever from that code):
 *   FOAM_EDITED_WRITE=1 npx vitest run tests/foamEditedBaseline.test.ts
 */
const FILE = new URL('./foamEditedBaseline.json', import.meta.url)
const WRITE = !!process.env.FOAM_EDITED_WRITE
const draft = { seamAllowance: 6.35, quality: 'draft' } as const

const edit = (e: Partial<SeamEdit>): SeamEdit => ({
  hidden: false,
  offsets: [],
  start: null,
  end: null,
  startOffset: null,
  endOffset: null,
  ...e,
})

/** A seam across the cheek, from below the eye to behind the jaw (the contact sheets' edit). */
const cheekSeam: FoamLayout = {
  edits: {},
  seams: [
    {
      id: 'fs1',
      points: [
        [0.9, 0.5],
        [0.9, 0.6],
      ],
      closed: false,
      mirror: true,
      start: { seam: 'eyeLine', t: 0.45 },
      end: { seam: 'jawBack', t: 0.75 },
    },
  ],
  darts: [],
}

/** The side seam's middle moved back and down. */
const movedSide: FoamLayout = {
  edits: {
    side: edit({
      offsets: [
        [0, 0],
        [0.06, 0.015],
        [0, 0],
      ],
    }),
  },
  seams: [],
  darts: [],
}

/** The muzzle back seam hidden, and a seam drawn from the eye line down to the mouth. */
const hiddenAndDrawn: FoamLayout = {
  edits: { muzzleBack: edit({ hidden: true }) },
  seams: [
    {
      id: 'fs2',
      points: [
        [0.5, 0.45],
        [0.55, 0.52],
        [0.5, 0.6],
      ],
      closed: false,
      mirror: true,
      start: { seam: 'eyeLine', t: 0.7 },
      end: { seam: 'mouth', t: 0.5 },
    },
  ],
  darts: [],
}

function designs(): { name: string; design: Design }[] {
  const pick = (style: 'toony' | 'realistic', id: string) => loadStyledPresets(style, 'classic').find((p) => p.id === id)!.design
  const cases: [string, 'toony' | 'realistic', string, FoamLayout][] = [
    ['cheek', 'toony', 'raccoon', cheekSeam],
    ['side', 'toony', 'fox', movedSide],
    ['hidden', 'realistic', 'husky', hiddenAndDrawn],
  ]
  const out: { name: string; design: Design }[] = []
  for (const [what, style, id, layout] of cases)
    for (const movingJaw of [false, true]) {
      const design = structuredClone(pick(style, id))
      design.features = { ...design.features, baseType: 'foam', movingJaw }
      design.foamLayout = structuredClone(layout)
      out.push({ name: `${style}/${id}/${what}${movingJaw ? '+jaw' : ''}`, design })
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
const fine = (_k: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v)

/** Number the design's load-time ids in order of appearance, so the fingerprints do not change between runs. */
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
  return list.map((r) => n(`${r.id}|${r.name}|${r.panelId}|${r.side}|${r.color}|${r.lowerJaw ? 'jaw' : ''}|`) + hash(JSON.stringify(r.geom, fine)))
}

function fingerprint(design: Design): Record<string, unknown> {
  const n = idNamer(design)
  const regions = buildRegions(designHead(design), design)
  const r = buildPattern(design, draft)
  return {
    foam: regionPrint(regions.foam, n),
    fur: regionPrint(regions.fur, n),
    pieces: r.pieces.map((p) => `${n(p.id)}|${p.name}|` + hash(n(JSON.stringify({ ...p, id: undefined }, num)))),
    seams: hash(n(JSON.stringify(r.seams, num))),
    bevels: r.seams.filter((s) => s.bevel).map((s) => n(JSON.stringify(s, num))),
    warnings: r.warnings.map(n),
    jawFoam: (r.jawFoam ?? []).map(n),
    guide: buildGuide(design, r, design.name).steps.map((s) => `${s.title}|${hash(n(JSON.stringify(s.text)))}|${n(s.parts.join(','))}`),
  }
}

describe('a foam base with edited seams and no darts cuts as it did before darts', () => {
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
