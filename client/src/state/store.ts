import { create } from 'zustand'
import {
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
  defaultDesign,
  defaultFurLayout,
  emptySeamEdit,
  sanitizeDesign,
} from '../model/design'
import type { HairPuff } from '../model/hair'
import type { HairLocks } from '../model/hairLocks'
import { type HeadParams, type ParamKey, PARAM_DEFS } from '../model/params'
import type { FurCheck, PatternResult } from '../pattern/buildPattern'
import type { PrintResult } from '../print/buildPrint'
import type { PickScope, PickTarget } from '../model/picking'
import type { EarFluff } from '../model/earWrap'
import type { PatternLayout } from '../printout'

export type Page = 'design' | 'pattern' | 'print'
/** The parts of the editor's side panel, one per part of the head (plus start, colour, seams and fit). */
export type Category = 'start' | 'head' | 'muzzle' | 'eyes' | 'ears' | 'hair' | 'neck' | 'color' | 'seams' | 'fit'

export type SeamTool = 'select' | 'draw' | 'fill'

/** What a click or drag on the 3D view does: orbit (and click a part to edit it), paint, draw or move seams. */
export type ViewTool = 'orbit' | 'paint' | 'draw' | 'move'

/** The seam editor's own tool for a view tool. */
/** The editor tab a click on each kind of part opens (and the sub-tab, when one fits best). */
export const PICK_CATEGORY: Partial<Record<PickTarget['kind'], [Category, string?]>> = {
  ear: ['ears'],
  eye: ['eyes', 'look'],
  nose: ['muzzle', 'nose'],
  hair: ['hair'],
  hairLock: ['hair'],
  cheekFluff: ['head', 'cheeks'],
  skirt: ['neck'],
  throat: ['neck'],
}

export const SEAM_TOOL: Record<ViewTool, SeamTool> = { orbit: 'select', paint: 'fill', draw: 'draw', move: 'select' }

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
const LOCAL_KEY = 'fursuit-designer:current'

function loadLocal(): Design {
  try {
    const raw = localStorage.getItem(LOCAL_KEY)
    if (raw) return sanitizeDesign(JSON.parse(raw))
  } catch {
    /* ignore */
  }
  return defaultDesign()
}

interface State {
  design: Design
  savedId: string | null
  dirty: boolean
  past: Design[]
  future: Design[]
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
  furCheck: { result: FurCheck | null; key: string | null; busy: boolean; cutsPending: boolean; hadCuts: boolean }
  /** The part of the head clicked in the 3D view, for the colour and pile card. */
  pick: { target: PickTarget; scope: PickScope | null } | null

  checkpoint: () => void
  undo: () => void
  redo: () => void
  setParam: (key: ParamKey, value: number) => void
  setParams: (params: Partial<HeadParams>) => void
  setColor: (key: keyof DesignColors, value: string) => void
  setName: (name: string) => void
  setFeatures: (f: Partial<DesignFeatures>) => void
  /** Neck skirt settings (callers checkpoint first; slider drags do it on start). */
  setSkirt: (s: Partial<NeckSkirt>) => void
  /** Edits the hair puff; on hair locks only the shared settings (on, colour, pile) apply. */
  setHair: (h: Partial<HairPuff>) => void
  /** Edits the hair locks (nothing when the hair is a puff). */
  setHairLocks: (h: Partial<Omit<HairLocks, 'kind'>>) => void
  /** Replaces the whole hair (a new kind or preset), as one undo step. */
  replaceHair: (h: Hair) => void
  /** The hair of each kind last left (locks or a puff), kept while switching between them, also by undo; not saved. */
  hairStash: HairStash | null
  /** Switches the hair between locks and a puff (one undo step): back to the stashed one of that kind, or `make()`. */
  switchHairKind: (kind: 'locks' | 'puff', make: () => Hair) => void
  setCheekFluff: (c: Partial<CheekFluff>) => void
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
  loadDesign: (design: unknown, savedId?: string | null) => void
  /** Any change to the design (callers checkpoint first; slider drags do it on start). */
  editDesign: (fn: (d: Design) => Design) => void
  setPick: (p: State['pick']) => void
  randomize: () => void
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
  setFurCheck: (s: Partial<State['furCheck']>) => void
  /** Change a built-in seam (callers checkpoint before a drag). */
  editBuiltinSeam: (id: string, fn: (e: SeamEdit) => SeamEdit) => void
  resetBuiltinSeam: (id: string) => void
  addSeam: (seam: FurSeam) => void
  /** Change a drawn seam (callers checkpoint before a drag). */
  updateSeam: (id: string, fn: (s: FurSeam) => FurSeam) => void
  /** Remove drawn seams; `detach` gives seams whose ends sat on them their current end points. */
  removeSeam: (id: string, detach: Record<string, { start?: [number, number]; end?: [number, number] }>) => void
  addFill: (fill: FurFill, replace: string[]) => void
  removeFills: (ids: string[]) => void
  /** Change a fill (callers checkpoint first). */
  updateFill: (id: string, patch: Partial<FurFill>) => void
  resetFurLayout: () => void
}

