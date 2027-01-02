import { useEffect, useState } from 'react'
import { useStore } from '../state/store'
import { generateFurFlow } from '../pattern/runPattern'
import type { FlowField } from '../render/furFlow'

/**
 * The nap direction of the sewn head pieces, worked out from the pattern in
 * the background once edits settle. Null until the first result arrives (the
 * preview then uses the general flow).
 */
export function useFurFlow(enabled: boolean): FlowField | null {
  const design = useStore((s) => s.design)
  const settings = useStore((s) => s.pattern.settings)
  const [field, setField] = useState<FlowField | null>(null)
  // Only the shape and the piece layout matter, not colours or names.
  const key = JSON.stringify({
    p: design.params,
    d: design.details,
    m: design.markings.map((m) => ({ ...m, name: '', color: '' })),
    f: design.features,
    l: { e: design.furLayout.edits, s: design.furLayout.seams },
    q: settings.quality,
    a: settings.autoSplit,
  })
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    const h = window.setTimeout(() => {
      const { design: d, pattern } = useStore.getState()
      generateFurFlow(d, { seamAllowance: pattern.settings.seamAllowance, quality: pattern.settings.quality, autoSplit: pattern.settings.autoSplit })
        .then((f) => {
          if (!cancelled) setField(f)
        })
        .catch((e) => console.warn('Fur flow failed', e))
    }, 600)
    return () => {
      cancelled = true
      window.clearTimeout(h)
    }
  }, [enabled, key])
  return field
}
