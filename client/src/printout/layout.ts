import { Clipper, EndType, JoinType, type PathD } from '@countertype/clipper2-ts'
import type { PatternPiece } from '../pattern/buildPattern'
import { foamThicknessText } from '../pattern/buildPattern'
import { resolvePaper } from './paper'
import type { Layout, PatternLayout, PatternRequest, PlacedPiece, Pt, Section } from './types'

/** Space kept around every piece on the sheet (mm). */
export const GAP = 8
export const MAX_COLUMNS = 6

const SECTION_ORDER: [group: string, title: string][] = [
  ['fur', 'Fur'],
  ['foam', 'Foam base'],
  ['template', 'Templates'],
]

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

// ------------------------------------------------------------------ geometry

export function signedArea(ring: readonly Pt[]): number {
  let a = 0
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]
    const q = ring[(i + 1) % ring.length]
    a += p[0] * q[1] - q[0] * p[1]
  }
  return a / 2
}

/** A copy of the ring without a repeated closing point, turned counter-clockwise (or clockwise). */
export function ensureOrientation(ring: readonly Pt[], ccw: boolean): Pt[] {
  const list = ring.map((p): Pt => [p[0], p[1]])
  if (list.length > 1 && list[0][0] === list[list.length - 1][0] && list[0][1] === list[list.length - 1][1]) list.pop()
  if (signedArea(list) > 0 !== ccw) list.reverse()
  return list
}

const toPath = (ring: readonly Pt[]): PathD => ring.map((p) => ({ x: p[0], y: p[1] }))
const fromPath = (path: PathD): Pt[] => path.map((p): Pt => [p.x, p.y])

/** Cut line = seam line grown by the seam allowance (holes shrink accordingly). */
export function cutPaths(piece: PatternPiece): { outline: Pt[]; holes: Pt[][] } {
  const outline = ensureOrientation(piece.outline, true)
  const holes = piece.holes.filter((h) => h.length >= 3).map((h) => ensureOrientation(h, false))
  if (piece.seamAllowance <= 0.01) return { outline, holes }

  const paths = [outline, ...holes].map(toPath)
  const grown = Clipper.inflatePathsD(paths, piece.seamAllowance, JoinType.Round, EndType.Polygon, 2.0, 3)
  if (grown.length === 0) return { outline, holes }
  let outer = grown[0]
  for (const p of grown) if (Clipper.areaD(p) > Clipper.areaD(outer)) outer = p
  const cutHoles = grown.filter((p) => p !== outer && Clipper.areaD(p) < 0).map(fromPath)
  return { outline: fromPath(outer), holes: cutHoles }
}

/** Spreadsheet-style row letters. I and O are skipped so they are not confused with 1 and 0. */
export function rowLetter(r: number): string {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  return r < letters.length ? letters[r] : `${letters[Math.floor(r / letters.length) - 1]}${letters[r % letters.length]}`
}

// ------------------------------------------------------------------ packing

