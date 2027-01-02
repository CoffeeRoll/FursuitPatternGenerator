import { readFileSync, writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { defaultDesign, earSideShape, sanitizeDesign, type Design } from '../src/model/design'
import { designHead } from '../src/model/designHead'
import { EAR_STYLES, applyEarStyle } from '../src/model/earStyles'
import { buildPattern } from '../src/pattern/buildPattern'
import { buildGuide } from '../src/guide/assembly'
import { buildEarParts } from '../src/render/featureGeometry'
import { loadStyledPresets } from './presetLoader'

/**
 * Ears with no wrap band and no ear fluff are exactly the ears from before those settings existed:
 * the same 3D parts, the same ear pattern pieces (and their 3D shapes for the guide pictures) and
 * the same guide step, for every preset in both base sets and for a few extra ear shapes.
 *
 * The fingerprints in earBaseline.json were taken from the code before the wrap band and the ear
 * fluff were added. To take them again (only ever from that code):
 *   EAR_BASELINE_WRITE=1 npx vitest run tests/earBaseline.test.ts
 */
const FILE = new URL('./earBaseline.json', import.meta.url)
const WRITE = !!process.env.EAR_BASELINE_WRITE
const draft = { seamAllowance: 6.35, quality: 'draft' } as const

/** The design with no wrap band and no ear fluff. */
function plain(d: Design): Design {
  const out = structuredClone(d)
  Object.assign(out.params, { earWrap: 0, earWrapTip: 0 })
  const fluff = (out as { earFluff?: { enabled: boolean } }).earFluff
  if (fluff) fluff.enabled = false
  return out
}

function designs(): { name: string; design: Design }[] {
  const out: { name: string; design: Design }[] = []
  for (const style of ['toony', 'realistic'] as const)
    for (const p of loadStyledPresets(style, 'classic')) out.push({ name: `${style}/${p.id}`, design: p.design })
  for (const s of EAR_STYLES) out.push({ name: `style/${s.id}`, design: applyEarStyle(defaultDesign(), s) })
  // A fox whose tips go onto the inner ear too, and on the left ear only.
  const fox = loadStyledPresets('toony', 'classic').find((p) => p.id === 'fox')!.design
  const inner = structuredClone(fox)
  for (const m of inner.markings) if (m.type === 'earTips') m.extent = 0.7
  out.push({ name: 'extra/fox-inner-tips', design: inner })
  const oneSide = structuredClone(inner)
  for (const m of oneSide.markings) if (m.type === 'earTips') m.side = 'left'
  out.push({ name: 'extra/fox-left-tip', design: oneSide })
  // Different left and right ears.
  const d = defaultDesign()
  out.push({
    name: 'extra/asymmetric',
    design: {
      ...d,
      params: { ...d.params, earTipLean: 0.3, earNotch: 0.5 },
      earRight: { ...earSideShape(d.params), earHeight: d.params.earHeight - 35, earTiltOut: 60, earInnerCurve: -0.3 },
    },
  })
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

const rounded = (a: ArrayLike<number>, k: number) => Array.from(a, (x) => Math.round(x * k)).join(',')

function fingerprint(design: Design, strip = true): Record<string, unknown> {
  const d = strip ? plain(design) : design
  const model = designHead(d)
  const parts: Record<string, unknown> = {}
  for (const side of ['left', 'right'] as const)
    parts[side] = buildEarParts(model, d, side).map((p) => ({
      role: p.role,
      color: p.color,
      pile: p.pile,
      vertices: p.mesh.positions.length / 3,
      mesh: hash(
        [
          rounded(p.mesh.positions, 1e3),
          rounded(p.mesh.normals, 1e4),
          rounded(p.mesh.uvs, 1e4),
          rounded(p.mesh.flow ?? [], 1e4),
          Array.from(p.mesh.indices).join(','),
        ].join('|'),
      ),
    }))
  const r = buildPattern(d, draft)
  const ears = r.pieces.filter((p) => /\bears?\b/i.test(p.name))
  // Seam letters depend on how many seams the rest of the head has: keep only which ear pieces share one.
  const letters = new Map<string, string>()
  const letter = (t: string) => {
    if (!/^[A-Z]{1,2}\d*$/.test(t)) return t
    if (!letters.has(t)) letters.set(t, `#${letters.size}`)
    return letters.get(t)!
  }
  const num = (_k: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)
  const pieces = ears.map((p) => {
    const shape = r.shapes?.find((s) => s.id === p.id)
    return {
      name: p.name,
      group: p.group,
      material: p.material,
      color: p.color,
      colorName: p.colorName,
      quantity: p.quantity,
      mirrored: p.mirrored,
      outline: hash(JSON.stringify(p.outline, num)),
      holes: hash(JSON.stringify(p.holes, num)),
      notches: hash(JSON.stringify(p.notches, num)),
      labels: hash(JSON.stringify(p.labels.map((l) => ({ ...l, text: letter(l.text) })), num)),
      arrow: hash(JSON.stringify(p.arrow, num)),
      guides: hash(JSON.stringify(p.guides, num)),
      info: p.info.map(letter),
      stats: JSON.parse(JSON.stringify(p.stats, num)),
      shape: shape ? hash(rounded(shape.positions, 1e2) + '|' + Array.from(shape.indices ?? []).join(',')) : null,
    }
  })
  const ids = new Map(ears.map((p) => [p.id, p.name]))
  const guide = buildGuide(d, r, 'Ears')
  const steps = guide.steps
    .filter((s) => /\bears?\b/i.test(s.title))
    .map((s) => ({
      title: s.title,
      text: s.text.map((t) => t.replace(/\b[A-Z]{1,2}\d*\b/g, (m) => (letters.has(m) ? letters.get(m)! : m))),
      parts: s.parts.map((id) => ids.get(id) ?? id),
    }))
  return { parts, pieces, steps }
}

describe('ears with no wrap and no ear fluff', () => {
  const all = designs()
  const stored: Record<string, unknown> = WRITE ? {} : JSON.parse(readFileSync(FILE, 'utf8'))

  it.each(all.map((x) => [x.name, x.design] as const))('%s are the ears from before', (name, design) => {
    const fp = fingerprint(design)
    if (WRITE) stored[name] = fp
    else expect(fp).toEqual(stored[name])
  }, 120_000)

  it('cover every design in the stored fingerprints', () => {
    if (WRITE) writeFileSync(FILE, JSON.stringify(stored, null, 1) + '\n')
    expect(Object.keys(stored).sort()).toEqual(all.map((x) => x.name).sort())
  })
})

describe.skipIf(WRITE)('version-2 files saved before the wrap band', () => {
  // Real exports (as the app saves a design file) made by the code before the wrap band and the ear fluff
  // existed: the fox with its ear tips on the left ear only, and a design with different left and right ears.
  const stored: Record<string, unknown> = JSON.parse(readFileSync(FILE, 'utf8'))
  it.each([
    ['v2-fox-left-tip.fursuit.json', 'extra/fox-left-tip'],
    ['v2-different-ears.fursuit.json', 'extra/asymmetric'],
  ])('%s loads with no wrap band and no ear fluff, and gives the ears from before', (file, name) => {
    const raw = JSON.parse(readFileSync(new URL(`./fixtures/${file}`, import.meta.url), 'utf8'))
    expect(raw.version).toBe(2)
    expect('earWrap' in raw.params || 'earFluff' in raw).toBe(false)
    const d = sanitizeDesign(raw)
    expect([d.params.earWrap, d.params.earWrapTip]).toEqual([0, 0])
    expect(d.earFluff.enabled).toBe(false)
    // As loaded, without taking anything off: the same ear parts, ear pieces and guide step as before.
    expect(fingerprint(d, false)).toEqual(stored[name])
  }, 120_000)
})
