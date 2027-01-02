/**
 * The About box's facts, gathered when the app is built: the version, and the open-source packages whose code is in
 * the built app (the app's own bundle and its workers), each with its licence text.
 *
 * The packages are read from the bundles themselves, so a package only some of whose dependencies are used lists
 * just the ones that ship. The list goes out as licenses.json next to index.html, fetched when the About box opens.
 * The dev server serves the same file, listing every package the app depends on (more than ship: it does not bundle).
 */
import { execSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { Plugin } from 'vite'
import type { OpenSourcePackage } from '../src/about.ts'

export type { OpenSourcePackage }

/** The file the list goes out as. */
export const LICENSES_FILE = 'licenses.json'

const NM = '/node_modules/'

/** The MIT licence, for a package that says it is MIT but has no licence file. */
const MIT = (holder: string) => `MIT License

Copyright (c) ${holder}

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.`

/**
 * Another project's code that a package carries inside it, which its own entry does not name: react-three-fiber
 * ships its own copy of React's reconciler. Each is listed under its own name, at the version the package names for
 * it, with the licence of the package given (the reconciler's is React's).
 */
const CARRIED: Record<string, { name: string; licenseOf: string }[]> = {
  '@react-three/fiber': [{ name: 'react-reconciler', licenseOf: 'react' }],
}

/** The folder of the package a module comes from (the folder after the last node_modules in its path), or null for the app's own code and the bundler's helpers. */
export function packageRoot(id: string): string | null {
  const path = id.replace(/^\0/, '').split('?')[0].replace(/\\/g, '/')
  const at = path.lastIndexOf(NM)
  if (at < 0) return null
  const rest = path.slice(at + NM.length).split('/')
  const parts = rest[0].startsWith('@') ? 2 : 1
  if (rest.length <= parts || !rest[parts - 1]) return null
  return path.slice(0, at + NM.length) + rest.slice(0, parts).join('/')
}

/** A web address for a package: its home page, else its repository, else its npm page. */
export function packageUrl(pkg: { name: string; homepage?: unknown; repository?: unknown }): string {
  if (typeof pkg.homepage === 'string' && /^https?:\/\//.test(pkg.homepage)) return pkg.homepage.replace(/#readme$/, '')
  const repo = typeof pkg.repository === 'string' ? pkg.repository : (pkg.repository as { url?: unknown } | undefined)?.url
  if (typeof repo === 'string') {
    const short = /^(?:github:)?([\w.-]+\/[\w.-]+)$/.exec(repo)
    if (short) return `https://github.com/${short[1]}`
    const url = repo
      .replace(/^git\+/, '')
      .replace(/^git:\/\//, 'https://')
      .replace(/^ssh:\/\/git@/, 'https://')
      .replace(/^git@([^:]+):/, 'https://$1/')
      .replace(/\.git$/, '')
    if (/^https?:\/\//.test(url)) return url
  }
  return `https://www.npmjs.com/package/${pkg.name}`
}

/** A package's name, version, licence, address and licence text, from its folder. */
export function readPackage(root: string): OpenSourcePackage {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const license: string =
    typeof pkg.license === 'string'
      ? pkg.license
      : (pkg.license?.type ?? (Array.isArray(pkg.licenses) ? pkg.licenses.map((l: { type: string }) => l.type).join(' OR ') : 'UNKNOWN'))
  const file = readdirSync(root)
    .filter((f) => /^(licen[cs]e|copying)([.-]|$)/i.test(f))
    .sort((a, b) => a.length - b.length)[0]
  let text = file ? readFileSync(join(root, file), 'utf8').trim() : ''
  if (!text) {
    // no licence file: its licence, with its author as the copyright holder
    const author: string = (typeof pkg.author === 'string' ? pkg.author : pkg.author?.name) ?? `the ${pkg.name} authors`
    text = license === 'MIT' ? MIT(author) : `${license}\n\nCopyright (c) ${author}`
  }
  return { name: pkg.name, version: pkg.version, license, url: packageUrl(pkg), text }
}

/** The nearest folder on the way up from `from` whose node_modules has the package `name`, as Node finds it. */
function findPackage(from: string, name: string): string | null {
  for (let dir = from; ; dir = dirname(dir)) {
    const at = join(dir, 'node_modules', name)
    if (existsSync(join(at, 'package.json'))) return at
    if (dirname(dir) === dir) return null
  }
}

/** The packages in these folders (and the code they carry from other projects), one entry per name and version, sorted by name. */
export function listPackages(roots: Iterable<string>): OpenSourcePackage[] {
  const out = new Map<string, OpenSourcePackage>()
  for (const root of roots) {
    if (!existsSync(join(root, 'package.json'))) continue
    const p = readPackage(root)
    out.set(`${p.name}@${p.version}`, p)
    for (const c of CARRIED[p.name] ?? []) {
      const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
      const spec: string = pkg.devDependencies?.[c.name] ?? pkg.peerDependencies?.[c.name] ?? pkg.dependencies?.[c.name] ?? ''
      const from = findPackage(root, c.licenseOf)
      if (!from) continue
      const lic = readPackage(from)
      const version = spec.replace(/^[\^~=v]+/, '')
      out.set(`${c.name}@${version}`, { name: c.name, version, license: lic.license, url: `https://www.npmjs.com/package/${c.name}`, text: lic.text })
    }
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
}

/** Every package the app at `appRoot` depends on to run (its dependencies and theirs, not its dev tools), by folder. */
export function dependencyRoots(appRoot: string): string[] {
  const seen = new Set<string>()
  const visit = (root: string) => {
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
    for (const name of Object.keys(pkg.dependencies ?? {})) {
      // type declarations: no code in the app
      if (name.startsWith('@types/')) continue
      const at = findPackage(root, name)
      if (!at || seen.has(at)) continue
      seen.add(at)
      visit(at)
    }
  }
  visit(appRoot)
  return [...seen]
}

/** The app's version (from its package.json), the commit it was built from and the day, for the About box. */
export function buildInfo(appRoot: string): { version: string; commit: string; date: string } {
  const version: string = JSON.parse(readFileSync(join(appRoot, 'package.json'), 'utf8')).version
  // A container build has no .git: the deploy script passes the commit in APP_COMMIT instead.
  let commit = (process.env.APP_COMMIT ?? '').trim()
  if (!commit) {
    try {
      commit = execSync('git rev-parse --short HEAD', { cwd: appRoot, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
    } catch {
      // not a git checkout (a downloaded copy): no commit
    }
  }
  return { version, commit, date: new Date().toISOString().slice(0, 10) }
}

/**
 * The plugins that list the open-source packages: `app` for the app's build (it also serves the list on the dev
 * server) and `worker` for each worker's build. Workers are bundled while the app is, before the app's bundle is
 * written, so the app's plugin writes the list once everything is in.
 */
export function openSource(appRoot: string): { app: Plugin; worker: () => Plugin } {
  const roots = new Set<string>()
  const collect = (bundle: Record<string, { type: string; modules?: Record<string, { renderedLength: number }> }>) => {
    for (const out of Object.values(bundle)) {
      if (out.type !== 'chunk' || !out.modules) continue
      for (const [id, m] of Object.entries(out.modules)) {
        // a module the bundler kept no code of does not ship
        if (m.renderedLength <= 0) continue
        const root = packageRoot(id)
        if (root) roots.add(root)
      }
    }
  }
  const app: Plugin = {
    name: 'open-source',
    configureServer(server) {
      server.middlewares.use(`/${LICENSES_FILE}`, (_req, res) => {
        res.setHeader('Content-Type', 'application/json')
        res.end(JSON.stringify(listPackages(dependencyRoots(appRoot))))
      })
    },
    generateBundle(_options, bundle) {
      collect(bundle)
      this.emitFile({ type: 'asset', fileName: LICENSES_FILE, source: JSON.stringify(listPackages(roots)) })
    },
  }
  const worker = (): Plugin => ({
    name: 'open-source-worker',
    generateBundle(_options, bundle) {
      collect(bundle)
    },
  })
  return { app, worker }
}
