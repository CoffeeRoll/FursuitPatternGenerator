import { create } from 'zustand'

/** What the Finish / Undo point / Cancel buttons do: Enter, Backspace and Esc while drawing a seam or adding a dart. */
export type DraftCommand = 'finish' | 'undo' | 'cancel'

export interface SeamDraftState {
  /** The seam being drawn (its points so far) or the dart being added (its start placed), or null. */
  draft: { kind: 'seam' | 'dart'; points: number } | null
  /** Set by the 3D seam editor while it is shown: runs a command on its draft. */
  run: ((cmd: DraftCommand) => void) | null
  /** When a patch was just closed (ms, Date.now; 0: none): for a moment the selected piece's card takes the typing, to name it. */
  nameNew: number
}

/**
 * The draft of the 3D seam editor, for the buttons that stand in for its keys on touch screens. UI only: not part of
 * the design, of undo or of saved files.
 */
export const useSeamDraft = create<SeamDraftState>(() => ({ draft: null, run: null, nameNew: 0 }))

export function seamCommand(cmd: DraftCommand): void {
  useSeamDraft.getState().run?.(cmd)
}
