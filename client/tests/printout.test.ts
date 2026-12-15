import { inflateSync } from 'node:zlib'
import { Clipper, FillRule } from '@countertype/clipper2-ts'
import { describe, expect, it } from 'vitest'
import { bevelText, buildPattern, foamThicknessText } from '../src/pattern/buildPattern'
import { computeLayout, cutPaths, layoutSummary, rowLetter, signedArea, skylinePack, totalPages } from '../src/printout/layout'
import { textWidth, wrapText } from '../src/printout/fontMetrics'
import { PdfDocument } from '../src/printout/pdfDocument'
import { renderPdf } from '../src/printout/renderPdf'
import { renderSvg } from '../src/printout/renderSvg'
import { fileName, validateRequest } from '../src/printout/validate'
import { layoutPattern, patternPdf, patternSvg } from '../src/printout'
import { circle, piece, rect, request } from './printoutData'
import { loadStyledPresets } from './presetLoader'

const latin1 = (b: Uint8Array) => Buffer.from(b).toString('latin1')
const area = (pts: [number, number][]) => Math.abs(signedArea(pts))

/** The decompressed content streams of a PDF. */
function contentStreams(bytes: Uint8Array): string[] {
  const text = latin1(bytes)
  const out: string[] = []
  const re = />>\nstream\n/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    const start = m.index + m[0].length
    const end = text.indexOf('\nendstream', start)
    out.push(inflateSync(Buffer.from(bytes.subarray(start, end))).toString('latin1'))
  }
  return out
}

