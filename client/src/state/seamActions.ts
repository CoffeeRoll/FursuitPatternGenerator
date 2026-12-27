import type { EvalDart } from '../model/darts'
import type { EvalSeam, SeamLayout } from '../model/furSeams'
import type { PieceCheck } from '../pattern/buildPattern'
import type { PickTarget } from '../model/picking'
import type { SeamLayer } from '../model/regions'
import { useStore } from './store'

export { activeSeamLayer, layerLayout } from './store'

/** The start points now of the darts that start on a seam (all darts when `id` is null). */
export function dartStarts(darts: readonly EvalDart[], id: string | null = null): Record<string, [number, number]> {
  const out: Record<string, [number, number]> = {}
  for (const d of darts) if (id === null || d.start?.seam === id) out[d.id] = [d.pts[0][0], d.pts[0][1]]
  return out
}

/**
 * Remove a drawn seam (seams ending on it keep their place) or hide a built-in one. Foam darts that start on it
 * (`darts`, as evaluated now) let go of it and keep their place, in the same undo step.
 */
export function removeSeamById(id: string, layout: SeamLayout, darts: readonly EvalDart[] = []) {
  const st = useStore.getState()
  const seam = layout.byId.get(id)
  if (!seam || seam.kind === 'fixed') return
  if (seam.kind === 'builtin') {
    st.checkpoint()
    st.editBuiltinSeam(id, (e) => ({ ...e, hidden: true }))
    st.detachDarts(dartStarts(darts, id))
    return
  }
  const detach: Record<string, { start?: [number, number]; end?: [number, number] }> = {}
  for (const s of layout.seams) {
    if (s.kind !== 'custom') continue
    if (s.start?.seam === id) detach[s.id] = { ...detach[s.id], start: s.pts[0] }
    if (s.end?.seam === id) detach[s.id] = { ...detach[s.id], end: s.pts[s.pts.length - 1] }
  }
  st.removeSeam(id, detach)
  st.detachDarts(dartStarts(darts, id))
}

/** How the Seams tab draws its lines (3D view and legend). */
export const SEAM_COLORS = {
  builtin: '#2f6fd6',
  custom: '#e8590c',
  fixed: '#555555',
  hidden: '#9aa3b2',
  dangling: '#e03131',
  selected: '#f5b400',
  draft: '#e8590c',
  /** Colour seams (marking edges) and the pattern's own cuts: a dark line with a light edge. */
  colour: '#2b2622',
  colourEdge: '#f6f1e7',
  /** The centre lines that seams can end on, drawn dotted while drawing or moving seams. */
  guide: '#6f7785',
  /** The line a seam end will snap onto, under the pointer. */
  snap: '#22b8cf',
}

/** The foam layer draws its seams in browns (never the fur's blue), so the two layers are told apart at a glance. */
export const FOAM_SEAM_COLORS = { ...SEAM_COLORS, builtin: '#7a4a21', custom: '#c26a1e', draft: '#c26a1e' }

/** The other layer drawn faintly under the one edited: its own colour (fur blue, foam brown), pale, and thin. */
export const FAINT_SEAM_COLORS: Record<SeamLayer, string> = { fur: '#8aaee6', foam: '#b8916b' }

/** The stretch tint shows in the Seams tab only: always in Check, in Fur seams when "Show stretch" is on. */
export function stretchTintShown(st: { category: string; subTab: { seams?: string }; seamEditor: { showCheck: boolean } }): boolean {
  return st.category === 'seams' && (st.subTab.seams === 'check' || st.seamEditor.showCheck)
}

/**
 * The layer drawn faintly under the one edited (thin, pale, not editable): the foam's on Fur seams and the fur's on
 * Foam seams, when "Show … faintly" is on. Only a foam base has two layers; Check and the other tabs show one.
 */
export function otherLayerShown(st: {
  category: string
  subTab: { seams?: string }
  seamEditor: { showOther: boolean }
  design: { features: { baseType: string } }
}): SeamLayer | null {
  if (!st.seamEditor.showOther || st.category !== 'seams' || st.design.features.baseType !== 'foam') return null
  const sub = st.subTab.seams ?? 'layout'
  return sub === 'foam' ? 'fur' : sub === 'layout' ? 'foam' : null
}

/** Overlay colours for the seam check, by status. */
export const CHECK_TINT: Partial<Record<PieceCheck['status'], string>> = {
  snug: 'rgba(255, 196, 0, 0.42)',
  stretch: 'rgba(226, 38, 38, 0.6)',
  narrow: 'rgba(140, 70, 220, 0.5)',
  failed: 'rgba(226, 38, 38, 0.6)',
}

