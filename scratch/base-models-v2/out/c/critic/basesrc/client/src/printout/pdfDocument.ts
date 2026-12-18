import type { PdfFont } from './fontMetrics'

/** WinAnsi (CP1252) codes for the handful of non-Latin-1 characters we print. */
const WIN_ANSI_SPECIAL: Record<string, number> = {
  '–': 0x96, // en dash
  '—': 0x97, // em dash
  '•': 0x95, // bullet
  '’': 0x92,
  '‘': 0x91,
  '“': 0x93,
  '”': 0x94,
  '…': 0x85,
  '′': 0x27,
  '″': 0x22,
}

export function winAnsiByte(ch: string): number {
  const c = ch.charCodeAt(0)
  if (c < 128) return c
  const special = WIN_ANSI_SPECIAL[ch]
  if (special !== undefined) return special
  if (c >= 32 && c <= 255) return c
  return 0x3f // '?'
}

/** Replace characters the standard fonts cannot show. */
export const sanitizeText = (s: string) =>
  s
    .replaceAll('↔', '<->')
    .replaceAll('→', '->')
    .replaceAll('←', '<-')
    .replaceAll('↑', '^')
    .replaceAll('↓', 'v')
    .replaceAll('≤', '<=')
    .replaceAll('≥', '>=')

/** A number with at most three decimals, as PDF content expects. */
export function pdfNum(v: number): string {
  if (!Number.isFinite(v)) v = 0
  const r = Math.round(v * 1000) / 1000
  return String(r === 0 ? 0 : r)
}

/** A PDF literal string in WinAnsi encoding, escaped to plain ASCII. */
export function pdfString(s: string): string {
  let out = '('
  for (let i = 0; i < s.length; i++) {
    const b = winAnsiByte(s[i])
    const c = String.fromCharCode(b)
    if (c === '(' || c === ')' || c === '\\') out += '\\' + c
    else if (b < 32 || b > 126) out += '\\' + b.toString(8).padStart(3, '0')
    else out += c
  }
  return out + ')'
}

const N = pdfNum

/** One page: a content stream of drawing operators. Coordinates are points unless transformed. */
export class PdfPage {
  readonly width: number
  readonly height: number
  private readonly ops: string[] = []

  constructor(width: number, height: number) {
    this.width = width
    this.height = height
  }

  get content(): string {
    return this.ops.join('\n') + (this.ops.length ? '\n' : '')
  }

  private op(s: string): this {
    this.ops.push(s)
    return this
  }

  save = () => this.op('q')
  restore = () => this.op('Q')
  transform = (a: number, b: number, c: number, d: number, e: number, f: number) =>
    this.op(`${N(a)} ${N(b)} ${N(c)} ${N(d)} ${N(e)} ${N(f)} cm`)
  lineWidth = (w: number) => this.op(`${N(w)} w`)
  lineJoinRound = () => this.op('1 j 1 J')
  dash = (on: number, off: number) => this.op(`[${N(on)} ${N(off)}] 0 d`)
  noDash = () => this.op('[] 0 d')
  stroke = (r: number, g: number, b: number) => this.op(`${N(r)} ${N(g)} ${N(b)} RG`)
  fill = (r: number, g: number, b: number) => this.op(`${N(r)} ${N(g)} ${N(b)} rg`)
  moveTo = (x: number, y: number) => this.op(`${N(x)} ${N(y)} m`)
  lineTo = (x: number, y: number) => this.op(`${N(x)} ${N(y)} l`)
  close = () => this.op('h')
  rect = (x: number, y: number, w: number, h: number) => this.op(`${N(x)} ${N(y)} ${N(w)} ${N(h)} re`)
  strokePath = () => this.op('S')
  fillPath = (evenOdd = false) => this.op(evenOdd ? 'f*' : 'f')
  fillStrokePath = (evenOdd = false) => this.op(evenOdd ? 'B*' : 'B')
  clipPath = () => this.op('W n')
  endPath = () => this.op('n')

  polyline(pts: Iterable<readonly [number, number]>): this {
    let first = true
    for (const [x, y] of pts) {
      if (first) this.moveTo(x, y)
      else this.lineTo(x, y)
      first = false
    }
    return this
  }

  polygon(pts: Iterable<readonly [number, number]>): this {
    return this.polyline(pts).close()
  }

  circle(cx: number, cy: number, r: number): this {
    const k = 0.5522847498
    this.moveTo(cx + r, cy)
    this.op(`${N(cx + r)} ${N(cy + r * k)} ${N(cx + r * k)} ${N(cy + r)} ${N(cx)} ${N(cy + r)} c`)
    this.op(`${N(cx - r * k)} ${N(cy + r)} ${N(cx - r)} ${N(cy + r * k)} ${N(cx - r)} ${N(cy)} c`)
    this.op(`${N(cx - r)} ${N(cy - r * k)} ${N(cx - r * k)} ${N(cy - r)} ${N(cx)} ${N(cy - r)} c`)
    this.op(`${N(cx + r * k)} ${N(cy - r)} ${N(cx + r)} ${N(cy - r * k)} ${N(cx + r)} ${N(cy)} c`)
    return this.close()
  }

