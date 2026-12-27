import { useSyncExternalStore } from 'react'

/**
 * Which layout the app uses, from the viewport's size:
 * - `desktop`: today's layout (also a tablet in landscape);
 * - `phone-portrait`: under 600 px wide, stacked (3D view on top, tabs and panel below);
 * - `phone-landscape`: up to 500 px tall and under 1024 px wide, side by side with a compact top bar;
 * - `tablet`: 600 to 1023 px wide in portrait, stacked with more room.
 *
 * The pointer type never changes the layout, only sizes (CSS `(pointer: coarse)`) and touch gestures.
 * The queries below are repeated verbatim in `mobile.css` (a test checks they match).
 */
export type LayoutMode = 'desktop' | 'phone-portrait' | 'phone-landscape' | 'tablet'

export const PHONE_LANDSCAPE = '(orientation: landscape) and (max-height: 500px) and (max-width: 1023.98px)'
export const PHONE_PORTRAIT = '(max-width: 599.98px) and (orientation: portrait), (max-width: 599.98px) and (min-height: 500.02px)'
export const TABLET_PORTRAIT = '(min-width: 600px) and (max-width: 1023.98px) and (orientation: portrait)'
/** Tablets under 768 px wide also get the phone's compact top bar (the desktop one needs about 650 px). */
export const TABLET_NARROW = '(min-width: 600px) and (max-width: 767.98px) and (orientation: portrait)'
/** Where the top bar is the compact one: phones, and tablets under 768 px wide (mirrors `compactBarFor`). */
export const COMPACT_BAR = `${PHONE_PORTRAIT}, ${PHONE_LANDSCAPE}, ${TABLET_NARROW}`
/** The stacked layouts (3D view on top, the rail as a tab strip, the panel below): phone and tablet portrait. */
export const STACKED = `${PHONE_PORTRAIT}, ${TABLET_PORTRAIT}`
/** Phones, portrait or landscape (= `isPhoneMode`): the compact view bar, its sheets and the view's bottom dock. */
export const PHONE = `${PHONE_PORTRAIT}, ${PHONE_LANDSCAPE}`
/** Every layout but the desktop one (mirrors `layoutModeFor(...) !== 'desktop'`). */
export const NOT_DESKTOP = `${PHONE_PORTRAIT}, ${PHONE_LANDSCAPE}, ${TABLET_PORTRAIT}`
/** Very narrow screens (320 px phones): the step names get a smaller font so the top bar keeps to one row. */
export const NARROW_BAR = '(max-width: 339.98px)'
export const COARSE = '(pointer: coarse)'

/** The mode for a viewport of `width` x `height` CSS px (mirrors the queries above exactly). */
export function layoutModeFor(width: number, height: number): LayoutMode {
  const landscape = width > height
  if (landscape && height <= 500 && width <= 1023.98) return 'phone-landscape'
  if (width <= 599.98) return 'phone-portrait'
  if (width >= 600 && width <= 1023.98 && !landscape) return 'tablet'
  return 'desktop'
}

/** Whether the top bar is the compact one (phones, and tablets under 768 px wide). */
export function compactBarFor(mode: LayoutMode, width: number): boolean {
  return mode === 'phone-portrait' || mode === 'phone-landscape' || (mode === 'tablet' && width <= 767.98)
}

/** A phone layout (portrait or landscape): the modes that fold the view's tool bars into compact controls. */
export function isPhoneMode(mode: LayoutMode): boolean {
  return mode === 'phone-portrait' || mode === 'phone-landscape'
}

/** A stacked layout (phone or tablet portrait): the rail is a tab strip between the 3D view and the panel. */
export function isStackedMode(mode: LayoutMode): boolean {
  return mode === 'phone-portrait' || mode === 'tablet'
}

/**
 * While the person types (a text field has focus) the mode stays as it was: a phone's keyboard can shrink the
 * viewport enough to look like another mode, and the layout must not jump under their fingers.
 */
export function nextMode(prev: LayoutMode, computed: LayoutMode, typing: boolean): LayoutMode {
  // A keyboard never makes or unmakes a desktop-sized window, so a change to or from the desktop (a tablet turned
  // on its side) goes through at once, keeping React in step with the stylesheet.
  return typing && prev !== 'desktop' && computed !== 'desktop' ? prev : computed
}

