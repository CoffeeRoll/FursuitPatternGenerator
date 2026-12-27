import { create } from 'zustand'

/**
 * The last file handed to the browser on a touch screen, kept for a minute as a link to tap: iOS Safari can drop a
 * download that starts long after the tap (a PDF or zip that took a while to build), and a tap on a real link
 * always works.
 */
export interface SavedFile {
  url: string
  name: string
}

export const useSavedFile = create<{ file: SavedFile | null }>(() => ({ file: null }))

/** How long a touch screen's file stays offered (and its blob URL alive). */
export const SAVED_FILE_MS = 60_000

export function offerSavedFile(file: SavedFile) {
  useSavedFile.setState({ file })
  window.setTimeout(() => {
    if (useSavedFile.getState().file === file) useSavedFile.setState({ file: null })
    URL.revokeObjectURL(file.url)
  }, SAVED_FILE_MS)
}

/** The link's words for a file name: "Save the PDF", "Save the zip", "Save the SVG", else "Save the file". */
export function savedFileLabel(name: string): string {
  const ext = name.toLowerCase().split('.').pop()
  if (ext === 'pdf') return 'Save the PDF'
  if (ext === 'zip') return 'Save the zip'
  if (ext === 'svg') return 'Save the SVG'
  return 'Save the file'
}