/** Skyline bottom-left strip packing (Y grows downwards). */
export function skylinePack<T>(items: { item: T; w: number; h: number }[], stripWidth: number): { item: T; x: number; y: number }[] {
  const order = [...items].sort((a, b) => b.h - a.h || b.w - a.w)
  let sky: { x: number; y: number; w: number }[] = [{ x: 0, y: 0, w: stripWidth }]
  const result: { item: T; x: number; y: number }[] = []
  for (const { item, w, h } of order) {
    let bestIdx = -1
    let bestY = Number.MAX_VALUE
    let bestX = Number.MAX_VALUE
    for (let i = 0; i < sky.length; i++) {
      const x = sky[i].x
      if (x + w > stripWidth + 1e-6) break
      let y = 0
      let covered = 0
      for (let j = i; j < sky.length && covered < w - 1e-9; j++) {
        y = Math.max(y, sky[j].y)
        covered = sky[j].x + sky[j].w - x
      }
      if (y < bestY - 1e-9 || (Math.abs(y - bestY) < 1e-9 && x < bestX)) {
        bestY = y
        bestX = x
        bestIdx = i
      }
    }
    if (bestIdx < 0) {
      // Wider than the strip: put it at the bottom on its own.
      const y = Math.max(...sky.map((s) => s.y))
      result.push({ item, x: 0, y })
      sky = [{ x: 0, y: y + h, w: Math.max(stripWidth, w) }]
      continue
    }
    result.push({ item, x: bestX, y: bestY })
    // Update the skyline: replace [bestX, bestX + w] with height bestY + h.
    const next: { x: number; y: number; w: number }[] = []
    const nx0 = bestX
    const nx1 = bestX + w
    for (const s of sky) {
      const s0 = s.x
      const s1 = s.x + s.w
      if (s1 <= nx0 + 1e-9 || s0 >= nx1 - 1e-9) {
        next.push(s)
        continue
      }
      if (s0 < nx0) next.push({ x: s0, y: s.y, w: nx0 - s0 })
      if (s1 > nx1) next.push({ x: nx1, y: s.y, w: s1 - nx1 })
    }
    next.push({ x: nx0, y: bestY + h, w })
    next.sort((a, b) => a.x - b.x)
    // Merge equal-height neighbours.
    const merged: { x: number; y: number; w: number }[] = []
    for (const s of next) {
      const last = merged[merged.length - 1]
      if (last && Math.abs(last.y - s.y) < 1e-9 && Math.abs(last.x + last.w - s.x) < 1e-6) last.w += s.w
      else merged.push({ ...s })
    }
    sky = merged
  }
  return result
}

// ------------------------------------------------------------------ layout

interface Prepared {
  piece: PatternPiece
  cut: Pt[]
  cutHoles: Pt[][]
  minX: number
  minY: number
  maxX: number
  maxY: number
  w: number
  h: number
}

function prepare(piece: PatternPiece): Prepared {
  const { outline, holes } = cutPaths(piece)
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of outline) {
    minX = Math.min(minX, x)
    maxX = Math.max(maxX, x)
    minY = Math.min(minY, y)
    maxY = Math.max(maxY, y)
  }
  return { piece, cut: outline, cutHoles: holes, minX, minY, maxX, maxY, w: maxX - minX, h: maxY - minY }
}

const intersects = (x: number, y: number, w: number, h: number, x0: number, y0: number, tw: number, th: number) =>
  x < x0 + tw && x + w > x0 && y < y0 + th && y + h > y0

function countNonBlank(
  rects: { x: number; y: number; w: number; h: number }[],
  cols: number,
  rows: number,
  stepW: number,
  stepH: number,
  pw: number,
  ph: number,
): number {
  let n = 0
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      if (rects.some((q) => intersects(q.x + GAP / 2, q.y + GAP / 2, q.w - GAP, q.h - GAP, c * stepW, r * stepH, pw, ph))) n++
  return n
}

function buildSection(group: string, title: string, pieces: PatternPiece[], pw: number, ph: number, overlap: number): Section {
  const prepared = pieces.map(prepare)
  const stepW = pw - overlap
  const stepH = ph - overlap
  const widest = Math.max(...prepared.map((p) => p.w)) + GAP

  // Try every column count and keep the one that prints the fewest pages (then the fewest rows).
  let best: { places: { p: Prepared; x: number; y: number }[]; height: number; cols: number; rows: number } | null = null
  let bestPages = Number.MAX_SAFE_INTEGER
  for (let cols = 1; cols <= MAX_COLUMNS; cols++) {
    const width = cols * stepW + overlap
    if (width < widest && cols < MAX_COLUMNS) continue
    const places = skylinePack(
      prepared.map((p) => ({ item: p, w: p.w + GAP, h: p.h + GAP })),
      Math.max(width, widest),
    )
    const height = places.length === 0 ? 0 : Math.max(...places.map((q) => q.y + q.item.h + GAP))
    const rows = Math.max(1, Math.ceil((height - overlap) / stepH - 1e-9))
    const pages = countNonBlank(
      places.map((q) => ({ x: q.x, y: q.y, w: q.item.w + GAP, h: q.item.h + GAP })),
      cols,
      rows,
      stepW,
      stepH,
      pw,
      ph,
    )
    if (pages < bestPages || (pages === bestPages && best && rows < best.rows)) {
      bestPages = pages
      best = { places: places.map((q) => ({ p: q.item, x: q.x, y: q.y })), height, cols, rows }
    }
  }

  const { places, height, cols: columns, rows } = best!
  const section: Section = {
    group,
    title,
    columns,
    rows,
    sheetWidth: columns * stepW + overlap,
    sheetHeight: Math.max(height, rows * stepH + overlap),
    pieces: [],
    pages: [],
  }
  for (const { p, x, y } of places) {
    const offX = x + GAP / 2 - p.minX
    const offY = y + GAP / 2
    const flip = p.maxY
    const toSheet = (q: Pt): Pt => [offX + q[0], offY + (flip - q[1])]
    section.pieces.push({
      piece: p.piece,
      offsetX: offX,
      offsetY: offY,
      flipBase: flip,
      cutOutline: p.cut.map(toSheet),
      cutHoles: p.cutHoles.map((h) => h.map(toSheet)),
      x: x + GAP / 2,
      y: y + GAP / 2,
      width: p.w,
      height: p.h,
    })
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < columns; c++) {
      const x0 = c * stepW
      const y0 = r * stepH
      section.pages.push({
        row: r,
        col: c,
        label: `${rowLetter(r)}${c + 1}`,
        x0,
        y0,
        width: pw,
        height: ph,
        blank: !section.pieces.some((pp) => intersects(pp.x, pp.y, pp.width, pp.height, x0, y0, pw, ph)),
      })
    }
  }
  return section
}

