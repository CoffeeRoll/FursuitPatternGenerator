import type { Design } from '../model/design'

/**
 * Saved designs, kept in this browser's local storage (one entry per design). To move designs
 * to another browser or computer, export them as JSON and import them there.
 */

export interface DesignSummary {
  id: string
  name: string
  createdAt: string
  updatedAt: string
  /** The design's base (`Design.base`; missing means classic). */
  base?: string
}

export interface DesignRecord extends DesignSummary {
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

function designName(design: Design): string {
  const name = (typeof design.name === 'string' ? design.name : '').trim() || 'Untitled head'
  return name.slice(0, MAX_NAME)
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
      throw new Error('Browser storage is full. Delete or export some saved designs.')
    throw e
  }
}

export function listDesigns(): DesignSummary[] {
  const out: DesignSummary[] = []
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i)
    if (!key?.startsWith(PREFIX)) continue
    const rec = read(key)
    if (rec) {
      const base = (rec.design as { base?: unknown }).base
      out.push({ id: rec.id, name: rec.name, createdAt: rec.createdAt, updatedAt: rec.updatedAt, base: typeof base === 'string' ? base : undefined })
    }
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export const getDesign = (id: string): DesignRecord | null => read(PREFIX + id)

export function createDesign(design: Design): DesignRecord {
  const now = new Date().toISOString()
  const rec: DesignRecord = { id: newId(), name: designName(design), createdAt: now, updatedAt: now, design }
  write(rec)
  return rec
}

/** Overwrites a saved design; saves it as a new one when it no longer exists. */
export function updateDesign(id: string, design: Design): DesignRecord {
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
