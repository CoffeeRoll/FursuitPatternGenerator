import { PdfDocument, type PdfJpeg, type PdfPage } from '../printout/pdfDocument'
import { textWidth, wrapText, type PdfFont } from '../printout/fontMetrics'
import type { PatternPiece } from '../pattern/buildPattern'
import { stageTitle, type Guide, type GuideStep } from './assembly'
import type { GuideImages } from './renderSteps'

/**
 * The assembly guide as its own PDF, separate from the pattern so the pattern can be printed
 * again (at full scale) without the instructions. A cover with the finished head, what to buy,
 * a cutting checklist, then the steps with a picture each, two or so to a page.
 */

export type GuidePaper = 'a4' | 'letter'

/** The guide prints on A4 where the pattern uses ISO paper, US Letter otherwise. */
export function guidePaper(patternPaper: string): GuidePaper {
  return /^a\d/i.test(patternPaper) ? 'a4' : 'letter'
}

const PAPER_PT: Record<GuidePaper, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
}

const MARGIN = 42
const ORANGE: RGB = [1, 0.478, 0.102]
const INK: RGB = [0.13, 0.14, 0.17]
const GREY: RGB = [0.42, 0.44, 0.5]
const RULE: RGB = [0.82, 0.84, 0.88]
const FOAM = '#efd88f'

type RGB = [number, number, number]

export async function buildGuidePdf(guide: Guide, images: GuideImages, paper: GuidePaper = 'letter'): Promise<Uint8Array> {
  const [PW, PH] = PAPER_PT[paper]
  const doc = new PdfDocument()
  doc.title = `${guide.title} – assembly guide`
  const w = new Writer(doc, PW, PH)

  cover(w, guide, images.cover)
  materials(w, guide)
  cutting(w, guide)
  steps(w, guide, images.steps)

  // Footers, now that the page count is known.
  doc.pages.forEach((p, i) => {
    const label = `${guide.title} · Assembly guide`
    const num = `${i + 1} / ${doc.pages.length}`
    p.fill(...GREY)
    p.text(MARGIN, 24, label, 8)
    p.text(PW - MARGIN - textWidth(num, 8), 24, num, 8)
  })
  return doc.toBytes()
}

// ------------------------------------------------------------------ writer

/** Lays content down a page from the top; `y` counts down from the top edge. */
class Writer {
  page!: PdfPage
  y = 0
  readonly left = MARGIN
  readonly right: number
  readonly width: number
  readonly bottom = MARGIN + 14
  readonly doc: PdfDocument
  readonly PW: number
  readonly PH: number

  constructor(doc: PdfDocument, PW: number, PH: number) {
    this.doc = doc
    this.PW = PW
    this.PH = PH
    this.right = PW - MARGIN
    this.width = this.right - this.left
  }

  newPage() {
    this.page = this.doc.addPage(this.PW, this.PH)
    this.y = MARGIN
  }

  /** Page y (PDF space, up) of a distance from the top. */
  Y(y: number) {
    return this.PH - y
  }

  room(h: number) {
    return this.y + h <= this.PH - this.bottom
  }

  ensure(h: number) {
    if (!this.room(h)) this.newPage()
  }

  text(x: number, y: number, s: string, size: number, font: PdfFont = 'Helvetica', color: RGB = INK) {
    this.page.fill(...color)
    this.page.text(x, this.Y(y), s, size, font)
  }

  /** Wrapped paragraph from the current y; returns the height used. */
  para(s: string, x: number, width: number, size: number, font: PdfFont = 'Helvetica', color: RGB = INK, lead = 1.38): number {
    const lines = wrap(s, width, size, font)
    let h = 0
    for (const l of lines) {
      this.text(x, this.y + h + size, l, size, font, color)
      h += size * lead
    }
    return h
  }

  heading(s: string, size = 18) {
    this.ensure(size * 2.5)
    this.text(this.left, this.y + size, s, size, 'Helvetica-Bold')
    this.y += size * 1.5
    this.page.stroke(...ORANGE)
    this.page.lineWidth(2)
    this.page.moveTo(this.left, this.Y(this.y)).lineTo(this.left + 46, this.Y(this.y)).strokePath()
    this.y += 14
  }

  rule() {
    this.page.stroke(...RULE)
    this.page.lineWidth(0.6)
    this.page.moveTo(this.left, this.Y(this.y)).lineTo(this.right, this.Y(this.y)).strokePath()
  }

