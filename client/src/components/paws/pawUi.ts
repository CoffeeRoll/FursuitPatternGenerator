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
  setCategory: (c: PawCategory, sub?: string) => void
  setCamera: (v: PawCamera) => void
  setLook: (v: PawLook) => void
  setPair: (v: boolean) => void
}

export const usePawUi = create<PawUi>((set, get) => ({
  category: 'size',
  subTab: {},
  camera: { view: 'three', nonce: 0 },
  look: 'fluffy',
  pair: false,
  setCategory: (category, sub) => set({ category, subTab: sub ? { ...get().subTab, [category]: sub } : get().subTab }),
  setCamera: (view) => set({ camera: { view, nonce: get().camera.nonce + 1 } }),
  setLook: (look) => set({ look }),
  setPair: (pair) => set({ pair }),
}))
