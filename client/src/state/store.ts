import { SHAPE_PRESETS, emptyDetails, newDetailId, type DetailLayer, type DetailShape, type Details, type SculptMap } from '../model/details'
import type { BrushTool } from '../model/sculpt'
import { create } from 'zustand'
import {
  type BeakSettings,
  type Design,
  type DesignColors,
  type DesignFeatures,
  type NeckSkirt,
  type Hair,
  type CheekFluff,
  type EarFur,
  type EarSide,
  type EarSideShape,
  earSideShape,
  type DesignFur,
  type FurFill,
  type FurSeam,
  type Marking,
  type SeamEdit,
  type MarkingType,
  createMarking,
  defaultFurLayout,
  defaultFoamLayout,
  emptySeamEdit,
  sanitizeDesign,
  storedFoamLayout,
  type FoamDart,
  type FoamLayout,
} from '../model/design'
import { FOAM_JAW_FIXED, type SeamLayer } from '../model/regions'
import { blankEdits } from '../model/furSeams'
import { type HeadParams, type ParamKey } from '../model/params'
import { initialRealisticQuality } from '../viewTools'
import type { FurCheck, PatternResult } from '../pattern/buildPattern'
import type { PrintResult } from '../print/buildPrint'
import type { PickScope, PickTarget } from '../model/picking'
import type { EarFluff } from '../model/earWrap'
import type { PatternLayout } from '../printout'
import { projectFile, projectName, readProject, UNTITLED_PROJECT, type PieceId, type Project } from './project'
import { defaultHandpaws, type HandpawDesign } from '../handpaws/design'
import { defaultWearer, pawsWithWearer, wearerOf, withWearer, type Wearer } from './wearer'
import { newHeadDesign } from '../model/headShapeChoice'
import type { HandpawPattern } from '../handpaws/pattern'

/** `start`: the start page (continue, import or start a project, then choose a piece); the rest are the designer's steps. */
export type Page = 'start' | 'design' | 'pattern' | 'print'

/** The start page's two steps: open a project, then pick the piece to design. */
export type StartStep = 'project' | 'wearer' | 'pieces'
/** The parts of the editor's side panel, one per part of the head (plus start, colour, seams and fit). */
/** Head › Details: the tool in hand, the selected shape, the brush and the layer new work goes on. */
export interface DetailEditorState {
  selected: string | null
  brush: BrushTool
  /** The brush's radius and the height a stamp adds at its middle (mm). */
  size: number
  strength: number
  layer: DetailLayer
}

/** The Details tab's tool on the 3D view: placing shapes or sculpting; null on every other tab and while a seam tool is in hand. */
export function detailMode(st: { category: string; subTab: { details?: string }; tool: string }): 'shapes' | 'sculpt' | null {
  if (st.category !== 'details' || st.tool !== 'orbit') return null
  return st.subTab.details === 'sculpt' ? 'sculpt' : 'shapes'
}

/**
 * Where new shapes start on the head, as (u, v), when no place was worked out from the head itself
 * (see newShapeSpot): on the brow, on the cheek, on the forehead and on the jowl.
 */
const NEW_SHAPE_SPOTS: [number, number][] = [
  [0.7, 0.49],
  [1.75, 0.45],
  [0.3, 0.58],
  [1.95, 0.22],
]

/** A design with these details, or without the field when there are none left. */
function withDetails(d: Design, details: Details | undefined): Design {
  if (details && (details.shapes.length || details.sculpt.base || details.sculpt.added)) return { ...d, details }
  const { details: _gone, ...rest } = d
  return rest
}

export type Category = 'start' | 'head' | 'muzzle' | 'eyes' | 'ears' | 'hair' | 'details' | 'color' | 'seams' | 'fit'

export type SeamTool = 'select' | 'draw' | 'fill' | 'dart'

/** What a click or drag on the 3D view does: orbit (and click a part to edit it), paint, draw or move seams. */
export type ViewTool = 'orbit' | 'paint' | 'draw' | 'move' | 'dart'

/** The seam editor's own tool for a view tool. */
/** The editor tab a click on each kind of part opens (and the sub-tab, when one fits best). */
export const PICK_CATEGORY: Partial<Record<PickTarget['kind'], [Category, string?]>> = {
  ear: ['ears'],
  eye: ['eyes', 'look'],
  nose: ['muzzle', 'nose'],
  hair: ['hair', 'hair'],
  cheekFluff: ['head', 'cheeks'],
  skirt: ['hair', 'neck'],
  throat: ['hair', 'neck'],
}

export const SEAM_TOOL: Record<ViewTool, SeamTool> = { orbit: 'select', paint: 'fill', draw: 'draw', move: 'select', dart: 'dart' }

/** Fur seam editor state (not saved with the design). */
export interface SeamEditorState {
  tool: SeamTool
  /** Selected seam id. */
  selected: string | null
  /** New seams are mirrored onto the other side. */
  mirror: boolean
  fillColor: string
  fillMirror: boolean
  /** Pile the paint tool gives a piece (mm); null keeps the piece's pile. */
  fillPile: number | null
  /** Fill tool removes fills instead of adding them. */
  erase: boolean
  /** Tint the pieces by the seam check. */
  showCheck: boolean
  /** The layer Seams › Check shows: the one shown last (Fur seams or Foam seams), or the one picked there. */
  checkLayer: SeamLayer
  /**
   * Fur seams and Foam seams also draw the other layer's seams thin and pale, not editable (foam base only).
   * Off at first; kept for the session (not in the design).
   */
  showOther: boolean
}

/** The stored seam check of a layer: the fur's (also what the status chips read) or the foam's. */
export function storedCheck(st: Pick<State, 'furCheck' | 'foamCheck'>, layer: SeamLayer): State['furCheck'] {
  return layer === 'foam' ? st.foamCheck : st.furCheck
}

/**
 * Seams › Foam seams on a printed base: the shell has no seams, so the sub-tab shows only its note and the bare
 * printed shell, and nothing on the 3D view edits there (Orbit only).
 */
export function printedFoamTab(st: { category: string; subTab: { seams?: string }; design: { features: { baseType: string } } }): boolean {
  return st.category === 'seams' && st.subTab.seams === 'foam' && st.design.features.baseType !== 'foam'
}