  image(jpeg: PdfJpeg, x: number, y: number, w: number, h: number) {
    const name = this.doc.addImage(jpeg)
    this.page.image(name, x, this.Y(y + h), w, h)
  }
}

const wrap = (s: string, width: number, size: number, font: PdfFont = 'Helvetica') => wrapText(s, size, width, font)

const paraHeight = (s: string, width: number, size: number, font: PdfFont = 'Helvetica', lead = 1.38) => wrap(s, width, size, font).length * size * lead

function hexRgb(hex: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex)
  if (!m) return [0.7, 0.7, 0.7]
  const n = parseInt(m[1], 16)
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

const pieceColor = (p: PatternPiece) => hexRgb(p.group === 'foam' ? FOAM : p.color)

/** The piece's outline, scaled to fit a box (top-left x, y; size w × h). */
function thumbnail(w: Writer, p: PatternPiece, x: number, y: number, bw: number, bh: number) {
  const pts = p.outline
  if (pts.length < 3) return
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -Infinity
  let y1 = -Infinity
  for (const [px, py] of pts) {
    x0 = Math.min(x0, px)
    y0 = Math.min(y0, py)
    x1 = Math.max(x1, px)
    y1 = Math.max(y1, py)
  }
  const s = Math.min(bw / Math.max(1e-6, x1 - x0), bh / Math.max(1e-6, y1 - y0))
  const ox = x + (bw - (x1 - x0) * s) / 2
  const oy = y + (bh - (y1 - y0) * s) / 2
  const page = w.page
  page.fill(...pieceColor(p))
  page.stroke(...INK)
  page.lineWidth(0.6)
  page.lineJoinRound()
  page.polygon(pts.map(([px, py]) => [ox + (px - x0) * s, w.Y(oy + (y1 - py) * s)] as [number, number]))
  for (const h of p.holes ?? []) {
    if (h.length < 3) continue
    page.polygon(h.map(([px, py]) => [ox + (px - x0) * s, w.Y(oy + (y1 - py) * s)] as [number, number]))
  }
  page.fillStrokePath(true)
}

const qty = (p: PatternPiece) => (p.mirrored ? `×${p.quantity}, one flipped` : p.quantity > 1 ? `×${p.quantity}` : '×1')

// ------------------------------------------------------------------ pages

function cover(w: Writer, g: Guide, hero: PdfJpeg | null) {
  w.newPage()
  w.text(w.left, w.y + 12, 'ASSEMBLY GUIDE', 11, 'Helvetica-Bold', ORANGE)
  w.y += 22
  for (const l of wrap(g.title, w.width, 30, 'Helvetica-Bold')) {
    w.text(w.left, w.y + 30, l, 30, 'Helvetica-Bold')
    w.y += 36
  }
  w.y += 8
  if (hero) {
    const iw = w.width
    const ih = Math.min((iw * hero.height) / hero.width, w.PH * 0.48)
    const fw = (ih * hero.width) / hero.height
    w.image(hero, w.left + (iw - fw) / 2, w.y, fw, ih)
    w.y += ih + 18
  }

  const stages: { name: string; from: number; to: number }[] = []
  g.steps.forEach((s, i) => {
    const last = stages[stages.length - 1]
    if (last && last.name === stageTitle(s.stage)) last.to = i + 1
    else stages.push({ name: stageTitle(s.stage), from: i + 1, to: i + 1 })
  })
  const count = g.cut.reduce((a, c) => a + c.pieces.reduce((b, p) => b + p.quantity, 0), 0)
  const intro = g.intro
    ? [`${g.steps.length} steps, ${count} pieces to cut.`, ...g.intro]
    : [
        `${g.steps.length} steps, ${count} pieces to cut. ${g.baseType === 'printed' ? 'The base is 3D printed.' : 'The base is built from upholstery foam.'}`,
        'Print this guide once and keep it by you. The pattern pieces print separately, at full size, from the Pattern tab; the piece names and seam letters (A, B, C ...) here match the ones printed on them. Foam and fur seams are lettered separately.',
        'In each picture the parts the step adds are outlined in orange; the parts already in place are drawn as they are.',
      ]
  for (const t of intro) w.y += w.para(t, w.left, w.width, 10.5) + 5
  w.y += 6
  for (const s of stages) {
    w.page.fill(...ORANGE)
    w.page.circle(w.left + 3, w.Y(w.y + 6.5), 2.5).fillPath()
    w.text(w.left + 12, w.y + 10, `${s.name}: ${s.from === s.to ? `step ${s.from}` : `steps ${s.from}–${s.to}`}`, 10.5, 'Helvetica-Bold')
    w.y += 16
  }
}

