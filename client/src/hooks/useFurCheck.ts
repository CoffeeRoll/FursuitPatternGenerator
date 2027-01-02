import { useEffect } from 'react'
import { useStore } from '../state/store'
import type { Design } from '../model/design'
import { checkFurSeams } from '../pattern/runPattern'
import type { AutoSplitCut, FurCheck } from '../pattern/buildPattern'
import type { SeamLayer } from '../model/regions'
import { activeSeamLayer, storedCheck } from '../state/store'

/**
 * Keeps the fur seam check (stretch and width of every fur piece) up to date
 * while `enabled`, in the background once edits settle.
 */
/**
 * What the seam check depends on: a result is current while this stays the same. The fur pieces'
 * check never depends on the foam seams, and the foam pieces' only on the head and the foam seams.
 */
export function furCheckKey(design: Design, settings: { quality: string; autoSplit: number }, layer: SeamLayer = 'fur'): string {
  if (layer === 'foam') return JSON.stringify({ k: 'foam', p: design.params, d: design.details, f: design.features, fo: design.foamLayout, s: [settings.quality, settings.autoSplit] })
  return JSON.stringify({
    p: design.params,
    d: design.details,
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
  /** The result's cuts are still to come: they follow its pieces. */
  cutsPending: boolean
  /** Whether the Check list showed cuts before this check came in (it keeps doing so while the cuts are pending). */
  hadCuts: boolean
}

/**
 * Whether the Check list explains the dashed cuts: the check found some or, while its cuts are
 * still coming, the check shown before it did, so the text does not blink off and on after an edit.
 */
export function furCheckShowsCuts(stored: StoredCheck): boolean {
  return stored.cutsPending ? stored.hadCuts : !!stored.result?.cuts.length
}

/** The stored check once the pieces of a check of the design `key` come in; its cuts come later. */
export function withFurPieces(stored: StoredCheck, result: FurCheck, key: string): StoredCheck {
  return { result, key, busy: false, cutsPending: true, hadCuts: furCheckShowsCuts(stored) }
}

/**
 * The stored check with the cuts that a check of the design `key` found, which come after its
 * pieces: null (nothing to change) unless the stored check is of that same design, so a cut is
 * never shown on a design it was not found for. `cuts` null: the search was dropped for a newer one.
 */
export function mergeFurCuts(stored: StoredCheck, key: string, cuts: AutoSplitCut[] | null): StoredCheck | null {
  if (!cuts || !stored.result || stored.key !== key) return null
  return { ...stored, result: { ...stored.result, cuts }, cutsPending: false }
}

export function useFurCheck(enabled: boolean) {
  const design = useStore((s) => s.design)
  const settings = useStore((s) => s.pattern.settings)
  const layer = useStore(activeSeamLayer)
  const key = furCheckKey(design, settings, layer)
  useEffect(() => {
    if (!enabled) return
    // each layer keeps its own check, so the fur's (which the status chips read) outlives a visit to the foam
    const stored = () => storedCheck(useStore.getState(), layer)
    const store = (c: Partial<StoredCheck>) => useStore.getState().setFurCheck(c, layer)
    if (stored().key === key) return
    let cancelled = false
    const h = window.setTimeout(() => {
      store({ busy: true })
      const { pieces, cuts } = checkFurSeams(useStore.getState().design, useStore.getState().pattern.settings, layer)
      pieces
        .then((result) => {
          if (!cancelled) store(withFurPieces(stored(), result, key))
        })
        .catch((e) => {
          console.warn('Seam check failed', e)
          if (!cancelled) store({ busy: false })
        })
      // the cuts come later: merged if the stored check is still of this design (even after an undo back to it)
      cuts
        .then((found) => {
          const merged = mergeFurCuts(stored(), key, found)
          if (merged) store(merged)
        })
        .catch((e) => console.warn('Seam check failed', e))
    }, 500)
    return () => {
      cancelled = true
      window.clearTimeout(h)
    }
  }, [enabled, key, layer])
}
