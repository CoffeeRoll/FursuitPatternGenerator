import type { PatternPiece, SeamInfo } from '../pattern/buildPattern'

/** A point in millimetres. */
export type Pt = [number, number]

export interface PaperSpec {
  id: string
  name: string
  widthMm: number
  heightMm: number
}

export interface PaperSettings {
  /** letter | legal | tabloid | a4 | a3 | a0 | plotter36 */
  size: string
  orientation: 'portrait' | 'landscape'
  marginMm: number
  overlapMm: number
}

/** Everything needed to lay out and print a pattern. */
export interface PatternRequest {
  title: string
  /** Only affects printed text. */
  units: 'mm' | 'in'
  paper: PaperSettings
  groups: string[]
  pieces: PatternPiece[]
  seams: SeamInfo[]
  notes: string[]
  dimensions?: { width: number; height: number; length: number }
  /** Foam thickness (mm) the foam pieces were made for. */
  foamThickness?: number
  /** What the pattern makes (the cover sheet's wording): a head unless it says otherwise. */
  subject?: 'head' | 'handpaws'
}

/** A piece placed on a section sheet. Sheet coordinates are millimetres with Y pointing down. */
export interface PlacedPiece {
  piece: PatternPiece
  /** sheetX = offsetX + x */
  offsetX: number
  /** sheetY = offsetY + (flipBase - y) */
  offsetY: number
  flipBase: number
  cutOutline: Pt[]
  cutHoles: Pt[][]
  x: number
  y: number
  width: number
  height: number
}

export interface PageTile {
  row: number
  col: number
  label: string
  x0: number
  y0: number
  width: number
  height: number
  blank: boolean
}

export interface Section {
  group: string
  title: string
  sheetWidth: number
  sheetHeight: number
  columns: number
  rows: number
  pieces: PlacedPiece[]
  pages: PageTile[]
}

/** The full layout, used by the PDF and SVG renderers. */
export interface Layout {
  paper: PaperSpec
  marginMm: number
  overlapMm: number
  printableWidth: number
  printableHeight: number
  sections: Section[]
}

// ---------------------------------------------------------------- preview shape

export type LayoutPage = PageTile

export interface LayoutPlacement {
  pieceId: string
  offsetX: number
  offsetY: number
  flipBase: number
  x: number
  y: number
  width: number
  height: number
  cutOutline: Pt[]
  cutHoles: Pt[][]
}

export interface LayoutSection {
  group: string
  title: string
  sheetWidth: number
  sheetHeight: number
  columns: number
  rows: number
  printedPages: number
  pages: LayoutPage[]
  placements: LayoutPlacement[]
}

/** The layout as the on-screen preview uses it: pieces by id instead of the pieces themselves. */
export interface PatternLayout {
  paper: PaperSpec
  marginMm: number
  printableWidth: number
  printableHeight: number
  totalPages: number
  sections: LayoutSection[]
}
