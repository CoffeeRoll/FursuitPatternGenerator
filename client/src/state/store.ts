import { create } from 'zustand'
import {
  type Design,
  type DesignColors,
  type DesignFeatures,
  type DesignFur,
  type Marking,
  type MarkingType,
  createMarking,
  defaultDesign,
  sanitizeDesign,
} from '../model/design'
import { type HeadParams, type ParamKey, PARAM_DEFS } from '../model/params'
import type { PatternResult } from '../pattern/buildPattern'
import type { PrintResult } from '../print/buildPrint'
import type { PatternLayout } from '../api/client'

export type Page = 'design' | 'pattern' | 'print'
export type SideTab = 'presets' | 'shape' | 'features' | 'colors' | 'fit'
/** 'base' shows the foam or printed base, whichever the design uses. */
export type ViewMode = 'fur' | 'base'
export type CameraView = 'three-quarter' | 'front' | 'side' | 'top' | 'back'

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
}

export type RealisticQuality = 'draft' | 'standard' | 'high'

/** Progress of the realistic fur render (not saved). */
export interface RenderStatus {
  phase: 'idle' | 'building' | 'moving' | 'refining' | 'done'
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
  tab: SideTab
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

  checkpoint: () => void
  undo: () => void
  redo: () => void
  setParam: (key: ParamKey, value: number) => void
  setParams: (params: Partial<HeadParams>) => void
  setColor: (key: keyof DesignColors, value: string) => void
  setName: (name: string) => void
  setFeatures: (f: Partial<DesignFeatures>) => void
  /** Fur pile settings; slider drags call checkpoint() on start themselves. */
  setFur: (f: Partial<DesignFur>) => void
  setPrintSettings: (s: Partial<PrintSettings>) => void
  updateMarking: (id: string, patch: Partial<Marking>) => void
  addMarking: (type: MarkingType) => void
  removeMarking: (id: string) => void
  moveMarking: (id: string, dir: -1 | 1) => void
  loadDesign: (design: unknown, savedId?: string | null) => void
  randomize: () => void
  setPage: (p: Page) => void
  setTab: (t: SideTab) => void
  setView: (v: Partial<ViewOptions>) => void
  setRender: (r: Partial<RenderStatus>) => void
  setCamera: (v: CameraView) => void
  setPatternSettings: (s: Partial<PatternSettings>) => void
  setPatternState: (s: Partial<State['pattern']>) => void
  setPrintJob: (s: Partial<State['printJob']>) => void
  markSaved: (id: string) => void
  showToast: (msg: string | null) => void
}

function persist(design: Design) {
  try {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(design))
  } catch {
    /* ignore quota errors */
  }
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
    tab: 'presets',
    view: { mode: 'fur', showSeams: true, showWearer: false, wireframe: false, jawOpen: 0, fluffy: true, realistic: false, realisticQuality: 'standard' },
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
    print: { wall: 2.4, bed: [220, 220, 250], split: true, resolution: 'normal', inset: 0, includeEars: true, includeEyes: true },
    printJob: { result: null, designKey: null, busy: false, error: null },
    toast: null,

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
      set({ design: prev, past: past.slice(0, -1), future: [structuredClone(design), ...future], dirty: true })
    },
    redo: () => {
      const { past, design, future } = get()
      const next = future[0]
      if (!next) return
      persist(next)
      set({ design: next, past: [...past, structuredClone(design)], future: future.slice(1), dirty: true })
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
      set({ design: d, savedId, dirty: false })
    },
    randomize: () => {
      get().checkpoint()
      edit((d) => {
        const params = { ...d.params }
        for (const def of PARAM_DEFS) {
          if (def.group === 'fit') continue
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
    setTab: (tab) => set({ tab }),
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
  }
})

/** Stable key for "has the design changed since the pattern was generated". */
export function designKey(d: Design): string {
  return JSON.stringify({ p: d.params, m: d.markings, c: d.colors, f: d.features, fur: d.fur })
}