/** A minimal well-formedness check for the generated SVG: every tag closes in order, text is escaped. */
function parseXml(xml: string): { name: string; attrs: Record<string, string> }[] {
  const elements: { name: string; attrs: Record<string, string> }[] = []
  const stack: string[] = []
  const tag = /<(\/?)([a-zA-Z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>/g
  let last = 0
  let m: RegExpExecArray | null
  while ((m = tag.exec(xml))) {
    const between = xml.slice(last, m.index)
    if (/[<>]|&(?!(amp|lt|gt|quot|#\d+);)/.test(between)) throw new Error(`bad text: ${between.slice(0, 40)}`)
    last = m.index + m[0].length
    const [, close, name, attrText, selfClose] = m
    if (close) {
      if (stack.pop() !== name) throw new Error(`mismatched </${name}>`)
      continue
    }
    const attrs: Record<string, string> = {}
    for (const a of attrText.matchAll(/([\w:-]+)="([^"]*)"/g)) attrs[a[1]] = a[2]
    elements.push({ name, attrs })
    if (!selfClose) stack.push(name)
  }
  if (stack.length || xml.slice(last).trim()) throw new Error('unclosed elements')
  return elements
}

describe('layout', () => {
  it('seam allowance grows the outline and shrinks the holes', () => {
    const { outline, holes } = cutPaths(piece('p', 'fur', rect(100, 80), 6, [circle(50, 40, 20)]))
    // Rounded offset of a 100 x 80 rectangle by 6 mm: area + perimeter * 6 + pi * 36.
    const expected = 100 * 80 + 2 * (100 + 80) * 6 + Math.PI * 36
    expect(area(outline)).toBeGreaterThan(expected * 0.99)
    expect(area(outline)).toBeLessThan(expected * 1.01)
    expect(holes).toHaveLength(1)
    expect(area(holes[0])).toBeGreaterThan(Math.PI * 14 * 14 * 0.97)
    expect(area(holes[0])).toBeLessThan(Math.PI * 14 * 14 * 1.03)
  })

  it('seam allowance works for clockwise input', () => {
    const cw = rect(100, 80).reverse()
    const { outline, holes } = cutPaths(piece('p', 'fur', cw, 6, [circle(50, 40, 20)]))
    expect(area(outline)).toBeGreaterThan(100 * 80)
    expect(holes).toHaveLength(1)
    expect(area(holes[0])).toBeLessThan(Math.PI * 20 * 20)
  })

  it('zero seam allowance keeps the outline', () => {
    const { outline } = cutPaths(piece('p', 'foam', rect(50, 50), 0))
    expect(area(outline)).toBeCloseTo(2500, 3)
  })

  it.each(['letter', 'a4', 'a0'])('pieces do not overlap and stay on the sheet (%s)', (paper) => {
    const layout = computeLayout(request(14, paper))
    expect(layout.sections.map((s) => s.group)).toEqual(['fur', 'foam', 'template'])
    expect(layout.sections.reduce((n, s) => n + s.pieces.length, 0)).toBe(17)
    for (const section of layout.sections) {
      const cuts = section.pieces.map((p) => [p.cutOutline.map(([x, y]) => ({ x, y }))])
      for (let i = 0; i < cuts.length; i++) {
        for (const pt of cuts[i][0]) {
          expect(pt.x).toBeGreaterThanOrEqual(-0.01)
          expect(pt.x).toBeLessThanOrEqual(section.sheetWidth + 0.01)
          expect(pt.y).toBeGreaterThanOrEqual(-0.01)
          expect(pt.y).toBeLessThanOrEqual(section.sheetHeight + 0.01)
        }
        for (let j = i + 1; j < cuts.length; j++) {
          const overlap = Clipper.intersectD(cuts[i], cuts[j], FillRule.NonZero)
          const a = overlap.reduce((s, p) => s + Math.abs(Clipper.areaD(p)), 0)
          expect(a, `${section.pieces[i].piece.id} overlaps ${section.pieces[j].piece.id}`).toBeLessThan(0.5)
        }
      }
      expect(section.pages).toHaveLength(section.rows * section.columns)
    }
  })

  it('skips blank pages', () => {
    const layout = computeLayout(request(2))
    for (const section of layout.sections) {
      for (const page of section.pages.filter((p) => !p.blank)) {
        const touched = section.pieces.some(
          (pp) =>
            pp.cutOutline.some(([x, y]) => x >= page.x0 && x <= page.x0 + page.width && y >= page.y0 && y <= page.y0 + page.height) ||
            (pp.x < page.x0 + page.width && pp.x + pp.width > page.x0 && pp.y < page.y0 + page.height && pp.y + pp.height > page.y0),
        )
        expect(touched, `page ${page.label} printed but empty`).toBe(true)
      }
    }
    expect(totalPages(layout)).toBeGreaterThanOrEqual(3)
  })

  it('skyline packing respects the strip width', () => {
    const items = Array.from({ length: 30 }, (_, i) => ({ item: i, w: 10 + (i % 7) * 9, h: 5 + (i % 5) * 11 }))
    const placed = skylinePack(items, 100)
    expect(placed).toHaveLength(items.length)
    const boxes = placed.map((p) => ({ x: p.x, y: p.y, w: items[p.item].w, h: items[p.item].h }))
    for (const b of boxes) expect(b.x >= 0 && b.x + b.w <= 100.0001).toBe(true)
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i]
        const b = boxes[j]
        expect(a.x < b.x + b.w - 1e-9 && b.x < a.x + a.w - 1e-9 && a.y < b.y + b.h - 1e-9 && b.y < a.y + a.h - 1e-9).toBe(false)
      }
  })

  it.each([
    [0, 'A'],
    [7, 'H'],
    [8, 'J'], // I and O are skipped so they are not confused with 1 and 0
    [23, 'Z'],
    [24, 'AA'],
  ])('row %i is lettered %s', (row, expected) => expect(rowLetter(row)).toBe(expected))

  it('landscape turns the paper and the overlap shrinks the step between pages', () => {
    const req = request(6, 'a4')
    req.paper = { ...req.paper, orientation: 'landscape', overlapMm: 10 }
    const layout = computeLayout(req)
    expect(layout.paper.widthMm).toBe(297)
    expect(layout.paper.heightMm).toBe(210)
    const fur = layout.sections[0]
    const b1 = fur.pages.find((p) => p.row === 0 && p.col === 1)
    if (b1) expect(b1.x0).toBeCloseTo(layout.printableWidth - 10, 6)
  })

  it('the preview summary counts printed pages and refers to pieces by id', () => {
    const layout = computeLayout(request(5))
    const summary = layoutSummary(layout)
    expect(summary.totalPages).toBe(totalPages(layout))
    expect(summary.sections[0].placements.map((p) => p.pieceId)).toEqual(layout.sections[0].pieces.map((p) => p.piece.id))
  })
})

describe('PDF', () => {
  it('has a valid structure and one page per printed tile', async () => {
    const req = request(10)
    const layout = computeLayout(req)
    const bytes = await renderPdf(req, layout)
    const text = latin1(bytes)

    expect(text.startsWith('%PDF-1.4')).toBe(true)
    expect(text.endsWith('%%EOF\n')).toBe(true)

    // startxref points at the xref table and each entry points at "n 0 obj".
    const startxref = Number(/startxref\s+(\d+)/.exec(text)![1])
    expect(text.slice(startxref).startsWith('xref')).toBe(true)
    const entries = [...text.slice(startxref).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]))
    expect(entries.length).toBeGreaterThan(0)
    entries.forEach((off, i) => expect(text.slice(off).startsWith(`${i + 1} 0 obj`)).toBe(true))

    const pageCount = [...text.matchAll(/\/Type \/Page\b/g)].length
    expect(pageCount, 'cover page(s) + one per printed tile').toBeGreaterThan(totalPages(layout))
    expect(text).toContain(`/Count ${pageCount}`)
  })

  it.each([
    [12.7, '12.7 mm (1/2")'],
    [25.4, '25.4 mm (1")'],
    [31.75, '31.8 mm (1 1/4")'],
    [10, '10 mm (0.39")'],
  ])('foam thickness %f mm reads %s', (mm, expected) => expect(foamThicknessText(mm)).toBe(expected))

  it('names the foam thickness on the foam section and spells out bevels', async () => {
    const req = request(2)
    req.foamThickness = 12.7
    req.seams.push({ label: 'A', a: 'foam0', b: 'foam0', length: 90, group: 'foam', bevel: { min: 5, max: 20, inside: false } })
    req.seams.push({ label: 'B', a: 'foam0', b: 'foam0', length: 90, group: 'foam', bevel: { min: 15, max: 15, inside: true } })
    const layout = computeLayout(req)
    expect(layout.sections.find((s) => s.group === 'foam')!.title).toBe('Foam base - 12.7 mm (1/2") foam')
    expect(bevelText(req.seams[1].bevel!)).toBe('bevel 5-20°')
    expect(bevelText(req.seams[2].bevel!)).toBe('bevel 15° in')
    expect(bevelText({ min: 0, max: 10, inside: false })).toBe('bevel up to 10°')
    expect(renderSvg(req, layout)).toContain('Foam base - 12.7 mm')
    const cover = contentStreams(await renderPdf(req, layout))[0]
    expect(cover).toContain('bevel 15\\260 in')
    expect(cover).toContain('Foam pieces are sized for 12.7 mm')
  })

  it('uses the requested paper size', async () => {
    const req = request(3, 'a4')
    const text = latin1(await renderPdf(req, computeLayout(req)))
    // A4 = 595.28 x 841.89 pt
    expect(text).toMatch(/\/MediaBox \[0 0 595\.2\d* 841\.8\d*\]/)
  })

  it('content streams decompress, with text in WinAnsi', async () => {
    const doc = new PdfDocument()
    doc.title = 't'
    doc.addPage(200, 200).text(10, 10, 'Héllo – world (1)', 12, 'Helvetica', false)
    const content = contentStreams(await doc.toBytes())[0]
    expect(content).toContain('BT')
    expect(content).toContain('Tj')
    // é is Latin-1 \351, the en dash is WinAnsi \226, parentheses are escaped.
    expect(content).toContain('(H\\351llo \\226 world \\(1\\)) Tj')
  })

  it('font metrics wrap long text', () => {
    const lines = wrapText('the quick brown fox jumps over the lazy dog again and again', 10, 100)
    expect(lines.length).toBeGreaterThan(1)
    for (const l of lines) expect(textWidth(l, 10)).toBeLessThanOrEqual(100.5)
  })

  it('prints the scale check at exactly 2 inches', async () => {
    const req = request(1)
    const cover = contentStreams(await renderPdf(req, computeLayout(req)))[0]
    // The page is drawn in millimetres (72/25.4 points each), so the square is 50.8 units wide.
    expect(cover).toContain('2.835 0 0 -2.835 0 792 cm')
    expect(cover).toMatch(/12 \d+(\.\d+)? 50\.8 50\.8 re/)
  })
})

describe('SVG', () => {
  it('is well formed and in millimetres', () => {
    const req = request(4)
    const svg = renderSvg(req, computeLayout(req))
    const root = parseXml(svg)[0]
    expect(root.name).toBe('svg')
    expect(root.attrs.width).toMatch(/mm$/)
    expect(root.attrs.height).toMatch(/mm$/)
  })

  it('escapes text', () => {
    const req = request(1)
    req.title = 'Fox & <friends> "test"'
    const svg = renderSvg(req, computeLayout(req))
    expect(() => parseXml(svg)).not.toThrow()
    expect(svg).toContain('Fox &amp; &lt;friends&gt; &quot;test&quot;')
  })

  it('draws guide lines but never cuts them', async () => {
    const req = request(2)
    const p = req.pieces[0]
    p.guides = [circle(30, 30, 10, 24)]
    const layout = computeLayout(req)
    expect(cutPaths(p).outline.length).toBe(cutPaths({ ...p, guides: [] }).outline.length)

    const guides = parseXml(renderSvg(req, layout)).filter((e) => e.name === 'path' && e.attrs.class === 'guide')
    expect(guides).toHaveLength(1)
    expect(guides[0].attrs.d.startsWith('M')).toBe(true)
    expect(latin1(await renderPdf(req, layout)).startsWith('%PDF')).toBe(true)
  })
})

describe('pattern requests', () => {
  it('rejects bad requests', () => {
    expect(validateRequest({ ...request(1), pieces: [] })).toContain('At least one piece is required.')

    const badSa = request(1)
    badSa.pieces[0].seamAllowance = 500
    expect(validateRequest(badSa).join(' ')).toMatch(/seam allowance/)

    const badFoam = request(1)
    badFoam.foamThickness = 0
    expect(validateRequest(badFoam).join(' ')).toMatch(/Foam thickness/)

    const foam = request(1)
    foam.foamThickness = 12.7
    foam.seams.push({ label: 'A', a: 'foam0', b: 'foam0', length: 80, group: 'foam', bevel: { min: 10, max: 10, inside: true } })
    expect(validateRequest(foam)).toEqual([])
    expect(JSON.stringify(layoutPattern(foam))).toContain('12.7 mm')

    expect(validateRequest(request(1, 'napkin')).join(' ')).toMatch(/Unknown paper size/)
    expect(() => layoutPattern(request(1, 'napkin'))).toThrow(/Unknown paper size/)
  })

  it('makes safe file names', () => {
    expect(fileName('My Wolf – v2!', 'pdf')).toBe('My-Wolf---v2.pdf')
    expect(fileName('', 'svg')).toBe('pattern.svg')
    expect(fileName('***', 'pdf')).toBe('pattern.pdf')
    expect(fileName('x'.repeat(100), 'pdf')).toBe('x'.repeat(60) + '.pdf')
  })

  it('prints a real head: layout, PDF and SVG', async () => {
    const design = loadStyledPresets('toony').find((p) => p.id === 'fox')!.design
    const result = buildPattern(design, { seamAllowance: 6.35, quality: 'draft' })
    const req = {
      title: design.name,
      units: 'in' as const,
      paper: { size: 'letter', orientation: 'portrait' as const, marginMm: 10, overlapMm: 0 },
      groups: ['fur', 'foam', 'template'],
      pieces: result.pieces,
      seams: result.seams,
      notes: result.warnings,
      dimensions: result.dimensions,
      foamThickness: result.foamThickness,
    }
    const layout = layoutPattern(req)
    expect(layout.sections.reduce((n, s) => n + s.placements.length, 0)).toBe(result.pieces.length)
    const pdf = await patternPdf(req)
    expect(contentStreams(pdf).length).toBeGreaterThan(layout.totalPages)
    expect(() => parseXml(patternSvg(req))).not.toThrow()
  })
})