  /** Draw an image added with `PdfDocument.addImage`, filling the box (x, y) .. (x + w, y + h). */
  image(name: string, x: number, y: number, w: number, h: number): this {
    return this.op(`q ${N(w)} 0 0 ${N(h)} ${N(x)} ${N(y)} cm /${name} Do Q`)
  }

  /**
   * Draw text with its baseline starting at (x, y) in the current user space. With `flipY` the
   * current space has Y pointing down and the glyphs are flipped back upright.
   */
  text(x: number, y: number, text: string, size: number, font: PdfFont = 'Helvetica', flipY = false): this {
    const f = font === 'Helvetica-Bold' ? '/F2' : '/F1'
    const m = flipY ? `1 0 0 -1 ${N(x)} ${N(y)}` : `1 0 0 1 ${N(x)} ${N(y)}`
    return this.op(`BT ${f} ${N(size)} Tf ${m} Tm ${pdfString(text)} Tj ET`)
  }
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  // "deflate" here is the zlib format (RFC 1950), which is what /FlateDecode expects.
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

const latin1 = (s: string) => {
  const b = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i) & 0xff
  return b
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** A JPEG image: its file bytes, which a PDF can hold as they are, and its size in pixels. */
export interface PdfJpeg {
  bytes: Uint8Array
  width: number
  height: number
}

/**
 * A tiny PDF 1.4 writer: vector paths, RGB colours, clipping, JPEG images and the two standard
 * Helvetica fonts. No dependencies.
 */
export class PdfDocument {
  title = ''
  author = 'Fursuit Head Designer'
  creationDate = new Date()
  readonly pages: PdfPage[] = []
  private readonly images: PdfJpeg[] = []

  /** Adds a JPEG (RGB) to the document; draw it on any page with `page.image(name, ...)`. */
  addImage(jpeg: PdfJpeg): string {
    this.images.push(jpeg)
    return `Im${this.images.length - 1}`
  }

  addPage(widthPt: number, heightPt: number): PdfPage {
    const page = new PdfPage(widthPt, heightPt)
    this.pages.push(page)
    return page
  }

  async toBytes(): Promise<Uint8Array> {
    const chunks: Uint8Array[] = []
    let pos = 0
    const offsets: number[] = []
    const writeBytes = (b: Uint8Array) => {
      chunks.push(b)
      pos += b.length
    }
    const write = (s: string) => writeBytes(latin1(s))
    const beginObj = (id: number) => {
      while (offsets.length < id) offsets.push(0)
      offsets[id - 1] = pos
      write(`${id} 0 obj\n`)
    }

    write('%PDF-1.4\n')
    writeBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))
    // Objects: 1 catalog, 2 pages, 3 Helvetica, 4 Helvetica-Bold, 5 info, then (page, content) pairs.
    const firstPageObj = 6
    // Images follow the pages.
    const imageObj = (k: number) => firstPageObj + this.pages.length * 2 + k
    const kids = this.pages.map((_, i) => `${firstPageObj + i * 2} 0 R`).join(' ')
    const d = this.creationDate
    const date = `D:${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`

    beginObj(1)
    write('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n')
    beginObj(2)
    write(`<< /Type /Pages /Kids [${kids}] /Count ${this.pages.length} >>\nendobj\n`)
    beginObj(3)
    write('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj\n')
    beginObj(4)
    write('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj\n')
    beginObj(5)
    write(`<< /Title ${pdfString(this.title)} /Producer ${pdfString(this.author)} /CreationDate ${pdfString(date)} >>\nendobj\n`)

    for (let i = 0; i < this.pages.length; i++) {
      const page = this.pages[i]
      const pageId = firstPageObj + i * 2
      const contentId = pageId + 1
      beginObj(pageId)
      write('<< /Type /Page /Parent 2 0 R ')
      write(`/MediaBox [0 0 ${N(page.width)} ${N(page.height)}] `)
      const xobjects = this.images.map((_, k) => `/Im${k} ${imageObj(k)} 0 R`).join(' ')
      write(`/Resources << /Font << /F1 3 0 R /F2 4 0 R >>${xobjects ? ` /XObject << ${xobjects} >>` : ''} >> `)
      write(`/Contents ${contentId} 0 R >>\nendobj\n`)

      const compressed = await deflate(latin1(page.content))
      beginObj(contentId)
      write(`<< /Length ${compressed.length} /Filter /FlateDecode >>\nstream\n`)
      writeBytes(compressed)
      write('\nendstream\nendobj\n')
    }

    for (let k = 0; k < this.images.length; k++) {
      const im = this.images[k]
      beginObj(imageObj(k))
      write(`<< /Type /XObject /Subtype /Image /Width ${im.width} /Height ${im.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.bytes.length} >>\nstream\n`)
      writeBytes(im.bytes)
      write('\nendstream\nendobj\n')
    }

    const xref = pos
    const count = offsets.length + 1
    write(`xref\n0 ${count}\n0000000000 65535 f \n`)
    for (const off of offsets) write(`${String(off).padStart(10, '0')} 00000 n \n`)
    write(`trailer\n<< /Size ${count} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`)

    const out = new Uint8Array(pos)
    let o = 0
    for (const c of chunks) {
      out.set(c, o)
      o += c.length
    }
    return out
  }
}