/** The tool working on the 3D view: Orbit on a printed base's Foam seams sub-tab, else the one picked. */
export function viewTool(st: Pick<State, 'tool' | 'category' | 'subTab' | 'design'>): ViewTool {
  return printedFoamTab(st) ? 'orbit' : st.tool
}

/**
 * The seam layer the Seams tab shows and edits: Fur seams the fur's, Foam seams the foam base's, and
 * Check the one shown last. Everywhere else (and on a printed base, which has no foam seams) the fur's.
 */
/**
 * The tabs about the wearer: Eyes › Vision and the Fit tabs. The Wearer view (see-through head, no fur) and the Eyes
 * camera belong to them, so going to any other tab turns both off and the fur shows again.
 */
export function isWearerTab(category: Category, sub: string | undefined): boolean {
  // Start › Presets has Fit the wearer, with its own wearer toggle.
  return category === 'fit' || category === 'start' || (category === 'eyes' && sub === 'vision')
}

export function activeSeamLayer(st: {
  category: string
  subTab: { seams?: string }
  seamEditor: { checkLayer: SeamLayer }
  design: { features: { baseType: string } }
}): SeamLayer {
  if (st.category !== 'seams' || st.design.features.baseType !== 'foam') return 'fur'
  const sub = st.subTab.seams ?? 'layout'
  return sub === 'foam' ? 'foam' : sub === 'check' ? st.seamEditor.checkLayer : 'fur'
}

/** The built-in seam edits and drawn seams of one layer of a design (the foam's built-in ones when it has none). */
export function layerLayout(design: Design, layer: SeamLayer): { edits: Record<string, SeamEdit>; seams: FurSeam[] } {
  return layer === 'foam' ? (design.foamLayout ?? defaultFoamLayout()) : design.furLayout
}

/**
 * The design with one layer's built-in seam edits and drawn seams changed. The foam layout is stored only
 * while it differs from the built-in seams, so undoing every foam edit gives back the design as it was.
 */
export function withLayerLayout(
  d: Design,
  layer: SeamLayer,
  fn: (l: { edits: Record<string, SeamEdit>; seams: FurSeam[] }) => { edits: Record<string, SeamEdit>; seams: FurSeam[] },
): Design {
  if (layer === 'fur') return { ...d, furLayout: { ...d.furLayout, ...fn(d.furLayout) } }
  const cur = d.foamLayout ?? defaultFoamLayout()
  const next = fn(cur)
  return withFoamLayout(d, { ...cur, edits: next.edits, seams: next.seams })
}

/** The design with this foam layout (the key left out when it is the built-in one). */
export function withFoamLayout(d: Design, layout: FoamLayout | undefined): Design {
  const out: Design = { ...d }
  delete out.foamLayout
  const foamLayout = storedFoamLayout(layout)
  return foamLayout ? { ...out, foamLayout } : out
}
/** 'base' shows the foam or printed base, whichever the design uses. */
export type ViewMode = 'fur' | 'base'
/** 'eyes' looks out from between the wearer's eyes. */
export type CameraView = 'three-quarter' | 'front' | 'side' | 'top' | 'back' | 'eyes'

export interface ViewOptions {
  mode: ViewMode
  showSeams: boolean
  showWearer: boolean
  wireframe: boolean
  /** Moving-jaw preview angle in degrees (view only, not part of the design). */
  jawOpen: number
  /** Render the fur as real pile (shell fur) instead of flat colour. */
  fluffy: boolean
  /** Render individual hair strands, refined over many frames (slow). */
  realistic: boolean
  realisticQuality: RealisticQuality
  /** Base view: paint the foam or printed base in the design's colours instead of plain foam. */
  baseColors: boolean
  /** The ruler in the 3D views: the head's (or paw's) width, height and depth in mm. */
  ruler: boolean
}

export type RealisticQuality = 'draft' | 'standard' | 'high'

/** Progress of the realistic fur render (not saved). */
export interface RenderStatus {
  phase: 'idle' | 'building' | 'moving' | 'editing' | 'refining' | 'done'
  samples: number
  target: number
  strands: number
}

export interface PrintSettings {
  /** Wall thickness of the printed shell (mm). */
  wall: number
  /** Printer build volume (mm). */
  bed: [number, number, number]
  /** Split the head into parts that fit the build volume. */
  split: boolean
  resolution: 'draft' | 'normal' | 'fine'
  /** Inset of the shell below the finished surface, e.g. for padding (mm). */
  inset: number
  includeEars: boolean
  includeEyes: boolean
  /** Moving jaw: hinge it with M5 bolts, or printed pins and caps (no hardware, for test fits). */
  jawHinge: 'bolt' | 'pins'
  /** Remesh and smooth the head and jaw shells before export ('off' = the mesh as it was). */
  smoothing: 'off' | 'smooth' | 'extra'
}

export interface PatternSettings {
  seamAllowance: number
  units: 'mm' | 'in'
  paper: string
  orientation: 'portrait' | 'landscape'
  marginMm: number
  overlapMm: number
  groups: { fur: boolean; foam: boolean; template: boolean }
  quality: 'draft' | 'normal' | 'fine'
  /** Split pieces whose stretch exceeds this fraction (0 = never). */
  autoSplit: number
}

const HISTORY_LIMIT = 80
/** The project being worked on, kept in this browser between visits (“Continue” on the start page). */
export const AUTOSAVE_KEY = 'fursuit-designer:project'
/** Where the head being worked on was kept before projects; read once and moved into a project. */
const LEGACY_LOCAL_KEY = 'fursuit-designer:current'

/** What the browser keeps between visits: the project, its saved entry, and whether it changed since that save. */
export interface Autosave {
  project: Project
  savedId: string | null
  dirty: boolean
  updatedAt: string | null
}

function emptyProject(): Project {
  return { name: UNTITLED_PROJECT, head: null, handpaws: null, wearer: defaultWearer(), started: {}, extra: {} }
}

