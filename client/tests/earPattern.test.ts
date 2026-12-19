import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { NARROW_PIECE, STRETCH_SNUG, buildPattern, type PatternPiece, type PatternResult } from '../src/pattern/buildPattern'
import { defaultDesign, earSideShape, type Design } from '../src/model/design'
import { buildGuide, type Guide } from '../src/guide/assembly'
import { buildGuidePdf, type GuidePaper } from '../src/guide/guidePdf'
import { buildPrint } from '../src/print/buildPrint'
import { loadStyledPresets } from './presetLoader'

const opts = { seamAllowance: 6.35, quality: 'draft' as const, autoSplit: 0.12 }
const fox = loadStyledPresets('toony').find((p) => p.id === 'fox')!.design
const tip = fox.markings.find((m) => m.type === 'earTips')!
const withFluff = (d: Design): Design => ({ ...d, earFluff: { enabled: true, color: '#fafafa', pile: 60, size: 0.55 } })
const ears = (r: PatternResult) => r.pieces.filter((p) => p.id.startsWith('fur:ear'))
const piece = (r: PatternResult, id: string) => r.pieces.find((p) => p.id === id)!
const labelled = (p: PatternPiece, text: string) => p.labels.some((l) => l.text === text)
const hasPile = (p: PatternPiece, mm: number) => p.info.some((i) => /^Fur:/.test(i) && i.includes(`· ${Math.round(mm)} mm`))

