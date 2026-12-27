import { create } from 'zustand'
import type { Design } from '../model/design'
import type { ArrangeProgress } from '../pattern/arrangeFoam'
import { useStore } from './store'

/** Seams › Foam seams › Arrange seams for less curve, while it runs and after. */
interface ArrangeState {
  running: boolean
  /** The search's latest word: the best layout so far, how flat it is, how many it tried. */
  progress: ArrangeProgress | null
}

export const useArrange = create<ArrangeState>(() => ({ running: false, progress: null }))

let worker: Worker | null = null
/** What the arranged layout was found for: it is applied only while the design still matches. */
let startKey: string | null = null

/** What the foam pieces depend on (as the foam check does): the head, its features and the foam layout. */
function arrangeKey(d: Design): string {
  return JSON.stringify([d.params, d.features, d.base, d.foamLayout ?? null])
}

const pct = (x: number) => `${Math.round(x * 100)}%`

/** Starts arranging the design's foam seams (a running search starts afresh). */
export function startArrange(): void {
  const design = useStore.getState().design
  worker?.terminate()
  startKey = arrangeKey(design)
  const w = new Worker(new URL('../workers/arrange.worker.ts', import.meta.url), { type: 'module' })
  worker = w
  useArrange.setState({ running: true, progress: null })
  w.onmessage = (e: MessageEvent<{ progress?: ArrangeProgress; done?: ArrangeProgress; error?: string }>) => {
    if (worker !== w) return
    if (e.data.progress) useArrange.setState({ progress: e.data.progress })
    else if (e.data.done) finish(e.data.done)
    else if (e.data.error) fail()
  }
  w.onerror = () => {
    if (worker === w) fail()
  }
  w.postMessage({ design })
}

/** Stops the search: `keep` applies the best layout it found so far (if it is any flatter). */
export function stopArrange(keep: boolean): void {
  const p = useArrange.getState().progress
  worker?.terminate()
  worker = null
  if (keep && p) finish(p)
  else useArrange.setState({ running: false })
}

function fail() {
  worker?.terminate()
  worker = null
  useArrange.setState({ running: false })
  useStore.getState().showToast('The foam seams could not be arranged. Try moving them by hand, or add a seam or a dart.')
}

function finish(p: ArrangeProgress) {
  worker?.terminate()
  worker = null
  useArrange.setState({ running: false, progress: p })
  const st = useStore.getState()
  if (arrangeKey(st.design) !== startKey) {
    st.showToast('The design changed while the seams were being arranged, so nothing was changed. Try again.')
    return
  }
  if (!p.improved || p.worst > p.startWorst - 0.002) {
    st.showToast(
      `Moving these foam seams does not make the pieces any flatter (the most curved is ${pct(p.startWorst)}). Add a seam or a dart where it is still too curved.`,
    )
    return
  }
  st.setFoamLayout(p.layout)
  st.showToast(`Foam seams arranged: the most curved piece went from ${pct(p.startWorst)} to ${pct(p.worst)}. Undo to go back.`)
}
