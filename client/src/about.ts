/** What the About box shows: the app's version and the open-source packages in it (see build/openSource.ts). */

/** One open-source package in the app, as the build lists it in licenses.json. */
export interface OpenSourcePackage {
  name: string
  version: string
  /** The SPDX licence name, as the package gives it ("MIT", "ISC", "BSD-3-Clause", ...). */
  license: string
  /** Its home page or source repository. */
  url: string
  /** Its licence file, word for word. */
  text: string
}

// set by the build (vite.config.ts)
declare const __APP_VERSION__: string
declare const __APP_COMMIT__: string
declare const __APP_BUILT__: string

/** The app's version, the commit it was built from ('' when not built from a git checkout) and the day (YYYY-MM-DD). */
export const BUILD = {
  version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '',
  commit: typeof __APP_COMMIT__ === 'string' ? __APP_COMMIT__ : '',
  date: typeof __APP_BUILT__ === 'string' ? __APP_BUILT__ : '',
}

/** The build's day in the reader's own date format, or '' without one. */
export function buildDate(date = BUILD.date, locale?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date)
  if (!m) return ''
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString(locale, { dateStyle: 'medium' })
}

let licences: Promise<OpenSourcePackage[]> | null = null

/** The open-source packages, fetched once from the licenses.json beside the page; empty if it cannot be read. */
export function loadLicences(): Promise<OpenSourcePackage[]> {
  licences ??= fetch(`./licenses.json?v=${encodeURIComponent(BUILD.commit || BUILD.date)}`)
    .then((r) => {
      if (!r.ok) throw new Error(`licenses.json: ${r.status}`)
      return r.json()
    })
    .then((list: unknown) => (Array.isArray(list) ? (list as OpenSourcePackage[]) : []))
    .catch(() => {
      licences = null // try again next time
      return []
    })
  return licences
}
