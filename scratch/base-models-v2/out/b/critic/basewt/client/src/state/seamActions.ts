import type { SeamLayout } from '../model/furSeams'
import type { PieceCheck } from '../pattern/buildPattern'
import { useStore } from './store'

/** Remove a drawn seam (seams ending on it keep their place) or hide a built-in one. */
export function removeSeamById(id: string, layout: SeamLayout) {
  const st = useStore.getState()
  const seam = layout.byId.get(id)
  if (!seam || seam.kind === 'fixed') return
  if (seam.kind === 'builtin') {
    st.checkpoint()
    st.editBuiltinSeam(id, (e) => ({ ...e, hidden: true }))
    return
  }
  const detach: Record<string, { start?: [number, number]; end?: [number, number] }> = {}
  for (const s of layout.seams) {
    if (s.kind !== 'custom') continue
    if (s.start?.seam === id) detach[s.id] = { ...detach[s.id], start: s.pts[0] }
    if (s.end?.seam === id) detach[s.id] = { ...detach[s.id], end: s.pts[s.pts.length - 1] }
  }
  st.removeSeam(id, detach)
}

/** Overlay colours for the seam check, by status. */
export const CHECK_TINT: Partial<Record<PieceCheck['status'], string>> = {
  snug: 'rgba(255, 196, 0, 0.42)',
  stretch: 'rgba(226, 38, 38, 0.6)',
  narrow: 'rgba(140, 70, 220, 0.5)',
  failed: 'rgba(226, 38, 38, 0.6)',
}
