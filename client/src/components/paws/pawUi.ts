import { create } from 'zustand'

/** The paw designer's own view state: the open panel and the 3D view's camera and look. */
export type PawCategory = 'size' | 'toes' | 'color' | 'grip'
export type PawCamera = 'back' | 'palm' | 'three' | 'side'
/** How the fur is drawn: flat colours, a quick fluffy preview (shells), or hair strands refined while the view rests. */
export type PawLook = 'colours' | 'fluffy' | 'realistic'

interface PawUi {
  category: PawCategory
  subTab: Partial<Record<PawCategory, string>>
  camera: { view: PawCamera; nonce: number }
  look: PawLook
  pair: boolean
  /** The wearer's hand drawn inside a see-through paw, to check the fit. */
  showHand: boolean
  /** The finger escapes drawn open. */
  open: boolean
  /** How far the fingers of a paw worn on the back of the hand are drawn bent, 0 (straight) to 1. Preview only. */
  bend: number
  setCategory: (c: PawCategory, sub?: string) => void
  setCamera: (v: PawCamera) => void
  setLook: (v: PawLook) => void
  setPair: (v: boolean) => void
  setShowHand: (v: boolean) => void
  setOpen: (v: boolean) => void
  setBend: (v: number) => void
}

export const usePawUi = create<PawUi>((set, get) => ({
  category: 'size',
  subTab: {},
  camera: { view: 'three', nonce: 0 },
  look: 'fluffy',
  pair: false,
  showHand: false,
  open: false,
  bend: 0,
  // the escapes open on the way into the Grip panel and shut on the way out
  setCategory: (category, sub) =>
    set({
      category,
      subTab: sub ? { ...get().subTab, [category]: sub } : get().subTab,
      open: (category === 'grip') === (get().category === 'grip') ? get().open : category === 'grip',
    }),
  setCamera: (view) => set({ camera: { view, nonce: get().camera.nonce + 1 } }),
  setLook: (look) => set({ look }),
  setPair: (pair) => set({ pair }),
  setShowHand: (showHand) => set({ showHand }),
  setOpen: (open) => set({ open }),
  setBend: (bend) => set({ bend: Math.min(1, Math.max(0, bend)) }),
}))