function materials(w: Writer, g: Guide) {
  w.newPage()
  w.heading('What you need')
  const col = w.width * 0.42
  for (const m of g.materials) {
    const h = Math.max(paraHeight(m.what, col - 10, 10, 'Helvetica-Bold'), paraHeight(m.amount, w.width - col, 10) + (m.note ? paraHeight(m.note, w.width - col, 8.5) : 0)) + 8
    w.ensure(h)
    const y0 = w.y
    w.para(m.what, w.left, col - 10, 10, 'Helvetica-Bold')
    w.y += w.para(m.amount, w.left + col, w.width - col, 10)
    if (m.note) w.para(m.note, w.left + col, w.width - col, 8.5, 'Helvetica', GREY)
    w.y = y0 + h
    w.rule()
    w.y += 4
  }
  w.y += 16
  w.heading('Tools', 14)
  for (const t of g.tools) {
    w.ensure(16)
    w.page.fill(...ORANGE)
    w.page.circle(w.left + 3, w.Y(w.y + 6.5), 2.2).fillPath()
    w.y += w.para(t, w.left + 12, w.width - 12, 10) + 2
  }
}

function cutting(w: Writer, g: Guide) {
  w.newPage()
  w.heading('Cutting checklist')
  w.y += w.para('Cut everything before you start, and tick each piece off as you go. Keep the pieces of each step together; mark the fur side and the seam letters on the back of every fur piece with a marker.', w.left, w.width, 10) + 10
  const ROW = 30
  for (const c of g.cut) {
    w.ensure(ROW * 2 + 20)
    w.text(w.left, w.y + 12, c.title, 12, 'Helvetica-Bold')
    w.y += 20
    if (c.note) w.y += w.para(c.note, w.left, w.width, 9, 'Helvetica', GREY) + 4
    for (const p of c.pieces) {
      w.ensure(ROW)
      const y = w.y
      w.page.stroke(...INK)
      w.page.lineWidth(0.8)
      w.page.rect(w.left, w.Y(y + 20), 12, 12).strokePath()
      thumbnail(w, p, w.left + 22, y + 2, 34, 24)
      w.text(w.left + 66, y + 13, p.name, 10, 'Helvetica-Bold')
      const sub = [p.colorName, p.material].filter(Boolean).join(' · ')
      w.text(w.left + 66, y + 25, sub, 8, 'Helvetica', GREY)
      const q = qty(p)
      w.text(w.right - textWidth(q, 10), y + 16, q, 10)
      w.y += ROW
      w.page.stroke(...RULE)
      w.page.lineWidth(0.4)
      w.page.moveTo(w.left + 22, w.Y(w.y - 2)).lineTo(w.right, w.Y(w.y - 2)).strokePath()
    }
    w.y += 12
  }
}

function steps(w: Writer, g: Guide, images: (PdfJpeg | null)[]) {
  const byId = new Map<string, PatternPiece>()
  for (const c of g.cut) for (const p of c.pieces) byId.set(p.id, p)
  w.newPage()
  let stage = ''
  g.steps.forEach((s, i) => {
    const img = images[i] ?? null
    const parts = s.parts.map((id) => byId.get(id)).filter((p): p is PatternPiece => !!p)
    const layout = stepLayout(w, s, img, parts)
    const band = s.stage !== stage ? 34 : 0
    w.ensure(band + layout.height)
    if (s.stage !== stage) {
      stage = s.stage
      w.page.fill(...INK)
      w.page.rect(w.left, w.Y(w.y + 22), w.width, 22).fillPath()
      w.text(w.left + 10, w.y + 15.5, stageTitle(s.stage).toUpperCase(), 11, 'Helvetica-Bold', [1, 1, 1])
      w.y += 34
    }
    drawStep(w, i + 1, s, img, parts, layout)
    w.y += layout.height
  })
}

interface StepLayout {
  height: number
  imgW: number
  imgH: number
  textW: number
  partsW: number
}

const PART_ROW = 40
/** A smaller row (and picture) for a list too long to fit beside the step's picture at full size. */
const PART_ROW_TIGHT = 30
const MORE_LINE = 14

/**
 * The YOU NEED list beside a step's picture: how many of its pieces it shows, at what row height, and
 * how tall it is. A list that fits beside the picture gets full rows; a longer one gets smaller rows,
 * so a step with many pieces (the ears) still shows four or more of them, then "and N more".
 */
