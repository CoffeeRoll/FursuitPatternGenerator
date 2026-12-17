import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { buildPattern, type PatternResult } from '../src/pattern/buildPattern'
import { defaultDesign, type Design } from '../src/model/design'
import { buildGuide, joinOrder, pieceKind } from '../src/guide/assembly'
import { buildGuidePdf, guidePaper } from '../src/guide/guidePdf'
import { boundaryEdges } from '../src/guide/renderSteps'
import { PdfDocument } from '../src/printout/pdfDocument'

const latin1 = (b: Uint8Array) => Buffer.from(b).toString('latin1')

function contentStreams(bytes: Uint8Array): string[] {
  const text = latin1(bytes)
  const out: string[] = []
  const re = /\/FlateDecode >>\nstream\n/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const start = m.index + m[0].length
    const end = text.indexOf('\nendstream', start)
    out.push(inflateSync(Buffer.from(bytes.subarray(start, end))).toString('latin1'))
  }
  return out
}

const cache = new Map<string, { design: Design; result: PatternResult }>()
function pattern(name: string, edit: (d: Design) => void = () => {}) {
  const hit = cache.get(name)
  if (hit) return hit
  const design = defaultDesign()
  edit(design)
  const result = buildPattern(design, { seamAllowance: 6.35, quality: 'draft' })
  const out = { design, result }
  cache.set(name, out)
  return out
}

const full = (d: Design) => {
  d.features.movingJaw = true
  d.features.teeth = 'fangs'
  d.hair.enabled = true
  d.skirt.enabled = true
}

describe('pattern shapes for the guide', () => {
  it('gives every sewn head, ear, hair and neck piece a 3D shape with matching id', () => {
    const { result } = pattern('full', full)
    const ids = new Set(result.pieces.map((p) => p.id))
    const shapes = result.shapes ?? []
    expect(shapes.length).toBeGreaterThan(10)
    for (const s of shapes) {
      expect(ids.has(s.id)).toBe(true)
      expect(s.positions.length % 3).toBe(0)
      expect(s.indices.length % 3).toBe(0)
      expect(Math.max(...s.indices)).toBeLessThan(s.positions.length / 3)
      expect(s.mirror).toBe(result.pieces.find((p) => p.id === s.id)!.mirrored)
    }
    for (const p of result.pieces.filter((p) => ['coat', 'foam', 'ear', 'neck', 'hair'].includes(pieceKind(p)))) {
      expect(shapes.some((s) => s.id === p.id), p.id).toBe(true)
    }
  })

  it('names the pieces on both sides of each seam', () => {
    const { result } = pattern('full', full)
    const ids = new Set(result.pieces.map((p) => p.id))
    for (const s of result.seams) {
      expect(s.ids).toBeDefined()
      for (const id of s.ids!) expect(ids.has(id), id).toBe(true)
    }
  })

  it('places the ears above the head', () => {
    const { result } = pattern('default')
    const ear = result.shapes!.find((s) => s.id.startsWith('fur:earOuter'))!
    const head = result.shapes!.find((s) => /^fur:muzzleTop/.test(s.id))!
    const maxY = (p: Float32Array) => Math.max(...p.filter((_, i) => i % 3 === 1))
    expect(maxY(ear.positions)).toBeGreaterThan(maxY(head.positions) + 40)
  })
})

describe('join order', () => {
  const units = ['a', 'b', 'c', 'd', 'e'].map((id, i) => ({ id, name: id, area: 10 - i }))
  const seam = (a: string, b: string, length: number) => ({ group: 'fur' as const, label: 'A', a, b, ids: [a, b] as [string, string], length })

  it('adds the piece sharing the longest seam next and keeps loose pieces for last', () => {
    const seams = [seam('a', 'b', 10), seam('a', 'c', 50), seam('c', 'd', 20)]
    const order = joinOrder(units, seams, 'a', 5).flat()
    expect(order).toEqual(['a', 'c', 'd', 'b', 'e'])
  })

  it('groups pieces into at most the steps asked for', () => {
    const seams = [seam('a', 'b', 10), seam('b', 'c', 10), seam('c', 'd', 10), seam('d', 'e', 10)]
    const groups = joinOrder(units, seams, 'a', 2)
    expect(groups.length).toBeLessThanOrEqual(2)
    expect(groups.flat().sort()).toEqual(['a', 'b', 'c', 'd', 'e'])
  })
})

