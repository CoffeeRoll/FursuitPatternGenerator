import { useEffect } from 'react'
import { useStore } from '../state/store'
import type { Design } from '../model/design'
import { checkFurSeams } from '../pattern/runPattern'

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
      checkFurSeams(useStore.getState().design, useStore.getState().pattern.settings)
        .then((result) => {
          if (!cancelled) useStore.getState().setFurCheck({ result, key, busy: false })
        })
        .catch((e) => {
          console.warn('Seam check failed', e)
          if (!cancelled) useStore.getState().setFurCheck({ busy: false })
        })
    }, 500)
    return () => {
      cancelled = true
      window.clearTimeout(h)
    }
  }, [enabled, key])
}
