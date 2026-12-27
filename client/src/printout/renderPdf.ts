import { bevelText, foamThicknessText } from '../pattern/buildPattern'
import { textWidth, wrapText, type PdfFont } from './fontMetrics'
import { parseHex, tint } from './colors'
import { rowLetter, sheetDir, sheetPoint, printedPages, totalPages } from './layout'
import { PdfDocument, PdfPage, sanitizeText } from './pdfDocument'
import type { Layout, PageTile, PatternRequest, PlacedPiece, Pt, Section } from './types'

/** Points per millimetre. */
const K = 72 / 25.4

type Align = 'left' | 'center' | 'right'

/** Text in the flipped millimetre space. Size is in points. */
function textMm(page: PdfPage, x: number, y: number, text: string, sizePt: number, font: PdfFont, align: Align) {
  text = sanitizeText(text)
  const w = textWidth(text, sizePt, font) / K
  const sx = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x
  page.text(sx, y, text, sizePt / K, font, true)
}

/**
 * A tiled, print-at-100% PDF: a cover sheet with the scale check, cut list, seam key and page
 * maps, followed by the tiled pages of every section.
 */
export async function renderPdf(request: PatternRequest, layout: Layout, now = new Date()): Promise<Uint8Array> {
  const doc = new PdfDocument()
  doc.title = sanitizeText(request.title)
  doc.creationDate = now
  const cover = new CoverWriter(doc, request, layout, now)
  cover.write()

  const total = totalPages(layout) + cover.pageCount
  let pageNo = cover.pageCount
  for (const section of layout.sections) {
    for (const tile of section.pages) {
      if (tile.blank) continue
      pageNo++
      renderTile(doc, layout, section, tile, pageNo, total)
    }
  }
  return doc.toBytes()
}

// ------------------------------------------------------------------ tiles

function renderTile(doc: PdfDocument, layout: Layout, section: Section, tile: PageTile, pageNo: number, total: number) {
  const paper = layout.paper
  const page = doc.addPage(paper.widthMm * K, paper.heightMm * K)
  const m = layout.marginMm
  // User space: millimetres, origin top-left, Y down.
  page.save().transform(K, 0, 0, -K, 0, paper.heightMm * K)

  page.save()
  page.rect(m, m, tile.width, tile.height).clipPath()
  page.transform(1, 0, 0, 1, m - tile.x0, m - tile.y0)
  for (const placed of section.pieces) {
    if (
      placed.x > tile.x0 + tile.width ||
      placed.x + placed.width < tile.x0 ||
      placed.y > tile.y0 + tile.height ||
      placed.y + placed.height < tile.y0
    )
      continue
    drawPiece(page, placed)
  }
  page.restore()

  // Frame.
  page.lineWidth(0.25).stroke(0.35, 0.35, 0.4).dash(3, 2)
  page.rect(m, m, tile.width, tile.height).strokePath()
  page.noDash()

  // Alignment half-diamonds and the neighbours' labels.
  const byPos = new Map(section.pages.map((p) => [`${p.row},${p.col}`, p]))
  const mark = (dr: number, dc: number) => {
    const nb = byPos.get(`${tile.row + dr},${tile.col + dc}`)
    if (!nb || nb.blank) return
    const s = 6
    let cx = m + tile.width / 2
    let cy = m + tile.height / 2
    page.fill(0.2, 0.2, 0.25)
    if (dc === 1) {
      cx = m + tile.width
      page
        .polygon([
          [cx, cy - s],
          [cx, cy + s],
          [cx - s, cy],
        ])
        .fillPath()
      textMm(page, cx - s - 2, cy + 1.2, nb.label, 8, 'Helvetica-Bold', 'right')
    }
    if (dc === -1) {
      cx = m
      page
        .polygon([
          [cx, cy - s],
          [cx, cy + s],
          [cx + s, cy],
        ])
        .fillPath()
      textMm(page, cx + s + 2, cy + 1.2, nb.label, 8, 'Helvetica-Bold', 'left')
    }
    if (dr === 1) {
      cy = m + tile.height
      page
        .polygon([
          [cx - s, cy],
          [cx + s, cy],
          [cx, cy - s],
        ])
        .fillPath()
      textMm(page, cx, cy - s - 2, nb.label, 8, 'Helvetica-Bold', 'center')
    }
    if (dr === -1) {
      cy = m
      page
        .polygon([
          [cx - s, cy],
          [cx + s, cy],
          [cx, cy + s],
        ])
        .fillPath()
      textMm(page, cx, cy + s + 4.5, nb.label, 8, 'Helvetica-Bold', 'center')
    }
  }
  mark(0, 1)
  mark(0, -1)
  mark(1, 0)
  mark(-1, 0)

  // Corner header and footer.
  const head = `${section.title} ${tile.label}`
  const hw = textWidth(head, 10, 'Helvetica-Bold') / K + 4
  page
    .fill(1, 1, 1)
    .rect(m + 1, m + 1, hw, 6)
    .fillPath()
  page.fill(0.1, 0.1, 0.12)
  textMm(page, m + 3, m + 5.6, head, 10, 'Helvetica-Bold', 'left')
  const foot = `Page ${pageNo} of ${total}  -  row ${rowLetter(tile.row)}, column ${tile.col + 1}  -  print at 100%`
  textMm(page, m + tile.width - 2, m + tile.height - 2, foot, 6.5, 'Helvetica', 'right')
  page.restore()
}