describe('ear pieces with the wrap band', () => {
  it('cut the front from the back fur with the inner ear line drawn on it, and a smaller inner ear', () => {
    const r = buildPattern(fox, opts)
    expect(ears(r).map((p) => p.name)).toEqual(['Ear back', `Ear back · ${tip.name}`, 'Ear front', `Ear front · ${tip.name}`, 'Inner ear'])
    const back = fox.earFur.back ?? fox.fur.pile
    const front = piece(r, 'fur:earFront')
    expect(front.color).toBe(fox.colors.earOuter)
    expect(hasPile(front, back)).toBe(true)
    expect(labelled(front, 'Inner ear line')).toBe(true)
    expect(front.seamAllowance).toBe(6.35)
    // Above the tip marking's start the border is tip fur.
    const frontTip = piece(r, 'fur:earFrontTip')
    expect(frontTip.color).toBe(tip.color)
    expect(frontTip.guides.length).toBeGreaterThan(0)
    const inner = piece(r, 'fur:earInner')
    expect(inner.color).toBe(fox.colors.innerEar)
    expect(hasPile(inner, fox.earFur.inner ?? fox.fur.pile)).toBe(true)
    // Cut on the line and glued or zigzagged on, so no seam allowance; smaller than the front it lies on.
    expect(inner.seamAllowance).toBe(0)
    // ... so nothing of it reaches into the base seam: its base is glued down along the base seam line.
    expect(inner.info.some((i) => i.includes('glue its base down along the front’s base seam line'))).toBe(true)
    expect(inner.info.some((i) => /caught in the seam/.test(i))).toBe(false)
    expect(inner.stats.area).toBeLessThan(0.75 * front.stats.area)
    expect(inner.stats.area).toBeGreaterThan(0.3 * front.stats.area)
    for (const p of ears(r)) {
      expect(p.quantity, p.name).toBe(2)
      expect(p.mirrored, p.name).toBe(true)
      expect(p.stats.maxStretch, p.name).toBeLessThan(0.08)
    }
    expect(r.warnings.filter((w) => /ear/i.test(w))).toEqual([])
  }, 60000)

  it('add the ear fluff with its line on the inner ear, and nothing when it is off', () => {
    const r = buildPattern(withFluff(fox), opts)
    const fluff = piece(r, 'fur:earFluff')
    expect(fluff.name).toBe('Ear fluff')
    expect(fluff.color).toBe('#fafafa')
    expect(hasPile(fluff, 60)).toBe(true)
    expect(fluff.quantity).toBe(2)
    const inner = piece(r, 'fur:earInner')
    expect(labelled(inner, 'Ear fluff line')).toBe(true)
    expect(fluff.stats.area).toBeLessThan(inner.stats.area)
    const off = buildPattern(fox, opts)
    expect(off.pieces.some((p) => p.id.startsWith('fur:earFluff'))).toBe(false)
    expect(off.pieces.some((p) => labelled(p, 'Ear fluff line'))).toBe(false)
  }, 60000)

  it('give left and right pieces when the ears differ, each inner ear from its own ear', () => {
    const d = defaultDesign()
    const small: Design = { ...d, earRight: { ...earSideShape(d.params), earHeight: d.params.earHeight - 35, earWidth: d.params.earWidth - 25 } }
    const r = buildPattern(withFluff(small), opts)
    expect(ears(r).map((p) => p.name)).toEqual([
      'Ear back (left)',
      'Ear front (left)',
      'Inner ear (left)',
      'Ear fluff (left)',
      'Ear back (right)',
      'Ear front (right)',
      'Inner ear (right)',
      'Ear fluff (right)',
    ])
    for (const p of ears(r)) expect(p.quantity).toBe(1)
    expect(piece(r, 'fur:earInnerR').stats.area).toBeLessThan(0.8 * piece(r, 'fur:earInnerL').stats.area)
    // A right ear like the left one gives the same pieces, mirrored.
    const left = { ...fox, markings: fox.markings.map((m) => (m.type === 'earTips' ? { ...m, side: 'left' as const } : m)) }
    const r2 = buildPattern(withFluff(left), opts)
    const L = piece(r2, 'fur:earInnerL').stats.area + (r2.pieces.find((p) => p.id === 'fur:earInnerTipL')?.stats.area ?? 0)
    expect(piece(r2, 'fur:earInnerR').stats.area).toBeCloseTo(L, -1)
    expect(piece(r2, 'fur:earFluffR').stats.area).toBeCloseTo(piece(r2, 'fur:earFluffL').stats.area, -1)
  }, 60000)

  it('keep the old pieces with no wrap, with the fluff line on the whole inner ear', () => {
    const d = { ...withFluff(defaultDesign()), params: { ...defaultDesign().params, earWrap: 0, earWrapTip: 0 } }
    const r = buildPattern(d, opts)
    expect(ears(r).map((p) => p.name)).toEqual(['Ear back', 'Inner ear', 'Ear fluff'])
    expect(piece(r, 'fur:earInner').seamAllowance).toBe(6.35)
    expect(labelled(piece(r, 'fur:earInner'), 'Ear fluff line')).toBe(true)
  }, 60000)

  it('read in order in the guide: tip pieces, inner ear on the front, front to back, ear fluff last', () => {
    const d = withFluff(fox)
    const r = buildPattern(d, opts)
    const step = buildGuide(d, r, 'Test', 'mm').steps.find((s) => s.title === 'Make and attach the ears')!
    const at = (re: RegExp) => step.text.findIndex((t) => re.test(t))
    expect(at(/^Sew each tip piece to the piece below it first \(Ear back · .*Ear front · /)).toBe(0)
    expect(at(/shave the fur inside the inner ear line\. Glue or zigzag the Inner ear inside the line/)).toBe(1)
    expect(at(/^Sew each Ear front to its Ear back along seams? /)).toBe(2)
    expect(at(/^Add the ear fluff last/)).toBe(step.text.length - 1)
    expect(step.parts).toEqual(expect.arrayContaining(['fur:earFront', 'fur:earInner', 'fur:earFluff']))
    // No fluff, no fluff text.
    const plain = buildGuide(fox, buildPattern(fox, opts), 'Test', 'mm').steps.find((s) => s.title === 'Make and attach the ears')!
    expect(plain.text.some((t) => /ear fluff/i.test(t))).toBe(false)
  }, 60000)

  it('list the Ear front, Inner ear and Ear fluff first in the ear step and show the ears from the front', () => {
    const d = withFluff(fox)
    const step = buildGuide(d, buildPattern(d, opts), 'Test', 'mm').steps.find((s) => s.title === 'Make and attach the ears')!
    // The guide shows only the first few pieces beside the picture ("and N more"): one of each kind first.
    expect(step.parts.slice(0, 4)).toEqual(['fur:earFront', 'fur:earInner', 'fur:earFluff', 'fur:earOuter'])
    expect([...step.parts].sort()).toEqual([...ears(buildPattern(d, opts)).map((p) => p.id), 'template:earInsert'].sort())
    expect(step.scene.frontView).toBe(true)
    // Unwrapped ears without fluff (saved designs): the pieces in pattern order and the picture as before.
    const plain: Design = { ...fox, params: { ...fox.params, earWrap: 0, earWrapTip: 0 }, earFluff: { ...fox.earFluff, enabled: false } }
    const r = buildPattern(plain, opts)
    const plainStep = buildGuide(plain, r, 'Test', 'mm').steps.find((s) => s.title === 'Make and attach the ears')!
    expect(plainStep.parts).toEqual([...ears(r).map((p) => p.id), 'template:earInsert'])
    expect(plainStep.scene.frontView).toBeUndefined()
  }, 60000)

  it('show the Ear front, Inner ear and Ear fluff in the ear step\'s YOU NEED list of the guide PDF', async () => {
    // A 1×1 white JPEG standing in for the app's 1200×900 step pictures (the layout reads only the size).
    const JPEG = Uint8Array.from(
      Buffer.from(
        '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
        'base64',
      ),
    )
    const img = { bytes: JPEG, width: 1200, height: 900 }
    // The names the ear step's list shows, and its "and N more", read back from the PDF's pages.
    const listed = async (g: Guide, paper: GuidePaper) => {
      const bytes = await buildGuidePdf(g, { cover: img, steps: g.steps.map(() => img) }, paper)
      const text = Buffer.from(bytes).toString('latin1')
      const pages = [...text.matchAll(/\/FlateDecode >>\nstream\n/g)].map((m) => {
        const start = m.index + m[0].length
        return inflateSync(Buffer.from(bytes.subarray(start, text.indexOf('\nendstream', start)))).toString('latin1')
      })
      const page = pages.find((c) => c.includes('(Make and attach the ears) Tj'))!
      const from = page.indexOf('(Make and attach the ears) Tj')
      const next = page.indexOf('/F2 14 Tf', from)
      const step = page.slice(from, next < 0 ? undefined : next)
      const unescape = (t: string) => t.replace(/\\([0-7]{3}|.)/g, (_, c: string) => (c.length === 3 ? String.fromCharCode(parseInt(c, 8)) : c))
      const names = [...step.matchAll(/\/F2 9 Tf [^(]*\(((?:\\.|[^\\)])*)\) Tj/g)].map((m) => unescape(m[1]))
      const more = Number(/\(and (\d+) more\) Tj/.exec(step)?.[1] ?? 0)
      return { names, more }
    }
    const cat = loadStyledPresets('toony').find((p) => p.id === 'cat')!.design
    const bigTips: Design = withFluff({ ...fox, markings: fox.markings.map((m) => (m.type === 'earTips' ? { ...m, size: 0.6, extent: 1 } : m)) })
    for (const [d, paper] of [
      [bigTips, 'letter'],
      [cat, 'a4'],
    ] as [Design, GuidePaper][]) {
      expect(d.earFluff.enabled).toBe(true)
      const g = buildGuide(d, buildPattern(d, opts), 'Test', 'mm')
      const step = g.steps.find((s) => s.title === 'Make and attach the ears')!
      const { names, more } = await listed(g, paper)
      // The list is cut short (more pieces than fit beside the picture), yet its first rows are these three.
      expect(more).toBeGreaterThan(0)
      expect(names.slice(0, 3)).toEqual(['Ear front', 'Inner ear', 'Ear fluff'])
      expect(names.length + more).toBe(step.parts.length)
    }
  }, 60000)

  it('glue both inner ear patches inside the line with Inner too, sewing only the fur pieces as tip pieces', () => {
    // A big tip marking with Inner too: the inner ear reaches above the marking's start, so it is split.
    const d: Design = { ...fox, markings: fox.markings.map((m) => (m.type === 'earTips' ? { ...m, size: 0.6, extent: 1 } : m)) }
    const r = buildPattern(d, opts)
    const innerTip = ears(r).find((p) => p.id.startsWith('fur:earInnerTip'))!
    expect(innerTip.seamAllowance).toBe(0)
    const step = buildGuide(d, r, 'Test', 'mm').steps.find((s) => s.title === 'Make and attach the ears')!
    expect(step.text[0]).toMatch(/^Sew each tip piece to the piece below it first \(Ear back · .*Ear front · [^)]*\)/)
    expect(step.text[0]).not.toContain('Inner ear')
    expect(step.text[1]).toBe(
      `On each Ear front, shave the fur inside the inner ear line. Glue or zigzag the Inner ear and the ${innerTip.name} inside the line, edges butted, then pull the front’s fur over its edge.`,
    )
    // The tip patch is the top of the inner ear: butted against the Inner ear, nowhere near the base seam.
    const tipText = 'Cut on the line (no seam allowance): glue or zigzag it inside the inner ear line on the Ear front, its lower edge butted against the Inner ear'
    expect(innerTip.info).toContain(tipText)
    expect(innerTip.info.join(' ')).not.toContain('base seam')
    expect(piece(r, 'fur:earInner').info.join(' ')).toContain('glue its base down along the front’s base seam line')
    // The ear fluff line (and its text) goes on the tip patch only where the tuft reaches up into it.
    const fluffText = 'Sew the Ear fluff onto this piece along the ear fluff line'
    const low = buildPattern({ ...d, earFluff: { enabled: true, color: '#ffffff', pile: 40, size: 0.3 } }, opts)
    expect(piece(low, 'fur:earInner').info).toContain(fluffText)
    expect(piece(low, 'fur:earInner').guides.length).toBeGreaterThan(0)
    expect(piece(low, innerTip.id).info).not.toContain(fluffText)
    expect(piece(low, innerTip.id).guides).toEqual([])
    const tall = buildPattern({ ...d, earFluff: { enabled: true, color: '#ffffff', pile: 40, size: 1 } }, opts)
    expect(piece(tall, innerTip.id).info).toContain(fluffText)
    expect(piece(tall, innerTip.id).guides.length).toBeGreaterThan(0)
  }, 60000)
})

