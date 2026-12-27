import { useStore, currentProjectFile } from './store'
import { createDesign, updateDesign } from './savedDesigns'
import { projectFileName } from './project'

/** Save the project in this browser (as a new entry when asked, or when it was never saved). Shows a toast. */
export function saveProject(asNew = false): boolean {
  const st = useStore.getState()
  try {
    const file = currentProjectFile(st)
    const rec = st.savedId && !asNew ? updateDesign(st.savedId, file) : createDesign(file)
    st.markSaved(rec.id)
    st.showToast(`Saved “${rec.name}”`)
    return true
  } catch (e) {
    st.showToast(`Save failed: ${(e as Error).message}`)
    return false
  }
}

/** Download the project as one `.fursuit.json` file. */
export function exportProject() {
  const st = useStore.getState()
  const blob = new Blob([JSON.stringify(currentProjectFile(st), null, 2)], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = projectFileName(st.projectName)
  a.click()
  window.setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
}

/** Open a project file (or a head file from before projects); lands on the project's pieces. Shows a toast. */
export async function importProjectFile(f: File): Promise<boolean> {
  const st = useStore.getState()
  try {
    st.loadProject(JSON.parse(await f.text()))
    st.showToast(`Opened ${f.name}`)
    return true
  } catch {
    st.showToast('That file is not a fursuit project or design.')
    return false
  }
}

/**
 * Before replacing the project in progress: true when it can go (nothing unsaved, or the person agrees).
 * The browser keeps only one project in progress, so an unsaved one would be lost.
 */
export function okToReplaceProject(action: string): boolean {
  const st = useStore.getState()
  const hasWork = Object.values(st.started).some(Boolean)
  if (!hasWork || !st.dirty) return true
  return window.confirm(
    `“${st.projectName}” has changes that aren't saved. ${action} anyway?\n\nTo keep them, cancel and use Save (or Export) first.`,
  )
}