describe('buildGuide', () => {
  it('builds the foam base, then sews the coat, then glues it on like a mask', () => {
    const { design, result } = pattern('full', full)
    const g = buildGuide(design, result, 'Test', 'mm')
    const titles = g.steps.map((s) => s.title)
    const at = (t: string) => titles.findIndex((x) => x.startsWith(t))
    expect(at('Start the foam base')).toBe(0)
    expect(at('Build the moving jaw')).toBeGreaterThan(0)
    expect(at('Put in the eyes')).toBeLessThan(at('Start the fur coat'))
    expect(at('Add the hair')).toBeGreaterThan(at('Start the fur coat'))
    expect(at('Glue the coat onto the base')).toBeGreaterThan(at('Add the hair'))
    expect(at('Make and attach the ears')).toBeGreaterThan(at('Glue the coat onto the base'))
    expect(at('Sew on the neck')).toBeGreaterThan(0)
    expect(at('Finish the mouth')).toBeGreaterThan(0)
    expect(titles[titles.length - 1]).toBe('Nose and finishing')

    // Every foam and coat piece is added exactly once.
    const fresh = g.steps.flatMap((s) => s.scene.fresh)
    for (const p of result.pieces.filter((p) => p.group === 'foam')) expect(fresh.filter((id) => id === p.id).length, p.id).toBe(1)
    // The coat is shown twice as fresh: once sewn, once glued on.
    for (const p of result.pieces.filter((p) => pieceKind(p) === 'coat')) expect(fresh.filter((id) => id === p.id).length, p.id).toBe(2)
    // Pictures only show pieces that exist; steps name seam letters from the pattern.
    const ids = new Set(result.pieces.map((p) => p.id))
    for (const s of g.steps) for (const id of [...s.scene.done, ...s.scene.fresh, ...s.parts]) expect(ids.has(id), id).toBe(true)
    expect(g.steps.some((s) => /seams? [A-Z]/.test(s.text.join(' ')))).toBe(true)
  })

  it('starts a printed base with the print and lists no foam', () => {
    const { design, result } = pattern('printed', (d) => {
      d.features.baseType = 'printed'
    })
    const g = buildGuide(design, result, 'Test', 'in')
    expect(g.steps[0].title).toBe('Print and join the base')
    expect(g.steps[0].scene.base).toBe(true)
    expect(g.cut.some((c) => c.title === 'Foam')).toBe(false)
    expect(g.materials.some((m) => /3D printed/.test(m.what))).toBe(true)
    expect(g.materials.some((m) => /foam 1/i.test(m.what))).toBe(false)
    expect(g.materials.find((m) => m.what.startsWith('Fur'))!.amount).toMatch(/60" wide/)
  })

  it('fits a printed moving jaw after the print and glues its fur so it still opens', () => {
    const { design, result } = pattern('printedJaw', (d) => {
      d.features.baseType = 'printed'
      d.features.movingJaw = true
      d.features.eyeStyle = 'followMe'
    })
    const g = buildGuide(design, result, 'Test', 'mm')
    expect(g.steps[1].title).toBe('Fit the moving jaw')
    expect(g.steps[1].scene.freshJaw).toBe(true)
    expect(g.steps[1].text.join(' ')).toMatch(/do not glue it/i)
    expect(g.steps[1].text.join(' ')).toMatch(/M5 button-head bolt/)
    expect(buildGuide(design, result, 'Test', 'mm', { jawHinge: 'bolt', boltLength: 25 }).steps[1].text.join(' ')).toMatch(/M5 × 25 mm/)
    const pins = buildGuide(design, result, 'Test', 'mm', { jawHinge: 'pins' }).steps[1].text.join(' ')
    expect(pins).toMatch(/printed hinge pin/)
    expect(pins).not.toMatch(/M5/)
    expect(g.steps[2].title).toBe('Put in the eyes')
    expect(g.steps[2].text.join(' ')).toMatch(/Follow-me/)
    const glue = g.steps.find((s) => s.title === 'Glue the coat onto the base')!
    expect(glue.text.join(' ')).toMatch(/lower jaw only/)
  })

  it('lists every piece once in the cutting checklist and estimates sensible amounts', () => {
    const { design, result } = pattern('default')
    const g = buildGuide(design, result, 'Test', 'mm')
    const listed = g.cut.flatMap((c) => c.pieces.map((p) => p.id)).sort()
    expect(listed).toEqual(result.pieces.map((p) => p.id).sort())
    const foam = g.materials.find((m) => /Upholstery foam/.test(m.what))!
    const cm2 = Number(/about (\d+) cm²/.exec(foam.amount)![1])
    // A head's foam is a sheet of a few thousand square centimetres.
    expect(cm2).toBeGreaterThan(1000)
    expect(cm2).toBeLessThan(10000)
  })
})

describe('guide PDF', () => {
  // A 1×1 white JPEG.
  const JPEG = Uint8Array.from(
    Buffer.from(
      '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
      'base64',
    ),
  )
  const img = { bytes: JPEG, width: 1, height: 1 }

  it('writes JPEG images as DCT XObjects every page can draw', async () => {
    const doc = new PdfDocument()
    const name = doc.addImage(img)
    doc.addPage(200, 200).image(name, 10, 10, 50, 50)
    doc.addPage(200, 200)
    const bytes = await doc.toBytes()
    const text = latin1(bytes)
    expect(name).toBe('Im0')
    expect(text).toContain('/Subtype /Image /Width 1 /Height 1 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode')
    expect(text.match(/\/XObject << \/Im0 \d+ 0 R >>/g)?.length).toBe(2)
    expect(contentStreams(bytes)[0]).toContain('/Im0 Do')
    // Cross-reference offsets point at their objects.
    const xref = text.slice(text.lastIndexOf('xref'))
    const offsets = [...xref.matchAll(/^(\d{10}) 00000 n/gm)].map((m) => Number(m[1]))
    offsets.forEach((o, i) => expect(text.startsWith(`${i + 1} 0 obj`, o)).toBe(true))
  })

  it('lays out the cover, materials, checklist and every step', async () => {
    const { design, result } = pattern('full', full)
    const g = buildGuide(design, result, 'Guide test', 'mm')
    const bytes = await buildGuidePdf(g, { cover: img, steps: g.steps.map(() => img) }, 'a4')
    const text = latin1(bytes)
    const pages = Number(/\/Count (\d+)/.exec(text)![1])
    expect(pages).toBeGreaterThan(4)
    // Two steps to a page, give or take.
    expect(pages).toBeLessThan(5 + g.steps.length)
    expect(text).toContain('/MediaBox [0 0 595.28 841.89]')
    const all = contentStreams(bytes).join('\n')
    for (const s of g.steps) expect(all).toContain(`(${s.title.replace(/[()\\]/g, (c) => `\\${c}`)})`)
    expect(all).toContain('(Cutting checklist)')
    expect(all).toContain(`(1 / ${pages})`)
    expect((all.match(/\/Im\d+ Do/g) ?? []).length).toBe(g.steps.length + 1)
  })

  it('prints on A4 for ISO paper and Letter otherwise', () => {
    expect(guidePaper('a4')).toBe('a4')
    expect(guidePaper('a0')).toBe('a4')
    expect(guidePaper('letter')).toBe('letter')
    expect(guidePaper('plotter36')).toBe('letter')
  })
})

describe('step pictures', () => {
  it('outlines a piece along the edges only one triangle uses', () => {
    // Two triangles making a square: four outline edges, not the shared diagonal.
    const pos = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0])
    const n = new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1])
    const out: number[] = []
    boundaryEdges(pos, n, new Uint32Array([0, 1, 2, 0, 2, 3]), 0.5, out)
    expect(out.length).toBe(4 * 2 * 3)
    for (let i = 2; i < out.length; i += 3) expect(out[i]).toBe(0.5)
  })
})