export function loadAutosave(): Autosave {
  try {
    const raw = localStorage.getItem(AUTOSAVE_KEY)
    if (raw) {
      const a = JSON.parse(raw) as { file?: unknown; savedId?: unknown; dirty?: unknown; updatedAt?: unknown }
      const project = readProject(a.file)
      return {
        project,
        savedId: typeof a.savedId === 'string' ? a.savedId : null,
        dirty: a.dirty === true,
        updatedAt: typeof a.updatedAt === 'string' ? a.updatedAt : null,
      }
    }
    // A head left in progress before projects existed becomes a project with that head.
    const legacy = localStorage.getItem(LEGACY_LOCAL_KEY)
    if (legacy) return { project: readProject(JSON.parse(legacy)), savedId: null, dirty: true, updatedAt: null }
  } catch {
    /* ignore */
  }
  return { project: emptyProject(), savedId: null, dirty: false, updatedAt: null }
}
interface State {
  /** The project's head (a default head while the project has none: see `started`). */
  design: Design
  /** The project's name (the head design's name follows it). */
  projectName: string
  /** The pieces that are part of the project; the rest are offered on the start page. */
  started: Partial<Record<PieceId, boolean>>
  /** Pieces from a newer project file this version can't edit, kept so saving loses nothing. */
  projectExtra: Record<string, unknown>
  /** The piece being designed. */
  piece: PieceId
  startStep: StartStep
  /** When the project in this browser last changed (for “Continue” on the start page). */
  autosavedAt: string | null
  /** The saved project's entry in this browser, if it has been saved. */
  savedId: string | null
  /** Changed since it was last saved. */
  dirty: boolean
  past: Design[]
  future: Design[]
  /** The project's handpaws (defaults while the project has none: see `started`), with their own undo history. */
  handpaws: HandpawDesign
  pawPast: HandpawDesign[]
  pawFuture: HandpawDesign[]
  /** The handpaws' pattern, made on the Pattern page. */
  pawPattern: {
    result: HandpawPattern | null
    /** `handpawKey` of the design and the seam allowance it was made with. */
    key: string | null
    layout: PatternLayout | null
    busy: boolean
    error: string | null
  }
  page: Page
  /** The side panel's category and, for each category, its open sub-tab. */
  category: Category
  subTab: Partial<Record<Category, string>>
  tool: ViewTool
  view: ViewOptions
  camera: { view: CameraView; nonce: number }
  pattern: {
    settings: PatternSettings
    result: PatternResult | null
    designKey: string | null
    layout: PatternLayout | null
    busy: boolean
    error: string | null
  }
  print: PrintSettings
  printJob: { result: PrintResult | null; designKey: string | null; busy: boolean; error: string | null }
  toast: string | null
  render: RenderStatus
  seamEditor: SeamEditorState
  /** Head › Details: what the 3D view's detail tools do. */
  detailEditor: DetailEditorState
  furCheck: { result: FurCheck | null; key: string | null; busy: boolean; cutsPending: boolean; hadCuts: boolean }
  /**
   * The check of the foam pieces (Seams › Check › Foam pieces), kept apart from the fur's, so the status chips
   * and the fur views always read a check of the fur.
   */
  foamCheck: State['furCheck']
  /** The part of the head clicked in the 3D view, for the colour and pile card. */
  pick: { target: PickTarget; scope: PickScope | null } | null