/** Lays the pieces of each group out on a sheet and tiles the sheet into printer pages. */
export function computeLayout(request: PatternRequest): Layout {
  const paper = resolvePaper(request.paper)
  const margin = clamp(request.paper.marginMm, 3, 40)
  const overlap = clamp(request.paper.overlapMm, 0, 40)
  const pw = paper.widthMm - 2 * margin
  const ph = paper.heightMm - 2 * margin
  const layout: Layout = { paper, marginMm: margin, overlapMm: overlap, printableWidth: pw, printableHeight: ph, sections: [] }

  const groups = (request.groups.length > 0 ? request.groups : ['fur', 'foam', 'template']).map((g) => g.toLowerCase())
  for (const [group, title] of SECTION_ORDER) {
    if (!groups.includes(group)) continue
    const pieces = request.pieces.filter((p) => p.group.toLowerCase() === group && p.outline.length >= 3)
    if (pieces.length === 0) continue
    const sectionTitle =
      group === 'foam' && request.foamThickness != null ? `${title} - ${foamThicknessText(request.foamThickness)} foam` : title
    layout.sections.push(buildSection(group, sectionTitle, pieces, pw, ph, overlap))
  }
  return layout
}

export const sheetPoint = (placed: PlacedPiece, p: readonly [number, number]): Pt => [
  placed.offsetX + p[0],
  placed.offsetY + (placed.flipBase - p[1]),
]

/** Direction vectors flip their Y component on the sheet. */
export const sheetDir = (dx: number, dy: number): Pt => [dx, -dy]

export const printedPages = (s: Section) => s.pages.filter((p) => !p.blank).length
export const totalPages = (l: Layout) => l.sections.reduce((n, s) => n + printedPages(s), 0)

/** The layout without the pieces themselves, for the on-screen preview. */
export function layoutSummary(l: Layout): PatternLayout {
  return {
    paper: l.paper,
    marginMm: l.marginMm,
    printableWidth: l.printableWidth,
    printableHeight: l.printableHeight,
    totalPages: totalPages(l),
    sections: l.sections.map((s) => ({
      group: s.group,
      title: s.title,
      sheetWidth: s.sheetWidth,
      sheetHeight: s.sheetHeight,
      columns: s.columns,
      rows: s.rows,
      printedPages: printedPages(s),
      pages: s.pages,
      placements: s.pieces.map((p) => ({
        pieceId: p.piece.id,
        offsetX: p.offsetX,
        offsetY: p.offsetY,
        flipBase: p.flipBase,
        x: p.x,
        y: p.y,
        width: p.width,
        height: p.height,
        cutOutline: p.cutOutline,
        cutHoles: p.cutHoles,
      })),
    })),
  }
}
