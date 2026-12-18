import { sheetDir, sheetPoint } from './layout'
import { pieceFill } from './renderPdf'
import type { Layout, PatternRequest, PlacedPiece, Pt } from './types'

/** Rounded to two decimals, without trailing zeros. */
function N(v: number): string {
  const r = Math.round(v * 100) / 100
  return String(r === 0 ? 0 : r)
}

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ESC[c])

function pathD(ring: readonly (readonly [number, number])[]): string {
  return ring.map((p, i) => `${i === 0 ? 'M' : 'L'}${N(p[0])} ${N(p[1])}`).join('') + 'Z'
}

/**
 * One large 1:1 SVG (millimetre units) with every section stacked vertically: suited to
 * plotters, projectors, copy shops and cutting machines.
 */
export function renderSvg(request: PatternRequest, layout: Layout, showPageGrid = true): string {
  const header = 22
  const sectionGap = 30
  const width = layout.sections.length === 0 ? 200 : Math.max(...layout.sections.map((s) => s.sheetWidth)) + 20
  const height = 20 + layout.sections.reduce((h, s) => h + s.sheetHeight + header + sectionGap, 0)
  const out: string[] = []
  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${N(width)}mm" height="${N(height)}mm" viewBox="0 0 ${N(width)} ${N(height)}" font-family="Helvetica, Arial, sans-serif">\n`,
  )
  out.push(`<title>${esc(request.title)}</title>\n`)
  out.push(
    '<style>.cut{fill-rule:evenodd;stroke:#000;stroke-width:0.4;stroke-linejoin:round}.seam{fill:none;stroke:#444;stroke-width:0.25;stroke-dasharray:2 1.2}.notch{stroke:#000;stroke-width:0.45}.guide{fill:none;stroke:#556;stroke-width:0.2;stroke-dasharray:0.8 0.8}.grid{fill:none;stroke:#3355bb;stroke-width:0.3;stroke-dasharray:4 3;opacity:.5}.lbl{font-size:3.2px;text-anchor:middle;fill:#111}.name{font-size:3.6px;font-weight:bold;text-anchor:middle}.seamlbl{font-size:3.4px;font-weight:bold;text-anchor:middle;fill:#c0101a}.edge{font-size:2.2px;text-anchor:middle;fill:#552255}</style>\n',
  )
  out.push(`<text x="10" y="12" font-size="7" font-weight="bold">${esc(request.title)}</text>\n`)
  let oy = 20
  for (const section of layout.sections) {
    out.push(`<g transform="translate(10 ${N(oy)})">\n`)
    out.push(`<text x="0" y="10" font-size="6" font-weight="bold">${esc(section.title)}</text>\n`)
    out.push(`<g transform="translate(0 ${N(header)})">\n`)
    if (showPageGrid) {
      for (const t of section.pages) {
        out.push(`<rect class="grid" x="${N(t.x0)}" y="${N(t.y0)}" width="${N(t.width)}" height="${N(t.height)}"/>`)
        out.push(`<text x="${N(t.x0 + 4)}" y="${N(t.y0 + 7)}" font-size="5" fill="#3355bb" opacity=".6">${t.label}</text>\n`)
      }
    }
    for (const placed of section.pieces) appendPiece(out, placed)
    out.push('</g>\n</g>\n')
    oy += section.sheetHeight + header + sectionGap
  }
  out.push('</svg>\n')
  return out.join('')
}

function appendPiece(out: string[], placed: PlacedPiece) {
  const p = placed.piece
  const toSheet = (q: readonly [number, number]) => sheetPoint(placed, q)
  const [r, g, b] = pieceFill(p.group, p.color)
  const fill = `rgb(${Math.trunc(r * 255)},${Math.trunc(g * 255)},${Math.trunc(b * 255)})`
  out.push(`<g id="${esc(p.id)}">\n`)
  const cut = pathD(placed.cutOutline) + placed.cutHoles.map(pathD).join('')
  out.push(`<path class="cut" fill="${fill}" d="${cut}"/>\n`)
  if (p.seamAllowance > 0.01) {
    const seam = pathD(p.outline.map(toSheet)) + p.holes.map((h) => pathD(h.map(toSheet))).join('')
    out.push(`<path class="seam" d="${seam}"/>\n`)
  }
  for (const guide of p.guides) {
    if (guide.length < 2) continue
    const d = guide
      .map(toSheet)
      .map((q, i) => `${i === 0 ? 'M' : 'L'}${N(q[0])} ${N(q[1])}`)
      .join('')
    out.push(`<path class="guide" d="${d}"/>\n`)
  }
  for (const n of p.notches) {
    const a = toSheet([n.x, n.y])
    const d = sheetDir(n.nx, n.ny)
    const len = p.seamAllowance + 2.5
    out.push(
      `<line class="notch" x1="${N(a[0] - d[0] * 2)}" y1="${N(a[1] - d[1] * 2)}" x2="${N(a[0] + d[0] * len)}" y2="${N(a[1] + d[1] * len)}"/>`,
    )
  }
  if (p.arrow) {
    const ar = p.arrow
    const a = toSheet([ar.x, ar.y])
    const d = sheetDir(ar.dx, ar.dy)
    const tail: Pt = [a[0] - (d[0] * ar.length) / 2, a[1] - (d[1] * ar.length) / 2]
    const tip: Pt = [a[0] + (d[0] * ar.length) / 2, a[1] + (d[1] * ar.length) / 2]
    const nrm: Pt = [-d[1], d[0]]
    out.push(`<line x1="${N(tail[0])}" y1="${N(tail[1])}" x2="${N(tip[0])}" y2="${N(tip[1])}" stroke="#222" stroke-width="0.5"/>`)
    out.push(
      `<polygon fill="#222" points="${N(tip[0])},${N(tip[1])} ${N(tip[0] - d[0] * 5 + nrm[0] * 2.5)},${N(tip[1] - d[1] * 5 + nrm[1] * 2.5)} ${N(tip[0] - d[0] * 5 - nrm[0] * 2.5)},${N(tip[1] - d[1] * 5 - nrm[1] * 2.5)}"/>`,
    )
    out.push(`<text x="${N(tail[0] + nrm[0] * 3 + 4)}" y="${N(tail[1] + 3.5)}" font-size="2.2" font-weight="bold">NAP</text>\n`)
  }
  const anchor = toSheet(p.anchor)
  let y = anchor[1] + 4 - (1 + p.info.length) * 2.2
  out.push(`<text class="name" x="${N(anchor[0])}" y="${N(y)}">${esc(p.name)}</text>`)
  for (const info of p.info) {
    y += 4
    out.push(`<text class="lbl" x="${N(anchor[0])}" y="${N(y)}">${esc(info)}</text>`)
  }
  for (const l of p.labels) {
    const q = toSheet([l.x, l.y])
    const cls = l.text.length <= 3 ? 'seamlbl' : 'edge'
    out.push(`<text class="${cls}" x="${N(q[0])}" y="${N(q[1] + 1.2)}">${esc(l.text)}</text>`)
  }
  out.push('\n</g>\n')
}