  /** Before an edit to the open piece (the head or the paws), so it can be undone. */
  checkpoint: () => void
  undo: () => void
  redo: () => void
  /** Any change to the handpaws (callers checkpoint first; slider drags do it on start). */
  editPaws: (fn: (d: HandpawDesign) => HandpawDesign) => void
  setPawPattern: (s: Partial<State['pawPattern']>) => void
  setParam: (key: ParamKey, value: number) => void
  setParams: (params: Partial<HeadParams>) => void
  setColor: (key: keyof DesignColors, value: string) => void
  setName: (name: string) => void
  setFeatures: (f: Partial<DesignFeatures>) => void
  /** Neck skirt settings (callers checkpoint first; slider drags do it on start). */
  setSkirt: (s: Partial<NeckSkirt>) => void
  setHair: (h: Partial<Hair>) => void
  setCheekFluff: (c: Partial<CheekFluff>) => void
  /** A bird's beak settings (nothing on a design without a beak). */
  setBeak: (b: Partial<BeakSettings>) => void
  setEarFluff: (c: Partial<EarFluff>) => void
  /** Fur pile settings; slider drags call checkpoint() on start themselves. */
  setFur: (f: Partial<DesignFur>) => void
  /** Ear pile (callers checkpoint first). */
  setEarFur: (f: Partial<EarFur>) => void
  /** Which ear the ear controls edit while the ears differ (UI state, not part of the design). */
  earEdit: EarSide
  setEarEdit: (side: EarSide) => void
  /**
   * Shape or angle of one ear (callers checkpoint first). The left ear's values are the head's
   * params; the right ear's go to `earRight` while it has its own, else both ears change.
   */
  setEarParams: (side: EarSide, values: Partial<EarSideShape>) => void
  /** Give the right ear its own shape (a copy of the left), or make both ears match the ear being edited. */
  setEarsMatch: (match: boolean) => void
  setPrintSettings: (s: Partial<PrintSettings>) => void
  updateMarking: (id: string, patch: Partial<Marking>) => void
  addMarking: (type: MarkingType) => void
  removeMarking: (id: string) => void
  moveMarking: (id: string, dir: -1 | 1) => void
  /** Load a head into the project (a preset, or a reloaded head shape); `savedId` replaces the saved entry when given. */
  loadDesign: (design: unknown, savedId?: string | null) => void
  /** Open a project (or a head file from before projects) and go to its pieces; throws on data that's neither. */
  loadProject: (raw: unknown, savedId?: string | null) => void
  /** Start an empty project (for the same wearer) and go to its measurements. */
  newProject: (name?: string) => void
  /** Change the wearer's measurements: every piece (and its undo history) is sized for them. */
  setWearer: (w: Partial<Wearer>) => void
  /** Design one of the project's pieces (adding it to the project if new). */
  openPiece: (piece: PieceId) => void
  /** Back to the start page, at one of its steps. */
  goStart: (step: StartStep) => void
  /** Any change to the design (callers checkpoint first; slider drags do it on start). */
  editDesign: (fn: (d: Design) => Design) => void
  setPick: (p: State['pick']) => void
  setPage: (p: Page) => void
  /** Open a category of the side panel (and one of its sub-tabs). */
  setCategory: (c: Category, sub?: string) => void
  setTool: (t: ViewTool) => void
  setView: (v: Partial<ViewOptions>) => void
  setRender: (r: Partial<RenderStatus>) => void
  setCamera: (v: CameraView) => void
  setPatternSettings: (s: Partial<PatternSettings>) => void
  setPatternState: (s: Partial<State['pattern']>) => void
  setPrintJob: (s: Partial<State['printJob']>) => void
  markSaved: (id: string) => void
  showToast: (msg: string | null) => void
  setSeamEditor: (s: Partial<SeamEditorState>) => void
  setDetailEditor: (s: Partial<DetailEditorState>) => void
  /** Adds one of the offered shapes (see SHAPE_PRESETS) on the editor's layer and selects it. */
  /** Add a shape from a preset, at (u, v) when given (else at the next of the usual places). */
  addDetail: (preset: string, at?: [number, number] | null) => void
  setDetail: (id: string, patch: Partial<DetailShape>) => void
  removeDetail: (id: string) => void
  /** Takes a layer's sculpting away (its placed shapes stay). */
  clearSculpt: (layer: DetailLayer) => void
  /**
   * A brush stroke's height map for a layer. While the stroke runs it only changes the design (no
   * save for every stamp); `done` saves it.
   */
  sculptTo: (layer: DetailLayer, map: SculptMap, done: boolean) => void
  /** Updates the stored check of a layer (default the fur's). */
  setFurCheck: (s: Partial<State['furCheck']>, layer?: SeamLayer) => void
  /** Change a built-in seam (callers checkpoint before a drag). */
  editBuiltinSeam: (id: string, fn: (e: SeamEdit) => SeamEdit) => void
  resetBuiltinSeam: (id: string) => void
  addSeam: (seam: FurSeam) => void
  /** Adds several drawn seams to the active layer in one undo step (Check › Keep as a seam). */
  addSeams: (seams: FurSeam[]) => void
  /** Change a drawn seam (callers checkpoint before a drag). */
  updateSeam: (id: string, fn: (s: FurSeam) => FurSeam) => void
  /** Remove drawn seams; `detach` gives seams whose ends sat on them their current end points. */
  removeSeam: (id: string, detach: Record<string, { start?: [number, number]; end?: [number, number] }>) => void
  addFill: (fill: FurFill, replace: string[]) => void
  removeFills: (ids: string[]) => void
  /** Change a fill (callers checkpoint first). */
  updateFill: (id: string, patch: Partial<FurFill>) => void
  resetFurLayout: () => void
  /**
   * Start the active layer's seams from scratch: every built-in seam removed, the drawn seams (and the fur's fills
   * and piece names, or the foam's darts) gone. One undo step.
   */
  clearSeamLayout: () => void
  /** Give a drawn seam of the active layer its own name (null: back to "Seam n"). One undo step. */
  renameSeam: (id: string, name: string | null) => void
  /** The fur's fills after a change made elsewhere (naming a piece, painting it): one undo step. */
  setFurFills: (fills: FurFill[]) => void
  /** The foam layout becomes this one (Arrange seams for less curve): one undo step. */
  setFoamLayout: (layout: FoamLayout) => void
  /** Back to the built-in foam seams (the design then builds its foam exactly as before the foam layout). */
  resetFoamLayout: () => void
  /**
   * The foam seams become the fur's (built-in edits and drawn seams; not fills or marking edges): one undo step.
   * The darts stay; one whose seam the copy removes or hides keeps its place (`dartStarts`: each dart's start now).
   */
  copyFurSeamsToFoam: (dartStarts?: Record<string, [number, number]>) => void
  /** Add a foam dart: one undo step. */
  addDart: (dart: FoamDart) => void
  /** Change a foam dart (callers checkpoint before a drag). */
  updateDart: (id: string, fn: (d: FoamDart) => FoamDart) => void
  /** Remove a foam dart: one undo step. */
  removeDart: (id: string) => void
  /**
   * Darts let go of the seam they start on and keep their place (`starts`: each one's start point now). No
   * checkpoint: it is part of the edit that removes or hides that seam.
   */
  detachDarts: (starts: Record<string, [number, number]>) => void
}

/** The design with the foam layout's darts changed (the layout stored only while it differs from the built-in). */
/** A new head for this wearer: the generic Toony head, sized for them. */
function newHead(wearer: Wearer, name: string): Design {
  return newHeadDesign({ circumference: wearer.headCircumference, eyeSpacing: wearer.eyeSpacing }, name)
}

function withFoamDarts(d: Design, fn: (darts: FoamDart[]) => FoamDart[]): Design {
  const cur = d.foamLayout ?? defaultFoamLayout()
  return withFoamLayout(d, { ...cur, darts: fn(cur.darts) })
}

/** A dart detached from its seam at this point. */
function detachedDart(t: FoamDart, at: [number, number] | undefined): FoamDart {
  const points = t.points.slice()
  if (at) points[0] = [at[0], at[1]]
  return { ...t, points, start: null }
}

/** The project as a file: what “Save” keeps and “Export” writes. */
export function currentProjectFile(st: Pick<State, 'design' | 'handpaws' | 'projectName' | 'started' | 'projectExtra'>) {
  return projectFile({ name: st.projectName, head: st.design, handpaws: st.handpaws, started: st.started, extra: st.projectExtra })
}

const initial = loadAutosave()