export function pieceFill(group: string, color: string): [number, number, number] {
  return group === 'foam' ? tint('#e8d36a', 0.72) : group === 'template' ? tint('#9aa4b5', 0.85) : tint(color, 0.8)
}

function drawPiece(page: PdfPage, placed: PlacedPiece) {
  const p = placed.piece
  const toSheet = (q: readonly [number, number]) => sheetPoint(placed, q)
  const [fr, fg, fb] = pieceFill(p.group, p.color)
  // Fill inside the cut line.
  page.fill(fr, fg, fb)
  page.polygon(placed.cutOutline)
  for (const h of placed.cutHoles) page.polygon(h)
  page.fillPath(true)

  // Seam line (dashed) when there is an allowance.
  page.lineJoinRound()
  if (p.seamAllowance > 0.01) {
    page.lineWidth(0.25).stroke(0.25, 0.25, 0.3).dash(2, 1.2)
    page.polygon(p.outline.map(toSheet)).strokePath()
    for (const h of p.holes) page.polygon(h.map(toSheet)).strokePath()
    page.noDash()
  }
  // Cut line.
  page.lineWidth(0.4).stroke(0, 0, 0)
  page.polygon(placed.cutOutline).strokePath()
  for (const h of placed.cutHoles) page.polygon(h).strokePath()

  // Guide lines (dotted, thin).
  if (p.guides.length > 0) {
    page.lineWidth(0.2).stroke(0.35, 0.35, 0.55).dash(0.8, 0.8)
    for (const g of p.guides) {
      if (g.length < 2) continue
      page.polyline(g.map(toSheet)).strokePath()
    }
    page.noDash()
  }

  // Notches.
  page.lineWidth(0.45).stroke(0, 0, 0)
  for (const n of p.notches) {
    const a = toSheet([n.x, n.y])
    const d = sheetDir(n.nx, n.ny)
    const len = p.seamAllowance + 2.5
    page
      .moveTo(a[0] - d[0] * 2, a[1] - d[1] * 2)
      .lineTo(a[0] + d[0] * len, a[1] + d[1] * len)
      .strokePath()
  }

  // Nap arrow.
  if (p.arrow) {
    const ar = p.arrow
    const a = toSheet([ar.x, ar.y])
    const d = sheetDir(ar.dx, ar.dy)
    const L = ar.length
    const tail: Pt = [a[0] - d[0] * L * 0.5, a[1] - d[1] * L * 0.5]
    const tip: Pt = [a[0] + d[0] * L * 0.5, a[1] + d[1] * L * 0.5]
    const nrm: Pt = [-d[1], d[0]]
    page.lineWidth(0.5).stroke(0.15, 0.15, 0.2)
    page.moveTo(tail[0], tail[1]).lineTo(tip[0], tip[1]).strokePath()
    page.fill(0.15, 0.15, 0.2)
    page
      .polygon([
        [tip[0], tip[1]],
        [tip[0] - d[0] * 5 + nrm[0] * 2.5, tip[1] - d[1] * 5 + nrm[1] * 2.5],
        [tip[0] - d[0] * 5 - nrm[0] * 2.5, tip[1] - d[1] * 5 - nrm[1] * 2.5],
      ])
      .fillPath()
    textMm(page, tail[0] + nrm[0] * 3 + 1.5, tail[1] + 3.5, 'NAP', 6, 'Helvetica-Bold', 'left')
  }

  // Name and info block centred on the anchor.
  const anchor = toSheet(p.anchor)
  const lines: { text: string; size: number; font: PdfFont }[] = [{ text: p.name, size: 9, font: 'Helvetica-Bold' }]
  for (const info of p.info) lines.push({ text: info, size: 6.5, font: 'Helvetica' })
  const lineH = (s: number) => (s / K) * 1.25
  const total = lines.reduce((t, l) => t + lineH(l.size), 0)
  let y = anchor[1] + 6 - total / 2
  page.fill(0.05, 0.05, 0.08)
  for (const { text, size, font } of lines) {
    y += lineH(size)
    textMm(page, anchor[0], y, text, size, font, 'center')
  }

  // Edge labels: seam letters in red, other labels in purple.
  for (const l of p.labels) {
    const q = toSheet([l.x, l.y])
    const seamLetter = l.text.length <= 3
    page.fill(seamLetter ? 0.75 : 0.25, 0.05, seamLetter ? 0.1 : 0.3)
    textMm(page, q[0], q[1] + (l.size / K) * 0.35, l.text, l.size, seamLetter ? 'Helvetica-Bold' : 'Helvetica', 'center')
  }
}

