import { sanitizeDesign, type Design } from '../model/design'
import { sanitizeHandpaws, type HandpawDesign } from '../handpaws/design'
import { pawsWithWearer, sanitizeWearer, wearerOf, withWearer, type Wearer } from './wearer'

/**
 * A project: everything made for one character (the head now; paws and a tail later), saved and exported as one
 * file so the pieces always travel together.
 */

export type PieceId = 'head' | 'handpaws' | 'feetpaws' | 'tail'

export interface PieceInfo {
  id: PieceId
  name: string
  blurb: string
  /** False while the piece is still to come (shown on the start page as “Coming soon”). */
  ready: boolean
}

export const PIECES: PieceInfo[] = [
  { id: 'head', name: 'Head', blurb: 'Shape, eyes, ears, hair and colours, then a foam and fur pattern or a 3D-printed base.', ready: true },
  { id: 'handpaws', name: 'Handpaws', blurb: 'Toony four-toed paws with puffy pads and claws, sewn over a glove, with finger escapes to grab things.', ready: true },
  { id: 'feetpaws', name: 'Feetpaws', blurb: 'Paws built over a pair of shoes, with toe beans.', ready: false },
  { id: 'tail', name: 'Tail', blurb: 'A tail’s shape and markings, as a fur pattern.', ready: false },
]

export const PROJECT_KIND = 'fursuit-project'
export const PROJECT_VERSION = 1
export const UNTITLED_PROJECT = 'Untitled project'
const MAX_NAME = 80

/** The project file (`.fursuit.json`), also what the browser keeps for each saved project. */
export interface ProjectFile {
  kind: typeof PROJECT_KIND
  version: number
  name: string
  /** The head, or null while the project has no head yet. */
  head: Design | null
  /** The handpaws, when the project has them. */
  handpaws?: HandpawDesign | null
  /** The wearer's measurements (files from before they were kept take them from the head and paws). */
  wearer?: Wearer
  /** Pieces this version doesn't know yet (from a newer file), kept so saving loses nothing. */
  [piece: string]: unknown
}

/** A project as the app holds it: the head design always exists, `started` says which pieces are part of it. */
export interface Project {
  name: string
  head: Design | null
  handpaws: HandpawDesign | null
  /** The wearer's measurements; the head and paws above are already sized for them. */
  wearer: Wearer
  started: Partial<Record<PieceId, boolean>>
  /** Unknown pieces from the file, written back unchanged. */
  extra: Record<string, unknown>
}

export function projectName(name: unknown): string {
  const n = (typeof name === 'string' ? name : '').trim()
  return (n || UNTITLED_PROJECT).slice(0, MAX_NAME)
}

export function isProjectFile(raw: unknown): raw is ProjectFile {
  return !!raw && typeof raw === 'object' && (raw as { kind?: unknown }).kind === PROJECT_KIND
}

/** A design saved before projects existed: a bare head design. */
function isLegacyDesign(raw: unknown): boolean {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false
  const d = raw as Record<string, unknown>
  return typeof d.params === 'object' || typeof d.colors === 'object' || typeof d.features === 'object'
}

const KNOWN_KEYS = new Set(['kind', 'version', 'name', 'head', 'handpaws', 'wearer'])

/**
 * Reads a project file, or a head design file from before projects (it becomes a project with that head).
 * Throws when the data is neither.
 */
export function readProject(raw: unknown): Project {
  if (isProjectFile(raw)) {
    const extra: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(raw)) if (!KNOWN_KEYS.has(k) && v != null) extra[k] = v
    const head = raw.head && typeof raw.head === 'object' ? sanitizeDesign(raw.head) : null
    const handpaws = raw.handpaws && typeof raw.handpaws === 'object' ? sanitizeHandpaws(raw.handpaws) : null
    const name = projectName(raw.name)
    const wearer = sanitizeWearer(raw.wearer, wearerOf(head, handpaws)) ?? wearerOf(head, handpaws)
    return {
      name,
      head: head ? withWearer({ ...head, name }, wearer) : null,
      handpaws: handpaws && pawsWithWearer(handpaws, wearer),
      wearer,
      started: { head: !!head, handpaws: !!handpaws },
      extra,
    }
  }
  if (isLegacyDesign(raw)) {
    const head = sanitizeDesign(raw)
    const name = projectName(head.name)
    return { name, head: { ...head, name }, handpaws: null, wearer: wearerOf(head, null), started: { head: true }, extra: {} }
  }
  throw new Error('This is not a fursuit project or design file.')
}

/**
 * The file for a project: each piece only when it has been started, and the wearer's measurements (the head's and the
 * paws' own, which the app keeps equal; pass the not-yet-started pieces too, as they hold the measurements meanwhile).
 */
export function projectFile(p: {
  name: string
  head: Design | null
  handpaws?: HandpawDesign | null
  started: Partial<Record<PieceId, boolean>>
  extra?: Record<string, unknown>
}): ProjectFile {
  const name = projectName(p.name)
  const file: ProjectFile = {
    ...(p.extra ?? {}),
    kind: PROJECT_KIND,
    version: PROJECT_VERSION,
    name,
    head: p.started.head && p.head ? { ...p.head, name } : null,
    wearer: wearerOf(p.head, p.handpaws),
  }
  if (p.started.handpaws && p.handpaws) file.handpaws = p.handpaws
  return file
}

/** Pieces a project file or legacy design holds, in start-page order. */
export function filePieces(raw: unknown): PieceId[] {
  if (isProjectFile(raw)) return PIECES.filter((p) => raw[p.id] != null).map((p) => p.id)
  return isLegacyDesign(raw) ? ['head'] : []
}

/** A safe file name for the export: “Ash the fox” → “Ash-the-fox.fursuit.json”. */
export function projectFileName(name: string): string {
  return `${projectName(name).replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '') || 'project'}.fursuit.json`
}