describe('printed ears and the ear insert', () => {
  it('stay the same with the wrap band and the ear fluff', () => {
    const plain: Design = { ...fox, params: { ...fox.params, earWrap: 0, earWrapTip: 0 }, earFluff: { ...fox.earFluff, enabled: false } }
    const full = withFluff({ ...fox, params: { ...fox.params, earWrap: 14, earWrapTip: 30 } })
    const settings = { wall: 2.4, bed: [220, 220, 250] as [number, number, number], split: true, resolution: 'draft' as const, inset: 0, includeEars: true, includeEyes: false }
    const printed = (d: Design) => buildPrint({ ...d, features: { ...d.features, baseType: 'printed' } }, settings).parts.filter((p) => p.kind === 'ear')
    const a = printed(plain)
    expect(a.length).toBe(2)
    expect(JSON.stringify(printed(full))).toBe(JSON.stringify(a))
    const inserts = (d: Design) =>
      JSON.stringify(
        buildPattern({ ...d, features: { ...d.features, baseType: 'printed' } }, opts)
          .pieces.filter((p) => p.name.startsWith('Ear insert'))
          .map((p) => [p.name, p.quantity, p.outline]),
      )
    expect(inserts(plain)).toContain('Ear insert')
    expect(inserts(full)).toBe(inserts(plain))
  }, 30000)
})