/** Whether an element is a field that brings up the keyboard. */
export function isTextField(el: { tagName?: string; type?: string; isContentEditable?: boolean } | null | undefined): boolean {
  if (!el || !el.tagName) return false
  const tag = el.tagName.toUpperCase()
  if (tag === 'TEXTAREA') return true
  if (el.isContentEditable) return true
  if (tag !== 'INPUT') return false
  const t = (el.type || 'text').toLowerCase()
  return !['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit'].includes(t)
}

/** What the store needs from `window` (a fake in tests). */
export interface MediaHost {
  matchMedia?: (q: string) => { matches: boolean; addEventListener?: (t: 'change', f: () => void) => void; removeEventListener?: (t: 'change', f: () => void) => void }
  addEventListener: (t: string, f: () => void, opts?: boolean) => void
  removeEventListener: (t: string, f: () => void, opts?: boolean) => void
  document?: { activeElement: unknown }
}

export interface LayoutSnapshot {
  mode: LayoutMode
  compactBar: boolean
  coarse: boolean
}

const DESKTOP: LayoutSnapshot = { mode: 'desktop', compactBar: false, coarse: false }

/** A small external store over `matchMedia`, for `useSyncExternalStore`. */
export function createLayoutStore(host: MediaHost | undefined) {
  if (!host || typeof host.matchMedia !== 'function') {
    return { subscribe: () => () => {}, getSnapshot: () => DESKTOP }
  }
  const mm = host.matchMedia.bind(host)
  const queries = [PHONE_LANDSCAPE, PHONE_PORTRAIT, TABLET_PORTRAIT, TABLET_NARROW, COARSE].map((q) => mm(q))
  const [landscapeQ, portraitQ, tabletQ, narrowQ, coarseQ] = queries
  const computed = (): LayoutMode =>
    landscapeQ.matches ? 'phone-landscape' : portraitQ.matches ? 'phone-portrait' : tabletQ.matches ? 'tablet' : 'desktop'
  const typing = () => isTextField(host.document?.activeElement as Parameters<typeof isTextField>[0])
  const fresh = (): LayoutSnapshot => {
    const mode = computed()
    return { mode, compactBar: mode === 'tablet' ? narrowQ.matches : isPhoneMode(mode), coarse: coarseQ.matches }
  }
  let snap: LayoutSnapshot = fresh()
  const refresh = () => {
    const next = fresh()
    // While typing, keep the mode and bar as they are; the pointer type can still change.
    const t = typing()
    const mode = nextMode(snap.mode, next.mode, t)
    const compactBar = t ? snap.compactBar : next.compactBar
    if (mode !== snap.mode || compactBar !== snap.compactBar || next.coarse !== snap.coarse) snap = { mode, compactBar, coarse: next.coarse }
  }
  const listeners = new Set<() => void>()
  const onChange = () => {
    const before = snap
    refresh()
    if (snap !== before) for (const f of listeners) f()
  }
  return {
    subscribe(f: () => void) {
      listeners.add(f)
      if (listeners.size === 1) {
        for (const q of queries) q.addEventListener?.('change', onChange)
        host.addEventListener('focusout', onChange, true)
      }
      return () => {
        listeners.delete(f)
        if (listeners.size === 0) {
          for (const q of queries) q.removeEventListener?.('change', onChange)
          host.removeEventListener('focusout', onChange, true)
        }
      }
    },
    getSnapshot: () => snap,
  }
}

const store = createLayoutStore(typeof window === 'undefined' ? undefined : (window as unknown as MediaHost))

function useLayout(): LayoutSnapshot {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, () => DESKTOP)
}

/** The layout mode, re-rendering when it changes (rotation, resize); `desktop` where `matchMedia` is missing. */
export function useLayoutMode(): LayoutMode {
  return useLayout().mode
}

/** Whether the top bar is the compact one (phones, and tablets under 768 px wide). */
export function useCompactBar(): boolean {
  return useLayout().compactBar
}

/** Whether the main pointer is a finger (touch sizes, touch-only help). */
export function useCoarsePointer(): boolean {
  return useLayout().coarse
}

/** Whether the touch layouts or touch help apply (a phone or tablet layout, or a finger pointer). */
export function useTouchUi(): boolean {
  const s = useLayout()
  return s.mode !== 'desktop' || s.coarse
}

/** The layout mode, read once outside React (in event handlers). */
export function layoutModeNow(): LayoutMode {
  return store.getSnapshot().mode
}

/** The same, read once outside React (when a file is handed to the browser). */
export function touchUiNow(): boolean {
  const s = store.getSnapshot()
  return s.mode !== 'desktop' || s.coarse
}