export const useStore = create<State>((set, get) => {
  /** Keep the project in this browser; `patch` is the state about to be set. */
  const persist = (patch: Partial<State> = {}) => {
    const st = { ...get(), ...patch }
    const updatedAt = new Date().toISOString()
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ file: currentProjectFile(st), savedId: st.savedId, dirty: st.dirty, updatedAt }))
      localStorage.removeItem(LEGACY_LOCAL_KEY)
    } catch {
      /* ignore quota errors */
    }
    return updatedAt
  }
  const edit = (fn: (d: Design) => Design) => {
    const patch = { design: fn(get().design), dirty: true }
    set({ ...patch, autosavedAt: persist(patch) })
  }
  const pawsUndo = (dir: 'undo' | 'redo') => {
    const { pawPast, pawFuture, handpaws } = get()
    const to = dir === 'undo' ? pawPast[pawPast.length - 1] : pawFuture[0]
    if (!to) return
    const patch: Partial<State> =
      dir === 'undo'
        ? { handpaws: to, pawPast: pawPast.slice(0, -1), pawFuture: [structuredClone(handpaws), ...pawFuture], dirty: true }
        : { handpaws: to, pawPast: [...pawPast, structuredClone(handpaws)], pawFuture: pawFuture.slice(1), dirty: true }
    set({ ...patch, autosavedAt: persist(patch) })
  }
  const freshPawPattern = (): State['pawPattern'] => ({ result: null, key: null, layout: null, busy: false, error: null })
  return {
    design: initial.project.head ? withWearer(initial.project.head, initial.project.wearer) : newHead(initial.project.wearer, initial.project.name),
    projectName: initial.project.name,
    started: initial.project.started,
    projectExtra: initial.project.extra,
    piece: 'head',
    startStep: 'project',
    autosavedAt: initial.updatedAt,
    savedId: initial.savedId,
    dirty: initial.dirty,
    past: [],
    future: [],
    handpaws: pawsWithWearer(initial.project.handpaws ?? defaultHandpaws(initial.project.head), initial.project.wearer),
    pawPast: [],
    pawFuture: [],
    pawPattern: freshPawPattern(),
    page: 'start',
    category: 'start',
    subTab: {},
    tool: 'orbit',
    view: { mode: 'fur', showSeams: true, showWearer: false, wireframe: false, jawOpen: 0, fluffy: true, realistic: false, realisticQuality: initialRealisticQuality(), baseColors: false, ruler: false },
    render: { phase: 'idle', samples: 0, target: 0, strands: 0 },
    camera: { view: 'three-quarter', nonce: 0 },
    pattern: {
      settings: {
        seamAllowance: 6.35,
        units: 'in',
        paper: 'letter',
        orientation: 'portrait',
        marginMm: 10,
        overlapMm: 0,
        groups: { fur: true, foam: true, template: true },
        quality: 'normal',
        autoSplit: 0.12,
      },
      result: null,
      designKey: null,
      layout: null,
      busy: false,
      error: null,
    },
    print: { wall: 2.4, bed: [220, 220, 250], split: true, resolution: 'normal', inset: 0, includeEars: true, includeEyes: true, jawHinge: 'bolt', smoothing: 'smooth' },
    printJob: { result: null, designKey: null, busy: false, error: null },
    toast: null,
    seamEditor: { tool: 'select', selected: null, mirror: true, fillColor: '#f4efe6', fillMirror: true, fillPile: null, erase: false, showCheck: false, checkLayer: 'fur', showOther: false },
    furCheck: { result: null, key: null, busy: false, cutsPending: false, hadCuts: false },
    foamCheck: { result: null, key: null, busy: false, cutsPending: false, hadCuts: false },
    pick: null,

    checkpoint: () => {
      if (get().piece === 'handpaws') {
        const { handpaws, pawPast } = get()
        const last = pawPast[pawPast.length - 1]
        if (last && JSON.stringify(last) === JSON.stringify(handpaws)) return
        set({ pawPast: [...pawPast.slice(-HISTORY_LIMIT + 1), structuredClone(handpaws)], pawFuture: [] })
        return
      }
      const { design, past } = get()
      const last = past[past.length - 1]
      if (last && JSON.stringify(last) === JSON.stringify(design)) return
      set({ past: [...past.slice(-HISTORY_LIMIT + 1), structuredClone(design)], future: [] })
    },
    undo: () => {
      if (get().piece === 'handpaws') return pawsUndo('undo')
      const { past, design, future } = get()
      const prev = past[past.length - 1]
      if (!prev) return
      // The name is the project's (setName keeps the head's in step): undo doesn't rename it.
      const patch = { design: { ...prev, name: design.name }, past: past.slice(0, -1), future: [structuredClone(design), ...future], dirty: true }
      set({ ...patch, autosavedAt: persist(patch) })
    },
    redo: () => {
      if (get().piece === 'handpaws') return pawsUndo('redo')
      const { past, design, future } = get()
      const next = future[0]
      if (!next) return
      const patch = { design: { ...next, name: design.name }, past: [...past, structuredClone(design)], future: future.slice(1), dirty: true }
      set({ ...patch, autosavedAt: persist(patch) })
    },
    editPaws: (fn) => {
      const patch = { handpaws: fn(get().handpaws), dirty: true }
      set({ ...patch, autosavedAt: persist(patch) })
    },
    setPawPattern: (s) => set({ pawPattern: { ...get().pawPattern, ...s } }),
    setParam: (key, value) => edit((d) => ({ ...d, params: { ...d.params, [key]: value } })),
    setParams: (params) => edit((d) => ({ ...d, params: { ...d.params, ...params } })),
    setColor: (key, value) => edit((d) => ({ ...d, colors: { ...d.colors, [key]: value } })),
    setName: (name) => {
      const patch = { projectName: name, design: { ...get().design, name }, dirty: true }
      set({ ...patch, autosavedAt: persist(patch) })
    },
    setFeatures: (f) => {
      get().checkpoint()
      edit((d) => ({ ...d, features: { ...d.features, ...f } }))
    },
    setFur: (f) => edit((d) => ({ ...d, fur: { ...d.fur, ...f } })),
    setSkirt: (k) => edit((d) => ({ ...d, skirt: { ...d.skirt, ...k } })),
    setHair: (k) => edit((d) => ({ ...d, hair: { ...d.hair, ...k } })),
    setCheekFluff: (k) => edit((d) => ({ ...d, cheekFluff: { ...d.cheekFluff, ...k } })),
    setBeak: (b) => edit((d) => (d.beak ? { ...d, beak: { ...d.beak, ...b } } : d)),
    setEarFluff: (k) => edit((d) => ({ ...d, earFluff: { ...d.earFluff, ...k } })),
    setEarFur: (f) => edit((d) => ({ ...d, earFur: { ...d.earFur, ...f } })),
    earEdit: 'left',
    setEarEdit: (side) => set({ earEdit: side }),
    setEarParams: (side, values) =>
      edit((d) =>
        side === 'right' && d.earRight
          ? { ...d, earRight: { ...d.earRight, ...values } }
          : { ...d, params: { ...d.params, ...values } },
      ),
    setEarsMatch: (match) => {
      const d = get().design
      if (match === !d.earRight) return
      get().checkpoint()
      if (match) {
        // Keep the ear being edited.
        const keep = get().earEdit === 'right' && d.earRight ? d.earRight : null
        edit((x) => ({ ...x, params: keep ? { ...x.params, ...keep } : x.params, earRight: null }))
        set({ earEdit: 'left' })
      } else edit((x) => ({ ...x, earRight: earSideShape(x.params) }))
    },
    setPrintSettings: (s) => set({ print: { ...get().print, ...s } }),
    updateMarking: (id, patch) =>
      edit((d) => ({ ...d, markings: d.markings.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),
    addMarking: (type) => {
      get().checkpoint()
      edit((d) => ({ ...d, markings: [...d.markings, createMarking(type, type === 'mask' ? '#2a2626' : '#f4efe6')] }))
    },
    removeMarking: (id) => {
      get().checkpoint()
      edit((d) => ({ ...d, markings: d.markings.filter((m) => m.id !== id) }))
    },
    moveMarking: (id, dir) => {
      get().checkpoint()
      edit((d) => {
        const i = d.markings.findIndex((m) => m.id === id)
        const j = i + dir
        if (i < 0 || j < 0 || j >= d.markings.length) return d
        const list = d.markings.slice()
        ;[list[i], list[j]] = [list[j], list[i]]
        return { ...d, markings: list }
      })
    },
    loadDesign: (raw, savedId) => {
      get().checkpoint()
      const st = get()
      // A preset or another head shape, for the same wearer.
      const d = withWearer(sanitizeDesign(raw), wearerOf(st.design, st.handpaws))
      // An untitled project takes the preset's name; a named one keeps its name.
      const untitled = st.projectName.trim() === '' || st.projectName === UNTITLED_PROJECT
      const name = untitled && d.name.trim() ? projectName(d.name) : st.projectName
      const id = savedId === undefined ? st.savedId : savedId
      const patch: Partial<State> = {
        design: { ...d, name },
        projectName: name,
        started: { ...st.started, head: true },
        savedId: id,
        // A saved project now differs from its save; an unsaved one is simply new.
        dirty: id !== null && savedId === undefined,
        pick: null,
      }
      set({ ...patch, autosavedAt: persist(patch) })
    },
    loadProject: (raw, savedId = null) => {
      const p = readProject(raw)
      const patch: Partial<State> = {
        design: p.head ? withWearer(p.head, p.wearer) : newHead(p.wearer, p.name),
        handpaws: pawsWithWearer(p.handpaws ?? defaultHandpaws(p.head), p.wearer),
        projectName: p.name,
        started: p.started,
        projectExtra: p.extra,
        savedId,
        dirty: false,
        past: [],
        future: [],
        pawPast: [],
        pawFuture: [],
        pawPattern: freshPawPattern(),
        pick: null,
        page: 'start',
        startStep: 'pieces',
        category: 'start',
      }
      set({ ...patch, autosavedAt: persist(patch) })
    },
    newProject: (name) => {
      // Usually the same person: the new project starts with the measurements it had (they're asked for next).
      const st = get()
      const wearer = wearerOf(st.design, st.handpaws)
      const patch: Partial<State> = {
        design: newHead(wearer, projectName(name)),
        handpaws: pawsWithWearer(defaultHandpaws(), wearer),
        projectName: projectName(name),
        started: {},
        projectExtra: {},
        savedId: null,
        dirty: false,
        past: [],
        future: [],
        pawPast: [],
        pawFuture: [],
        pawPattern: freshPawPattern(),
        pick: null,
        page: 'start',
        startStep: 'wearer',
        category: 'start',
      }
      set({ ...patch, autosavedAt: persist(patch) })
    },
    setWearer: (w) => {
      const st = get()
      const wearer = { ...wearerOf(st.design, st.handpaws), ...w }
      const head = (d: Design) => withWearer(d, wearer)
      const paws = (d: HandpawDesign) => pawsWithWearer(d, wearer)
      const design = head(st.design)
      const handpaws = paws(st.handpaws)
      if (design === st.design && handpaws === st.handpaws) return
      // The history too, so Undo in a piece doesn't bring back the old measurements.
      const patch: Partial<State> = {
        design,
        handpaws,
        past: st.past.map(head),
        future: st.future.map(head),
        pawPast: st.pawPast.map(paws),
        pawFuture: st.pawFuture.map(paws),
        dirty: true,
      }
      set({ ...patch, autosavedAt: persist(patch) })
    },
    openPiece: (piece) => {
      const st = get()
      const isNew = !st.started[piece]
      const patch: Partial<State> = { piece, page: 'design', started: { ...st.started, [piece]: true } }
      // A new head starts at Start › Presets; a head already under way opens where it was left.
      const wearer = wearerOf(st.design, st.handpaws)
      if (isNew && piece === 'head') {
        patch.category = 'start'
        patch.design = newHead(wearer, st.projectName)
        patch.past = []
        patch.future = []
      }
      // New paws take the head's colours and pile when the project has a head.
      if (isNew && piece === 'handpaws') {
        patch.handpaws = pawsWithWearer(defaultHandpaws(st.started.head ? st.design : null), wearer)
        patch.pawPast = []
        patch.pawFuture = []
        patch.pawPattern = freshPawPattern()
      }
      if (isNew) patch.dirty = st.dirty || st.savedId !== null
      set({ ...patch, autosavedAt: isNew ? persist(patch) : st.autosavedAt })
    },
    goStart: (startStep) => set({ page: 'start', startStep }),
    editDesign: (fn) => edit(fn),
    setPick: (pick) => set({ pick }),
    setPage: (page) => set({ page }),
    setCategory: (category, sub) => {
      const st = get()
      const subTab = sub ? { ...st.subTab, [category]: sub } : st.subTab
      // The seams category edits seams: hand it the move tool if no other tool is on.
      let tool: ViewTool = category === 'seams' && st.tool === 'orbit' ? 'move' : category !== 'seams' && st.category === 'seams' && st.tool === 'move' ? 'orbit' : st.tool
      // Fur seams and Foam seams each set the layer Check shows; a seam selected on the other layer is let go.
      const seamSub = category === 'seams' ? subTab.seams : undefined
      const checkLayer: SeamLayer = seamSub === 'foam' ? 'foam' : seamSub === 'layout' ? 'fur' : st.seamEditor.checkLayer
      const before = activeSeamLayer(st)
      const after = activeSeamLayer({ ...st, category, subTab, seamEditor: { ...st.seamEditor, checkLayer } })
      // Foam has no colours: Paint gives way to Move seam there.
      if (after === 'foam' && tool === 'paint') tool = 'move'
      // Darts are cut in the foam only: Add dart gives way to Move seam (or Orbit off the Seams tab) elsewhere.
      if (after !== 'foam' && tool === 'dart') tool = category === 'seams' ? 'move' : 'orbit'
      // A printed base's Foam seams sub-tab has nothing to edit: Orbit only.
      if (printedFoamTab({ category, subTab, design: st.design })) tool = 'orbit'
      // The Details tab has its own tools on the 3D view.
      if (category === 'details') tool = 'orbit'
      const selected = before === after ? st.seamEditor.selected : null
      // Leaving the wearer's tabs: the fur comes back (no Wearer view, and the Eyes camera gives way to the ¾ view).
      const wearer = isWearerTab(category, subTab[category])
      const view = !wearer && st.view.showWearer ? { ...st.view, showWearer: false } : st.view
      const camera = !wearer && st.camera.view === 'eyes' ? { view: 'three-quarter' as const, nonce: st.camera.nonce + 1 } : st.camera
      set({ category, subTab, tool, view, camera, seamEditor: { ...st.seamEditor, tool: SEAM_TOOL[tool], checkLayer, selected } })
    },
    setTool: (tool) => {
      const st = get()
      // Paint is for the fur colours: the foam layer has none.
      if (tool === 'paint' && activeSeamLayer(st) === 'foam') return
      // Darts are cut in the foam base only.
      if (tool === 'dart' && activeSeamLayer(st) !== 'foam') return
      // A printed base's Foam seams sub-tab has no seams to move or draw, and the fur is not shown there.
      if (tool !== 'orbit' && printedFoamTab(st)) return
      set({ tool, pick: null, seamEditor: { ...st.seamEditor, tool: SEAM_TOOL[tool], selected: tool === 'move' ? st.seamEditor.selected : null } })
    },
    setView: (v) => set({ view: { ...get().view, ...v } }),
    setRender: (r) => {
      const cur = get().render
      if ((Object.keys(r) as (keyof RenderStatus)[]).some((k) => r[k] !== cur[k])) set({ render: { ...cur, ...r } })
    },
    setCamera: (view) => set({ camera: { view, nonce: get().camera.nonce + 1 } }),
    setPatternSettings: (s) =>
      set({ pattern: { ...get().pattern, settings: { ...get().pattern.settings, ...s }, layout: null } }),
    setPatternState: (s) => set({ pattern: { ...get().pattern, ...s } }),
    setPrintJob: (s) => set({ printJob: { ...get().printJob, ...s } }),
    markSaved: (id) => {
      const patch = { savedId: id, dirty: false }
      set({ ...patch, autosavedAt: persist(patch) })
    },
    showToast: (toast) => set({ toast }),
    setSeamEditor: (e) => set({ seamEditor: { ...get().seamEditor, ...e } }),
    detailEditor: { selected: null, brush: 'raise', size: 22, strength: 1.5, layer: 'base' },
    setDetailEditor: (e) => set({ detailEditor: { ...get().detailEditor, ...e } }),
    addDetail: (preset, at) => {
      const p = SHAPE_PRESETS.find((x) => x.id === preset) ?? SHAPE_PRESETS[0]
      const { design, detailEditor } = get()
      const details = design.details ?? emptyDetails()
      const id = newDetailId(details.shapes.map((s) => s.id))
      const layer = detailEditor.layer
      // Each new shape starts at a place of its own (brow, cheek, forehead, jowl), to be dragged from there.
      const [u, v] = at ?? NEW_SHAPE_SPOTS[details.shapes.length % NEW_SHAPE_SPOTS.length]
      const shape: DetailShape = { id, name: p.label, layer, u, v, mirror: true, ...p.shape, height: layer === 'added' ? Math.abs(p.shape.height) : p.shape.height }
      get().checkpoint()
      edit((d) => ({ ...d, details: { ...details, shapes: [...details.shapes, shape] } }))
      set({ detailEditor: { ...get().detailEditor, selected: id } })
    },
    setDetail: (id, patch) =>
      edit((d) => {
        if (!d.details) return d
        const shapes = d.details.shapes.map((s) => {
          if (s.id !== id) return s
          const next = { ...s, ...patch }
          // Added material only raises.
          return next.layer === 'added' && next.height < 0 ? { ...next, height: -next.height } : next
        })
        return { ...d, details: { ...d.details, shapes } }
      }),
    removeDetail: (id) => {
      get().checkpoint()
      edit((d) => withDetails(d, d.details && { ...d.details, shapes: d.details.shapes.filter((s) => s.id !== id) }))
      if (get().detailEditor.selected === id) set({ detailEditor: { ...get().detailEditor, selected: null } })
    },
    sculptTo: (layer, map, done) => {
      const d = get().design
      const details = d.details ?? emptyDetails()
      const sculpt = { ...details.sculpt, [layer]: map }
      // A stroke that leaves nothing (all erased) takes the layer's map away.
      if (done && !map.some((h) => h !== 0)) delete sculpt[layer]
      const design = withDetails(d, { ...details, sculpt })
      if (done) edit(() => design)
      else set({ design, dirty: true })
    },
    clearSculpt: (layer) => {
      get().checkpoint()
      edit((d) => {
        if (!d.details) return d
        const sculpt = { ...d.details.sculpt }
        delete sculpt[layer]
        return withDetails(d, { ...d.details, sculpt })
      })
    },
    setFurCheck: (c, layer = 'fur') =>
      set(layer === 'foam' ? { foamCheck: { ...get().foamCheck, ...c } } : { furCheck: { ...get().furCheck, ...c } }),
    editBuiltinSeam: (id, fn) =>
      edit((d) =>
        withLayerLayout(d, activeSeamLayer(get()), (l) => ({ ...l, edits: { ...l.edits, [id]: fn(structuredClone(l.edits[id] ?? emptySeamEdit())) } })),
      ),
    resetBuiltinSeam: (id) => {
      get().checkpoint()
      edit((d) =>
        withLayerLayout(d, activeSeamLayer(get()), (l) => {
          const edits = { ...l.edits }
          delete edits[id]
          return { ...l, edits }
        }),
      )
    },
    addSeam: (seam) => {
      get().checkpoint()
      edit((d) => withLayerLayout(d, activeSeamLayer(get()), (l) => ({ ...l, seams: [...l.seams, seam] })))
    },
    addSeams: (seams) => {
      if (!seams.length) return
      get().checkpoint()
      edit((d) => withLayerLayout(d, activeSeamLayer(get()), (l) => ({ ...l, seams: [...l.seams, ...seams] })))
    },
    updateSeam: (id, fn) =>
      edit((d) => withLayerLayout(d, activeSeamLayer(get()), (l) => ({ ...l, seams: l.seams.map((s) => (s.id === id ? fn(structuredClone(s)) : s)) }))),
    removeSeam: (id, detach) => {
      get().checkpoint()
      edit((d) =>
        withLayerLayout(d, activeSeamLayer(get()), (l) => ({
          ...l,
          seams: l.seams
            .filter((s) => s.id !== id)
            .map((s) => {
              const dt = detach[s.id]
              if (!dt) return s
              const points = s.points.slice()
              const out = { ...s, points }
              if (dt.start) {
                points[0] = dt.start
                out.start = null
              }
              if (dt.end) {
                points[points.length - 1] = dt.end
                out.end = null
              }
              return out
            }),
        })),
      )
      if (get().seamEditor.selected === id) get().setSeamEditor({ selected: null })
    },
    addFill: (fill, replace) => {
      get().checkpoint()
      edit((d) => ({ ...d, furLayout: { ...d.furLayout, fills: [...d.furLayout.fills.filter((f) => !replace.includes(f.id)), fill] } }))
    },
    removeFills: (ids) => {
      if (!ids.length) return
      get().checkpoint()
      edit((d) => ({ ...d, furLayout: { ...d.furLayout, fills: d.furLayout.fills.filter((f) => !ids.includes(f.id)) } }))
    },
    updateFill: (id, patch) =>
      edit((d) => ({ ...d, furLayout: { ...d.furLayout, fills: d.furLayout.fills.map((f) => (f.id === id ? { ...f, ...patch } : f)) } })),
    resetFurLayout: () => {
      get().checkpoint()
      edit((d) => ({ ...d, furLayout: defaultFurLayout() }))
      get().setSeamEditor({ selected: null })
    },
    clearSeamLayout: () => {
      get().checkpoint()
      const layer = activeSeamLayer(get())
      edit((d) =>
        layer === 'fur'
          ? { ...d, furLayout: { edits: blankEdits(), seams: [], fills: [] } }
          : withFoamLayout(d, { edits: blankEdits(), seams: [], darts: [] }),
      )
      get().setSeamEditor({ selected: null })
    },
    renameSeam: (id, name) => {
      get().checkpoint()
      edit((d) =>
        withLayerLayout(d, activeSeamLayer(get()), (l) => ({
          ...l,
          seams: l.seams.map((s) => {
            if (s.id !== id) return s
            const out = { ...s }
            if (name) out.name = name
            else delete out.name
            return out
          }),
        })),
      )
    },
    setFurFills: (fills) => {
      get().checkpoint()
      edit((d) => ({ ...d, furLayout: { ...d.furLayout, fills } }))
    },
    setFoamLayout: (layout) => {
      get().checkpoint()
      edit((d) => withFoamLayout(d, layout))
    },
    resetFoamLayout: () => {
      get().checkpoint()
      edit((d) => withFoamLayout(d, undefined))
      get().setSeamEditor({ selected: null })
    },
    copyFurSeamsToFoam: (dartStarts = {}) => {
      get().checkpoint()
      edit((d) => {
        const fur = structuredClone({ edits: d.furLayout.edits, seams: d.furLayout.seams })
        const old = d.foamLayout ?? defaultFoamLayout()
        // Darts stay; one that started on a drawn foam seam the copy drops, or on a seam the copy hides, keeps
        // its place, loose.
        const kept = new Set(fur.seams.map((s) => s.id))
        const gone = new Set(old.seams.map((s) => s.id).filter((id) => !kept.has(id)))
        // (with a moving jaw the foam's jaw cut stays whatever the fur does with it)
        const loose = (id: string) =>
          gone.has(id) || (!!fur.edits[id]?.hidden && !(d.features.movingJaw && (FOAM_JAW_FIXED as readonly string[]).includes(id)))
        const darts = old.darts.map((t) => (t.start && loose(t.start.seam) ? detachedDart(t, dartStarts[t.id]) : t))
        return withFoamLayout(d, { edits: fur.edits, seams: fur.seams, darts })
      })
      get().setSeamEditor({ selected: null })
    },
    addDart: (dart) => {
      get().checkpoint()
      edit((d) => withFoamDarts(d, (darts) => [...darts, dart]))
    },
    updateDart: (id, fn) => edit((d) => withFoamDarts(d, (darts) => darts.map((t) => (t.id === id ? fn(structuredClone(t)) : t)))),
    removeDart: (id) => {
      get().checkpoint()
      edit((d) => withFoamDarts(d, (darts) => darts.filter((t) => t.id !== id)))
      if (get().seamEditor.selected === id) get().setSeamEditor({ selected: null })
    },
    detachDarts: (starts) => {
      if (!Object.keys(starts).length) return
      edit((d) => withFoamDarts(d, (darts) => darts.map((t) => (starts[t.id] ? detachedDart(t, starts[t.id]) : t))))
    },
  }
})

/** Stable key for "has the design changed since the pattern was generated". */
export function designKey(d: Design): string {
  return JSON.stringify({ p: d.params, m: d.markings, c: d.colors, f: d.features, fur: d.fur, l: d.furLayout, fo: d.foamLayout, s: d.skirt, e: d.earFur, r: d.earRight, h: d.hair, cf: d.cheekFluff, ef: d.earFluff })
}