/** Width of the widest circle inside a piece's outline (mm), by a grid search. */
function widest(o: [number, number][]): number {
  const xs = o.map((p) => p[0])
  const ys = o.map((p) => p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  let best = 0
  for (let i = 0; i <= 40; i++) {
    for (let j = 0; j <= 40; j++) {
      const x = x0 + ((x1 - x0) * i) / 40
      const y = y0 + ((y1 - y0) * j) / 40
      let inside = false
      let d = Infinity
      for (let a = 0, b = o.length - 1; a < o.length; b = a++) {
        const [ax, ay] = o[b]
        const [bx, by] = o[a]
        if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside
        const [dx, dy] = [bx - ax, by - ay]
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
        d = Math.min(d, Math.hypot(x - ax - t * dx, y - ay - t * dy))
      }
      if (inside) best = Math.max(best, d)
    }
  }
  return 2 * best
}

describe('ear pieces on every preset with the band and the ear fluff', () => {
  it('are wide enough to sew, need no more stretch than before and bring no warnings', () => {
    for (const { id, design: preset } of loadStyledPresets('toony')) {
      // The presets' band (the raccoon has none by default, so it is put on here).
      const design = { ...preset, params: { ...preset.params, earWrap: 10, earWrapTip: 20 } }
      const r = buildPattern(withFluff(design), opts)
      const before = buildPattern({ ...design, params: { ...design.params, earWrap: 0, earWrapTip: 0 } }, opts)
      expect(r.warnings.filter((w) => /ear/i.test(w)), id).toEqual([])
      for (const p of ears(r)) {
        expect(widest(p.outline), `${id} ${p.name}`).toBeGreaterThan(NARROW_PIECE)
        expect(p.stats.maxStretch, `${id} ${p.name}`).toBeLessThan(STRETCH_SNUG)
      }
      // The Ear front is the old front outline (below any tip piece): no more stretch than the old Inner ear.
      const front = ears(r).find((p) => p.name === 'Ear front')!
      const oldFront = ears(before).find((p) => p.name === 'Inner ear')!
      expect(front.stats.maxStretch, id).toBeLessThan(oldFront.stats.maxStretch + 0.01)
    }
  }, 240000)
})