function persist(design: Design) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(design))
  } catch {
    /* ignore quota errors */
  }
}

/** The hair of each kind last left while switching kinds (or undoing across a switch). */
export type HairStash = { puff?: Hair; locks?: Hair }

/** The stash after the hair changes from `left` to `next`: `left` is kept under its kind when the kind changes. */
function stashHair(stash: HairStash | null, left: Hair, next: Hair): HairStash | null {
  const kind = (h: Hair) => (h.kind === 'locks' ? 'locks' : 'puff')
  return kind(left) === kind(next) ? stash : { ...stash, [kind(left)]: left }
}

export const useStore = create<State>((set, get) => {
  const edit = (fn: (d: Design) => Design) => {
    const next = fn(get().design)
    persist(next)
    set({ design: next, dirty: true })
  }
  return {
    design: loadLocal(),
    savedId: null,
    dirty: false,
    past: [],
    future: [],
    page: 'design',
    category: 'start',
    subTab: {},
    tool: 'orbit',
    view: { mode: 'fur', showSeams: true, showWearer: false, wireframe: false, jawOpen: 0, fluffy: true, realistic: false, realisticQuality: 'standard', baseColors: false },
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
    seamEditor: { tool: 'select', selected: null, mirror: true, fillColor: '#f4efe6', fillMirror: true, fillPile: null, erase: false, showCheck: false },
    furCheck: { result: null, key: null, busy: false, cutsPending: false, hadCuts: false },
    pick: null,
    hairStash: null,

    checkpoint: () => {
      const { design, past } = get()
      const last = past[past.length - 1]
      if (last && JSON.stringify(last) === JSON.stringify(design)) return
      set({ past: [...past.slice(-HISTORY_LIMIT + 1), structuredClone(design)], future: [] })
    },
    undo: () => {
      const { past, design, future } = get()
      const prev = past[past.length - 1]
      if (!prev) return
      persist(prev)
      const hairStash = stashHair(get().hairStash, design.hair, prev.hair)
      set({ design: prev, past: past.slice(0, -1), future: [structuredClone(design), ...future], dirty: true, hairStash })
    },
    redo: () => {
      const { past, design, future } = get()
      const next = future[0]
      if (!next) return
      persist(next)
      const hairStash = stashHair(get().hairStash, design.hair, next.hair)
      set({ design: next, past: [...past, structuredClone(design)], future: future.slice(1), dirty: true, hairStash })
    },
    setParam: (key, value) => edit((d) => ({ ...d, params: { ...d.params, [key]: value } })),
    setParams: (params) => edit((d) => ({ ...d, params: { ...d.params, ...params } })),
    setColor: (key, value) => edit((d) => ({ ...d, colors: { ...d.colors, [key]: value } })),
    setName: (name) => edit((d) => ({ ...d, name })),
    setFeatures: (f) => {
      get().checkpoint()
      edit((d) => ({ ...d, features: { ...d.features, ...f } }))
    },
    setFur: (f) => edit((d) => ({ ...d, fur: { ...d.fur, ...f } })),
    setSkirt: (k) => edit((d) => ({ ...d, skirt: { ...d.skirt, ...k } })),
    setHair: (k) =>
      edit((d) => {
        if (d.hair.kind !== 'locks') return { ...d, hair: { ...d.hair, ...k } }
        const shared: Partial<HairLocks> = {}
        if (k.enabled !== undefined) shared.enabled = k.enabled
        if (k.color !== undefined) shared.color = k.color
        if (k.pile !== undefined) shared.pile = k.pile
        return { ...d, hair: { ...d.hair, ...shared } }
      }),
    setHairLocks: (k) => edit((d) => (d.hair.kind === 'locks' ? { ...d, hair: { ...d.hair, ...k } } : d)),
    replaceHair: (h) => {
      get().checkpoint()
      edit((d) => ({ ...d, hair: h }))
    },
    switchHairKind: (kind, make) => {
      const st = get()
      const cur = st.design.hair
      const isLocks = (h: Hair) => h.kind === 'locks'
      if (isLocks(cur) === (kind === 'locks')) return
      const next = st.hairStash?.[kind] ?? make()
      st.checkpoint()
      set({ hairStash: stashHair(st.hairStash, cur, next) })
      edit((d) => ({ ...d, hair: next }))
    },
    setCheekFluff: (k) => edit((d) => ({ ...d, cheekFluff: { ...d.cheekFluff, ...k } })),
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
    loadDesign: (raw, savedId = null) => {
      get().checkpoint()
      const d = sanitizeDesign(raw)
      persist(d)
      set({ design: d, savedId, dirty: false, pick: null, hairStash: null })
    },
    editDesign: (fn) => edit(fn),
    setPick: (pick) => set({ pick }),
    randomize: () => {
      get().checkpoint()
      edit((d) => {
        const params = { ...d.params }
        for (const def of PARAM_DEFS) {
          if (def.group === 'fit' || def.key === 'earNotch') continue
          const span = def.max - def.min
          const centre = (params[def.key] as number) ?? def.default
          // Nudge around the current value so results stay plausible.
          const v = centre + (Math.random() - 0.5) * span * 0.35
          params[def.key] = Math.round(Math.min(def.max, Math.max(def.min, v)) / def.step) * def.step
        }
        return { ...d, params }
      })
    },
    setPage: (page) => set({ page }),
    setCategory: (category, sub) => {
      const st = get()
      const subTab = sub ? { ...st.subTab, [category]: sub } : st.subTab
      // The seams category edits seams: hand it the move tool if no other tool is on.
      const tool = category === 'seams' && st.tool === 'orbit' ? 'move' : category !== 'seams' && st.category === 'seams' && st.tool === 'move' ? 'orbit' : st.tool
      set({ category, subTab, tool, seamEditor: { ...st.seamEditor, tool: SEAM_TOOL[tool] } })
    },
    setTool: (tool) => {
      const st = get()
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
    markSaved: (id) => set({ savedId: id, dirty: false }),
    showToast: (toast) => set({ toast }),
    setSeamEditor: (e) => set({ seamEditor: { ...get().seamEditor, ...e } }),
    setFurCheck: (c) => set({ furCheck: { ...get().furCheck, ...c } }),
    editBuiltinSeam: (id, fn) =>
      edit((d) => {
        const cur = d.furLayout.edits[id] ?? emptySeamEdit()
        return { ...d, furLayout: { ...d.furLayout, edits: { ...d.furLayout.edits, [id]: fn(structuredClone(cur)) } } }
      }),
    resetBuiltinSeam: (id) => {
      get().checkpoint()
      edit((d) => {
        const edits = { ...d.furLayout.edits }
        delete edits[id]
        return { ...d, furLayout: { ...d.furLayout, edits } }
      })
    },
    addSeam: (seam) => {
      get().checkpoint()
      edit((d) => ({ ...d, furLayout: { ...d.furLayout, seams: [...d.furLayout.seams, seam] } }))
    },
    updateSeam: (id, fn) =>
      edit((d) => ({ ...d, furLayout: { ...d.furLayout, seams: d.furLayout.seams.map((s) => (s.id === id ? fn(structuredClone(s)) : s)) } })),
    removeSeam: (id, detach) => {
      get().checkpoint()
      edit((d) => ({
        ...d,
        furLayout: {
          ...d.furLayout,
          seams: d.furLayout.seams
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
        },
      }))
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
  }
})

/** Stable key for "has the design changed since the pattern was generated". */
export function designKey(d: Design): string {
  return JSON.stringify({ p: d.params, m: d.markings, c: d.colors, f: d.features, fur: d.fur, l: d.furLayout, s: d.skirt, e: d.earFur, r: d.earRight, h: d.hair, cf: d.cheekFluff, ef: d.earFluff })
}
