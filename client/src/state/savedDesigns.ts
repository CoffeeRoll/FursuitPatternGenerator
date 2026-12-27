import type { Design } from '../model/design'
import { filePieces, isProjectFile, type PieceId, type ProjectFile } from './project'

/**
 * Saved projects, kept in this browser's local storage (one entry per project). To move projects to another
 * browser or computer, export them as JSON and import them there. Entries saved before projects existed hold a bare
 * head design; they read as a project with just that head.
 */

interface RecordMeta {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface DesignSummary extends RecordMeta {
  /** The head's base (`Design.base`; missing means classic). */
  base?: string
  /** The pieces the project holds. */
  pieces: PieceId[]
}

export interface DesignRecord extends RecordMeta {
  design: unknown
}

const PREFIX = 'fursuit-designer:design:'
const MAX_NAME = 80

function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID()
  const b = new Uint8Array(16)
  crypto.getRandomValues(b)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** What a saved entry holds: a project file, or a head design saved before projects. */
export type SavedData = ProjectFile | Design

function designName(data: SavedData): string {
  const name = (typeof data.name === 'string' ? data.name : '').trim() || (isProjectFile(data) ? 'Untitled project' : 'Untitled head')
  return name.slice(0, MAX_NAME)
}

function headBase(data: unknown): string | undefined {
  const head = isProjectFile(data) ? data.head : data
  const base = head && typeof head === 'object' ? (head as { base?: unknown }).base : undefined
  return typeof base === 'string' ? base : undefined
}

function read(key: string): DesignRecord | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    const rec = JSON.parse(raw) as DesignRecord
    return rec && typeof rec.id === 'string' && rec.design && typeof rec.design === 'object' ? rec : null
  } catch {
    return null
  }
}

function write(rec: DesignRecord) {
  try {
    localStorage.setItem(PREFIX + rec.id, JSON.stringify(rec))
  } catch (e) {
    if (e instanceof DOMException && /quota/i.test(e.name + e.message))
      throw new Error('Browser storage is full. Delete or export some saved projects.')
    throw e
  }
}

export function listDesigns(): DesignSummary[] {
  const out: DesignSummary[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(PREFIX)) continue
    const rec = read(key)
    if (rec) out.push({ id: rec.id, name: rec.name, createdAt: rec.createdAt, updatedAt: rec.updatedAt, base: headBase(rec.design), pieces: filePieces(rec.design) })
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export const getDesign = (id: string): DesignRecord | null => read(PREFIX + id)

export function createDesign(design: SavedData): DesignRecord {
  const now = new Date().toISOString()
  const rec: DesignRecord = { id: newId(), name: designName(design), createdAt: now, updatedAt: now, design }
  write(rec)
  return rec
}

/** Overwrites a saved design; saves it as a new one when it no longer exists. */
export function updateDesign(id: string, design: SavedData): DesignRecord {
  const existing = getDesign(id)
  if (!existing) return createDesign(design)
  const rec: DesignRecord = { ...existing, name: designName(design), updatedAt: new Date().toISOString(), design }
  write(rec)
  return rec
}

export function deleteDesign(id: string): boolean {
  const key = PREFIX + id
  if (localStorage.getItem(key) === null) return false
  localStorage.removeItem(key)
  return true
}
