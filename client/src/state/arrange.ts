import { create } from 'zustand'
import type { Design } from '../model/design'
import type { ArrangeProgress, AutoOptions } from '../pattern/arrangeFoam'
import { useStore } from './store'

/** How auto seams runs: from the standard seams or the design's own, and whether it adds darts. */
export type AutoChoice = Required<Pick<AutoOptions, 'from' | 'darts'>>

/** Seams › Foam seams › Auto seams, while it runs and after. */
interface ArrangeState {
  running: boolean
  /** The search's latest word: the best layout so far, how flat it is, how many it tried. */
  progress: ArrangeProgress | null
}

export const useArrange = create<ArrangeState>(() => ({ running: false, progress: null }))

let worker: Worker | null = null
/** What the layout was found for: it is applied only while the design still matches. */
let startKey: string | null = null
let choice: AutoChoice = { from: 'standard', darts: true }

/** What the foam pieces depend on (as the foam check does): the head, its features and the foam layout. */
function arrangeKey(d: Design): string {
  return JSON.stringify([d.params, d.features, d.base, d.foamLayout ?? null])
}

const pct = (x: number) => `${Math.round(x * 100)}%`

/** Starts auto seams on the design's foam (a running search starts afresh). */
export function startArrange(options: AutoChoice): void {
  const design = useStore.getState().design
  worker?.terminate()
  startKey = arrangeKey(design)
  choice = options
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
  w.postMessage({ design, options })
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
  useStore.getState().showToast('The foam seams could not be laid out automatically. Try moving them by hand, or add a seam or a dart.')
}

/** The note when auto seams finishes: how flat the most curved piece got, and what it added. */
export function arrangedText(p: ArrangeProgress, from: AutoChoice['from']): string {
  const added = from === 'standard' ? p.darts : p.darts - p.startDarts
  const darts = added > 0 ? `, with ${added} dart${added === 1 ? '' : 's'} to glue closed` : ''
  return `Auto seams: the most curved foam piece went from ${pct(p.startWorst)} to ${pct(p.worst)}${darts}. Undo to go back.`
}

function finish(p: ArrangeProgress) {
  worker?.terminate()
  worker = null
  useArrange.setState({ running: false, progress: p })
  const st = useStore.getState()
  if (arrangeKey(st.design) !== startKey) {
    st.showToast('The design changed while auto seams was running, so nothing was changed. Try again.')
    return
  }
  if (!p.improved) {
    st.showToast(
      `Auto seams found nothing flatter than the foam seams you have (the most curved piece is ${pct(p.startWorst)}). Add a seam or a dart by hand where it is still too curved.`,
    )
    return
  }
  st.setFoamLayout(p.layout)
  st.showToast(arrangedText(p, choice.from))
}