// ------------------------------------------------------------------ cover

const clip = (s: string, n: number) => (s.length <= n ? s : s.slice(0, n - 1) + '...')

class CoverWriter {
  private page!: PdfPage
  private y = 0
  private readonly m: number
  pageCount = 0
  private readonly doc: PdfDocument
  private readonly request: PatternRequest
  private readonly layout: Layout
  private readonly now: Date

  constructor(doc: PdfDocument, request: PatternRequest, layout: Layout, now: Date) {
    this.doc = doc
    this.request = request
    this.layout = layout
    this.now = now
    this.m = Math.max(12, layout.marginMm)
  }

  private get W() {
    return this.layout.paper.widthMm
  }

  private get H() {
    return this.layout.paper.heightMm
  }

  private newPage() {
    if (this.pageCount > 0) this.page.restore()
    this.page = this.doc.addPage(this.W * K, this.H * K)
    this.page.save().transform(K, 0, 0, -K, 0, this.H * K)
    this.pageCount++
    this.y = this.m
  }

  private ensure(h: number) {
    if (this.y + h > this.H - this.m) this.newPage()
  }

  private line(text: string, size: number, font: PdfFont = 'Helvetica', x = 0, gap = 1.3) {
    const lh = (size / K) * gap
    this.ensure(lh)
    this.y += lh
    this.page.fill(0.08, 0.08, 0.1)
    textMm(this.page, this.m + x, this.y, text, size, font, 'left')
  }

  private paragraph(text: string, size = 9) {
    for (const l of wrapText(sanitizeText(text), size, (this.W - 2 * this.m) * K)) this.line(l, size)
  }

  private len(mm: number) {
    return this.request.units === 'mm' ? `${mm.toFixed(0)} mm` : `${(mm / 25.4).toFixed(1)}"`
  }