/** The parts sewn on as their own pieces: Paint colours them and a click in the Seams tab shows their card. */
export const SEWN_PARTS: ReadonlySet<PickTarget['kind']> = new Set(['ear', 'skirt', 'throat', 'hair', 'cheekFluff'])

/**
 * The parts in front of the head that Move seam and Draw seam reach through, to the head underneath:
 * the hair puff and cheek fluff (half see-through on the head) and the fur neck (sewn to its opening).
 * Paint and a click for a part's card still hit them.
 */
export const SEAM_PASS_THROUGH: ReadonlySet<PickTarget['kind']> = new Set(['hair', 'cheekFluff', 'skirt', 'throat'])

/** Whether a 3D object stops Move seam's and Draw seam's ray before it reaches the head. */
export function blocksSeamTools(userData: Record<string, unknown>): boolean {
  return !!userData.skin && !userData.passThrough
}

/** A selected edge of the fur round the nose is `nose#<index>`. */
export const NOSE_EDGE_PREFIX = 'nose#'

/** A row of the Seams tab's line key: one kind of line drawn on the head. */
export type SeamKeyRow = 'seam' | 'drawn' | 'fixed' | 'colour' | 'cut' | 'dart' | 'dartBad' | 'hidden' | 'open' | 'guide' | 'other'

/**
 * The rows of the Seams tab's line key, in order: the kinds of line on the head now. Seams and (on
 * the fur) colour edges are always listed; drawn seams, fixed lines (the lip line, centre seams; on
 * the foam the moving jaw's cut), the pattern's own splits (dashed, on either layer), hidden seams (dashed,
 * pale) and seams with a loose end (red) only when there are some, and the dotted centre lines while they show. The foam layer has no colour edges; it
 * lists its darts (cut, and not cut) when it has some. The other layer, when drawn faintly, comes last.
 */
export function seamKeyRows(on: {
  seams: Pick<EvalSeam, 'kind' | 'hidden'>[]
  dangling: number
  centre: boolean
  cuts: boolean
  layer?: SeamLayer
  /** The foam's darts: how many are cut, and how many are not (not on an edge, too short, or splitting the piece). */
  darts?: { cut: number; bad: number }
  /** The other layer is drawn faintly underneath (last row). */
  other?: boolean
  /** The dotted centre lines show (while drawing a seam, or with a seam's handles out). */
  guide?: boolean
}): SeamKeyRow[] {
  const fur = on.layer !== 'foam'
  const has = (kind: EvalSeam['kind'], hidden: boolean) => on.seams.some((s) => s.kind === kind && s.hidden === hidden)
  const rows: SeamKeyRow[] = ['seam']
  if (has('custom', false)) rows.push('drawn')
  if (has('fixed', false) || (fur && on.centre)) rows.push('fixed')
  if (fur) rows.push('colour')
  if (on.cuts) rows.push('cut')
  if (!fur && on.darts?.cut) rows.push('dart')
  if (!fur && on.darts?.bad) rows.push('dartBad')
  if (has('builtin', true) || has('custom', true)) rows.push('hidden')
  if (on.dangling > 0) rows.push('open')
  if (on.guide) rows.push('guide')
  if (on.other) rows.push('other')
  return rows
}

/** A selected worst-spot marker of a too-curved piece (the check's red dot) is `hot:<PieceCheck.key>`. */
export const HOT_PREFIX = 'hot:'

/** A fur piece selected in the Seams tab is `piece:<u>,<v>`: a point in it, which follows it as the seams change. */
export const PIECE_PREFIX = 'piece:'

/** The selection of the fur piece at (u, v). */
export function pieceSelection(at: [number, number]): string {
  return `${PIECE_PREFIX}${at[0].toFixed(5)},${at[1].toFixed(5)}`
}

/** The point of a selected fur piece, if the selection names one. */
export function selectedPiecePoint(selected: string | null): [number, number] | null {
  if (!selected?.startsWith(PIECE_PREFIX)) return null
  const [u, v] = selected.slice(PIECE_PREFIX.length).split(',').map(Number)
  return Number.isFinite(u) && Number.isFinite(v) ? [u, v] : null
}

/** A selected part in the Seams tab is `part:<its pick target as JSON>`. */
export const PART_PREFIX = 'part:'

/** The part a Seams tab selection names, if it names one. */
export function selectedPart(selected: string | null): PickTarget | null {
  if (!selected?.startsWith(PART_PREFIX)) return null
  try {
    const t = JSON.parse(selected.slice(PART_PREFIX.length)) as PickTarget
    return SEWN_PARTS.has(t.kind) ? t : null
  } catch {
    return null
  }
}
