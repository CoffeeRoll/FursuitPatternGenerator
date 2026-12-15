import { useEffect } from 'react'
import { useStore } from '../state/store'
import { checkFurSeams } from '../pattern/runPattern'

/**
 * Keeps the fur seam check (stretch and width of every fur piece) up to date
 * while `enabled`, in the background once edits settle.
 */
export function useFurCheck(enabled: boolean) {
  const design = useStore((s) => s.design)
  const key = JSON.stringify({ p: design.params, m: design.markings, f: design.features, l: design.furLayout, c: design.colors.base })
  useEffect(() => {
    if (!enabled) return
    if (useStore.getState().furCheck.key === key) return
    let cancelled = false
    const h = window.setTimeout(() => {
      useStore.getState().setFurCheck({ busy: true })
      checkFurSeams(useStore.getState().design)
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
