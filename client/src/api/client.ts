import type { Design } from '../model/design'
import type { PresetVariants } from '../model/baseStyle'
import type { PatternPiece, SeamInfo } from '../pattern/buildPattern'

export interface PresetDto {
  id: string
  name: string
  species: string
  description: string
  baseColor: string
  design: unknown
  /** Per-style changes for the toony / realistic set of base models. */
  variants?: PresetVariants | null
}

export interface DesignSummary {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface DesignRecord extends DesignSummary {
  design: unknown
}

export interface PaperSpec {
  id: string
  name: string
  widthMm: number
  heightMm: number
}

export interface PatternRequest {
  title: string
  units: 'mm' | 'in'
  paper: { size: string; orientation: 'portrait' | 'landscape'; marginMm: number; overlapMm: number }
  groups: string[]
  pieces: PatternPiece[]
  seams: SeamInfo[]
  notes: string[]
  dimensions?: { width: number; height: number; length: number }
  /** Foam thickness (mm) the foam pieces were made for. */
  foamThickness?: number
}

export interface LayoutPage {
  label: string
  row: number
  col: number
  x0: number
  y0: number
  width: number
  height: number
  blank: boolean
}

export interface LayoutPlacement {
  pieceId: string
  offsetX: number
  offsetY: number
  flipBase: number
  x: number
  y: number
  width: number
  height: number
  cutOutline: [number, number][]
  cutHoles: [number, number][][]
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

export interface PatternLayout {
  paper: PaperSpec
  marginMm: number
  printableWidth: number
  printableHeight: number
  totalPages: number
  sections: LayoutSection[]
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  })
  if (!res.ok) {
    let detail = `${res.status} ${res.statusText}`
    try {
      const body = await res.json()
      if (body?.title) detail = body.title
      if (body?.errors) detail += ': ' + Object.values(body.errors).flat().join(' ')
    } catch {
      /* ignore */
    }
    throw new Error(detail)
  }
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}

async function download(url: string, body: unknown, fallbackName: string) {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
  const blob = await res.blob()
  const cd = res.headers.get('Content-Disposition') ?? ''
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(cd)
  const name = m ? decodeURIComponent(m[1]) : fallbackName
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
}

export const api = {
  presets: () => request<PresetDto[]>('/api/presets'),
  papers: () => request<PaperSpec[]>('/api/papers'),
  listDesigns: () => request<DesignSummary[]>('/api/designs'),
  getDesign: (id: string) => request<DesignRecord>(`/api/designs/${id}`),
  createDesign: (design: Design) =>
    request<DesignRecord>('/api/designs', { method: 'POST', body: JSON.stringify({ name: design.name, design }) }),
  updateDesign: (id: string, design: Design) =>
    request<DesignRecord>(`/api/designs/${id}`, { method: 'PUT', body: JSON.stringify({ name: design.name, design }) }),
  deleteDesign: (id: string) => request<void>(`/api/designs/${id}`, { method: 'DELETE' }),
  layout: (req: PatternRequest) => request<PatternLayout>('/api/patterns/layout', { method: 'POST', body: JSON.stringify(req) }),
  downloadPdf: (req: PatternRequest) => download('/api/patterns/pdf', req, 'pattern.pdf'),
  downloadSvg: (req: PatternRequest) => download('/api/patterns/svg', req, 'pattern.svg'),
}