  write() {
    const { request, layout } = this
    const m = this.m
    this.newPage()
    this.line(request.title, 20, 'Helvetica-Bold', 0, 1.1)
    const d = request.dimensions
    const paws = request.subject === 'handpaws'
    const date = this.now.toISOString().slice(0, 10)
    const sub =
      `Generated ${date} - ${layout.paper.name}` +
      (d
        ? paws
          ? ` - finished paw approx. ${this.len(d.width)} wide x ${this.len(d.height)} long`
          : ` - finished head approx. ${this.len(d.width)} wide x ${this.len(d.height)} tall x ${this.len(d.length)} long`
        : '')
    this.line(sub, 9)
    this.y += 4

    // Scale check: a 2 inch square and a 10 cm ruler.
    this.ensure(62)
    const top = this.y
    const sq = 50.8
    let page = this.page
    page.lineWidth(0.4).stroke(0, 0, 0).fill(0.95, 0.95, 0.97)
    page.rect(m, top, sq, sq).fillStrokePath()
    page.fill(0, 0, 0)
    textMm(page, m + sq / 2, top + sq / 2 - 1, '2 in x 2 in', 9, 'Helvetica-Bold', 'center')
    textMm(page, m + sq / 2, top + sq / 2 + 4, '(50.8 mm)', 8, 'Helvetica', 'center')
    const rx = m + sq + 10
    const ry = top + 8
    page.lineWidth(0.3)
    page
      .moveTo(rx, ry)
      .lineTo(rx + 100, ry)
      .strokePath()
    for (let i = 0; i <= 100; i++) {
      const t = i % 10 === 0 ? 5 : i % 5 === 0 ? 3.5 : 2
      page
        .moveTo(rx + i, ry)
        .lineTo(rx + i, ry + t)
        .strokePath()
      if (i % 10 === 0) textMm(page, rx + i, ry + 9, String(i / 10), 7, 'Helvetica', 'center')
    }
    textMm(page, rx, ry - 2, '10 cm', 8, 'Helvetica-Bold', 'left')
    const tx = rx
    let ty = ry + 18
    const warning =
      'PRINT AT 100% / "ACTUAL SIZE". Turn off "fit to page". Measure the square before cutting anything - if it is not exactly 2 inches, fix your printer scaling and print again.'
    // Measured with the regular font, as the original renderer did.
    for (const l of wrapText(warning, 8.5, (this.W - m - tx) * K)) {
      textMm(page, tx, ty, l, 8.5, 'Helvetica-Bold', 'left')
      ty += 4
    }
    this.y = top + sq + 6

    this.line('How to use this pattern', 12, 'Helvetica-Bold')
    this.paragraph(
      '1. Trim each page along the dashed frame on two sides and butt it against its neighbours so the black half-diamonds form full diamonds. Tape from the back. The page maps below show where each page goes; blank pages are skipped.',
    )
    this.paragraph(
      '2. Solid lines are cut lines. Dashed lines are seam (stitch) lines; the seam allowance is already included on fur pieces. Foam pieces have no allowance - butt the edges together with contact cement.',
    )
    this.paragraph(
      `3. Pieces are drawn fur side up. Trace them on the back of the fur flipped over. "Cut 2 (mirror pair)" means cut one as drawn and one flipped for the other ${paws ? 'paw' : 'side of the head'}.`,
    )
    this.paragraph(
      '4. Keep the NAP arrow pointing in the direction the pile lies. Cut fur from the back with a craft knife, only through the backing.',
    )
    this.paragraph(
      paws
        ? '5. Match seam letters and notches: an edge marked B is sewn to the other edge marked B. Sew the pads onto the palm first, then join the toe pieces, then sew the back to the palm fur side in, with the claws in the seam at the toe tips. The cuff band goes on last.'
        : '5. Match seam letters and notches: an edge marked B is sewn to the other edge marked B. Sew the head first, try it on the foam base, then attach ears by hand.',
    )
    if (layout.sections.some((s) => s.group === 'foam')) {
      const foam =
        request.foamThickness != null
          ? `6. Foam pieces are sized for ${foamThicknessText(request.foamThickness)} foam, measured along the middle of the foam wall; foam of another thickness gives a different head size.`
          : '6. Foam pieces:'
      this.paragraph(
        `${foam} Trace them on the outside face. Where a seam is marked with a bevel, tilt the blade by that angle so the inside face ends up smaller; for seams marked "in" (inside corners) tilt it the other way so the inside face is larger. Unmarked seams are cut straight down.`,
      )
    }
    this.y += 3

    // Cut list.
    this.line('Cut list', 12, 'Helvetica-Bold')
    const cols = [0, 62, 100, 150]
    this.ensure(6)
    this.y += 4.5
    page = this.page
    page.fill(0.3, 0.3, 0.35)
    const hdr = ['Piece', 'Cut', 'Material / colour', 'Size (w x h)']
    hdr.forEach((h, i) => textMm(page, m + cols[i], this.y, h, 8, 'Helvetica-Bold', 'left'))
    for (const section of layout.sections) {
      this.ensure(10)
      this.y += 5.5
      this.page.fill(0.1, 0.1, 0.12)
      textMm(this.page, m, this.y, section.title.toUpperCase(), 8, 'Helvetica-Bold', 'left')
      for (const pp of section.pieces) {
        const p = pp.piece
        this.ensure(5)
        this.y += 4.2
        page = this.page
        const [r, g, b] = parseHex(p.group === 'fur' ? p.color : p.group === 'foam' ? '#e8d36a' : '#9aa4b5')
        page
          .fill(r, g, b)
          .lineWidth(0.2)
          .stroke(0.3, 0.3, 0.3)
          .rect(m + cols[2], this.y - 2.8, 3, 3)
          .fillStrokePath()
        page.fill(0.08, 0.08, 0.1)
        textMm(page, m + cols[0], this.y, clip(p.name, 40), 8, 'Helvetica', 'left')
        textMm(page, m + cols[1], this.y, p.mirrored ? `${p.quantity} (mirror)` : `${p.quantity}`, 8, 'Helvetica', 'left')
        textMm(
          page,
          m + cols[2] + 4.5,
          this.y,
          clip(p.colorName ? `${p.material} - ${p.colorName}` : p.material, 34),
          8,
          'Helvetica',
          'left',
        )
        textMm(page, m + cols[3], this.y, `${this.len(pp.width)} x ${this.len(pp.height)}`, 8, 'Helvetica', 'left')
      }
    }
    this.y += 4

    // Seam keys.
    for (const section of layout.sections) {
      const seams = request.seams.filter((s) => (s.group ?? 'fur').toLowerCase() === section.group.toLowerCase())
      if (seams.length === 0) continue
      this.line(`Seam key - ${section.title}`, 12, 'Helvetica-Bold')
      const colW = (this.W - 2 * m) / 2
      for (let i = 0; i < seams.length; i += 2) {
        this.ensure(5)
        this.y += 4.2
        for (let c = 0; c < 2 && i + c < seams.length; c++) {
          const s = seams[i + c]
          this.page.fill(0.75, 0.05, 0.1)
          textMm(this.page, m + c * colW, this.y, s.label, 8, 'Helvetica-Bold', 'left')
          this.page.fill(0.08, 0.08, 0.1)
          const bevel = s.bevel ? ` - ${bevelText(s.bevel)}` : ''
          textMm(
            this.page,
            m + c * colW + 8,
            this.y,
            clip(`${s.a} <-> ${s.b} (${this.len(s.length)})`, 60 - bevel.length) + bevel,
            7.5,
            'Helvetica',
            'left',
          )
        }
      }
      this.y += 4
    }

    for (const note of request.notes.slice(0, 12)) this.paragraph('Note: ' + note, 8)

    for (const section of layout.sections) this.pageMap(section)
    this.page.restore()
  }