function partsList(count: number, imgH: number): { shown: number; row: number; height: number } {
  if (!count) return { shown: 0, row: PART_ROW, height: 0 }
  if (!imgH || count <= Math.max(1, Math.floor(imgH / PART_ROW))) return { shown: count, row: PART_ROW, height: 14 + count * PART_ROW }
  if (14 + count * PART_ROW_TIGHT <= imgH) return { shown: count, row: PART_ROW_TIGHT, height: 14 + count * PART_ROW_TIGHT }
  const shown = Math.max(1, Math.floor((imgH - 14 - MORE_LINE) / PART_ROW_TIGHT))
  return { shown, row: PART_ROW_TIGHT, height: 14 + shown * PART_ROW_TIGHT + MORE_LINE }
}

function stepLayout(w: Writer, s: GuideStep, img: PdfJpeg | null, parts: PatternPiece[]): StepLayout {
  const partsW = parts.length ? 150 : 0
  const imgW = img ? w.width - partsW - (partsW ? 14 : 0) : 0
  const textW = w.width
  const text = s.text.reduce((a, t) => a + paraHeight(t, textW, 10) + 5, 0)
  // Size the picture so two steps (and a stage band) share a page where the text allows.
  const half = (w.PH - MARGIN - w.bottom - 34) / 2
  const fit = half - 30 - 10 - text - 22
  const imgH = img ? Math.max(150, Math.min((imgW * img.height) / img.width, 250, fit)) : 0
  const partsH = partsList(parts.length, imgH).height
  const height = 30 + Math.max(imgH, partsH) + (img || parts.length ? 10 : 0) + text + 22
  return { height, imgW, imgH, textW, partsW }
}

function drawStep(w: Writer, n: number, s: GuideStep, img: PdfJpeg | null, parts: PatternPiece[], L: StepLayout) {
  const y0 = w.y
  // Step number badge and title.
  w.page.fill(...ORANGE)
  w.page.circle(w.left + 11, w.Y(y0 + 11), 11).fillPath()
  const num = String(n)
  w.text(w.left + 11 - textWidth(num, 11, 'Helvetica-Bold') / 2, y0 + 15, num, 11, 'Helvetica-Bold', [1, 1, 1])
  w.text(w.left + 30, y0 + 16, s.title, 14, 'Helvetica-Bold')
  let y = y0 + 30
  if (img) {
    // the picture keeps its shape: a box wider than it is gets white either side (the renders are on white)
    const fw = Math.min(L.imgW, (L.imgH * img.width) / img.height)
    const fh = Math.min(L.imgH, (L.imgW * img.height) / img.width)
    w.image(img, w.left + (L.imgW - fw) / 2, y + (L.imgH - fh) / 2, fw, fh)
    w.page.stroke(...RULE)
    w.page.lineWidth(0.6)
    w.page.rect(w.left, w.Y(y + L.imgH), L.imgW, L.imgH).strokePath()
  }
  if (parts.length) {
    const x = w.left + (img ? L.imgW + 14 : 0)
    w.text(x, y + 9, 'YOU NEED', 8, 'Helvetica-Bold', GREY)
    let py = y + 14
    const list = partsList(parts.length, img ? L.imgH : 0)
    const shown = parts.slice(0, list.shown)
    // Full rows: a 36×30 picture with the name and count beside it; tight rows: 30×24, the text closer.
    const tight = list.row < PART_ROW
    const tx = tight ? 38 : 44
    for (const p of shown) {
      thumbnail(w, p, x, py + 3, tight ? 30 : 36, tight ? 24 : 30)
      w.text(x + tx, py + (tight ? 13 : 16), clip(p.name, L.partsW - tx, 9, 'Helvetica-Bold'), 9, 'Helvetica-Bold')
      w.text(x + tx, py + (tight ? 24 : 28), qty(p), 8.5, 'Helvetica', GREY)
      py += list.row
    }
    if (shown.length < parts.length) w.text(x + tx, py + 10, `and ${parts.length - shown.length} more`, 9, 'Helvetica', GREY)
  }
  y += Math.max(L.imgH, partsList(parts.length, img ? L.imgH : 0).height)
  if (img || parts.length) y += 10
  w.y = y
  for (const t of s.text) w.y += w.para(t, w.left, L.textW, 10) + 5
  w.y = y0
}

function clip(s: string, width: number, size: number, font: PdfFont): string {
  if (textWidth(s, size, font) <= width) return s
  let t = s
  while (t.length > 1 && textWidth(`${t}…`, size, font) > width) t = t.slice(0, -1)
  return `${t.trimEnd()}…`
}
