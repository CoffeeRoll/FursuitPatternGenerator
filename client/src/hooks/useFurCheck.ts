import { useEffect } from 'react'
import { useStore } from '../state/store'
import type { Design } from '../model/design'
import { checkFurSeams } from '../pattern/runPattern'
import type { AutoSplitCut, FurCheck } from '../pattern/buildPattern'

/**
 * Keeps the fur seam check (stretch and width of every fur piece) up to date
 * while `enabled`, in the background once edits settle.
 */
/** What the seam check depends on: a result is current while this stays the same. */
export function furCheckKey(design: Design, settings: { quality: string; autoSplit: number }): string {
  return JSON.stringify({
    p: design.params,
    m: design.markings,
    f: design.features,
    l: design.furLayout,
    c: design.colors.base,
    s: [settings.quality, settings.autoSplit],
  })
}

/** The seam check as the store keeps it. */
interface StoredCheck {
  result: FurCheck | null
  key: string | null
  busy: boolean
}

/**
 * The stored check with the cuts that a check of the design `key` found, which come after its
 * pieces: null (nothing to change) unless the stored check is of that same design, so a cut is
 * never shown on a design it was not found for. `cuts` null: the search was dropped for a newer one.
 */
export function mergeFurCuts(stored: StoredCheck, key: string, cuts: AutoSplitCut[] | null): StoredCheck | null {
  if (!cuts || !stored.result || stored.key !== key) return null
  return { ...stored, result: { ...stored.result, cuts } }
}

export function useFurCheck(enabled: boolean) {
  const design = useStore((s) => s.design)
  const settings = useStore((s) => s.pattern.settings)
  const key = furCheckKey(design, settings)
  useEffect(() => {
    if (!enabled) return
    if (useStore.getState().furCheck.key === key) return
    let cancelled = false
    const h = window.setTimeout(() => {
      useStore.getState().setFurCheck({ busy: true })
      const { pieces, cuts } = checkFurSeams(useStore.getState().design, useStore.getState().pattern.settings)
      pieces
        .then((result) => {
          if (!cancelled) useStore.getState().setFurCheck({ result, key, busy: false })
        })
        .catch((e) => {
          console.warn('Seam check failed', e)
          if (!cancelled) useStore.getState().setFurCheck({ busy: false })
        })
      // the cuts come later: merged if the stored check is still of this design (even after an undo back to it)
      cuts
        .then((found) => {
          const merged = mergeFurCuts(useStore.getState().furCheck, key, found)
          if (merged) useStore.getState().setFurCheck(merged)
        })
        .catch((e) => console.warn('Seam check failed', e))
    }, 500)
    return () => {
      cancelled = true
      window.clearTimeout(h)
    }
  }, [enabled, key])
}