  private pageMap(section: Section) {
    const m = this.m
    const boxW = this.W - 2 * m
    const scale = Math.min(boxW / section.sheetWidth, 70 / section.sheetHeight)
    const mapH = section.sheetHeight * scale
    this.ensure(mapH + 14)
    this.line(`${section.title} - page map (${printedPages(section)} pages)`, 11, 'Helvetica-Bold')
    this.y += 2
    const ox = m
    const oy = this.y
    const page = this.page
    page.save()
    page.transform(1, 0, 0, 1, ox, oy)
    page.transform(scale, 0, 0, scale, 0, 0)
    for (const pp of section.pieces) {
      const [r, g, b] = pp.piece.group === 'fur' ? tint(pp.piece.color, 0.45) : tint('#e8d36a', 0.4)
      page
        .fill(r, g, b)
        .lineWidth(0.3 / scale)
        .stroke(0.2, 0.2, 0.2)
      page.polygon(pp.cutOutline).fillStrokePath()
    }
    for (const t of section.pages) {
      page.lineWidth(0.4 / scale).stroke(0.2, 0.3, 0.7)
      if (t.blank) page.dash(2 / scale, 2 / scale)
      page.rect(t.x0, t.y0, t.width, t.height).strokePath()
      page.noDash()
    }
    page.restore()
    for (const t of section.pages) {
      page.fill(t.blank ? 0.6 : 0.15, t.blank ? 0.6 : 0.25, t.blank ? 0.6 : 0.6)
      textMm(
        page,
        ox + (t.x0 + t.width / 2) * scale,
        oy + (t.y0 + t.height / 2) * scale + 1.5,
        t.blank ? `${t.label} (skip)` : t.label,
        9,
        'Helvetica-Bold',
        'center',
      )
    }
    this.y += mapH + 6
  }
}
