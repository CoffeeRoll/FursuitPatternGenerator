import { afterEach, describe, expect, it, vi } from 'vitest'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderToStaticMarkup } from 'react-dom/server'
import { build } from 'vite'
import { buildInfo, dependencyRoots, listPackages, packageRoot, packageUrl, readPackage } from '../build/openSource'
import { BUILD, buildDate, loadLicences, type OpenSourcePackage } from '../src/about'
import { AboutContent } from '../src/components/About'

const app = fileURLToPath(new URL('..', import.meta.url))
const nm = join(app, 'node_modules')

describe('the open-source list', () => {
  it('finds the package a bundled module comes from', () => {
    expect(packageRoot('/a/node_modules/three/build/three.module.js')).toBe('/a/node_modules/three')
    expect(packageRoot('/a/node_modules/@react-three/fiber/dist/x.js')).toBe('/a/node_modules/@react-three/fiber')
    // the innermost copy, for a package nested under another
    expect(packageRoot('/a/node_modules/x/node_modules/y/index.js?commonjs-es-import')).toBe('/a/node_modules/x/node_modules/y')
    expect(packageRoot('\0/a/node_modules/react/index.js?commonjs-module')).toBe('/a/node_modules/react')
    expect(packageRoot('C:\\app\\node_modules\\zustand\\esm\\index.mjs')).toBe('C:/app/node_modules/zustand')
    // the app's own code and the bundler's helpers
    expect(packageRoot('/a/src/App.tsx')).toBeNull()
    expect(packageRoot('\0vite/preload-helper.js')).toBeNull()
  })

  it('links each package to its home page or repository', () => {
    expect(packageUrl({ name: 'a', homepage: 'https://github.com/x/a#readme' })).toBe('https://github.com/x/a')
    expect(packageUrl({ name: 'a', repository: { url: 'git+https://github.com/x/a.git' } })).toBe('https://github.com/x/a')
    expect(packageUrl({ name: 'a', repository: 'git://github.com/x/a.git' })).toBe('https://github.com/x/a')
    expect(packageUrl({ name: 'a', repository: 'git@github.com:x/a.git' })).toBe('https://github.com/x/a')
    expect(packageUrl({ name: 'a', repository: 'github:x/a' })).toBe('https://github.com/x/a')
    expect(packageUrl({ name: 'a', repository: 'x/a' })).toBe('https://github.com/x/a')
    expect(packageUrl({ name: '@s/a' })).toBe('https://www.npmjs.com/package/@s/a')
  })

  it('reads a package’s licence file, or writes out the MIT licence for one without', () => {
    const three = readPackage(join(nm, 'three'))
    expect(three).toMatchObject({ name: 'three', license: 'MIT' })
    expect(three.text).toMatch(/three\.js authors/)
    // react-three-fiber ships no licence file
    const fiber = readPackage(join(nm, '@react-three/fiber'))
    expect(fiber.text).toMatch(/^MIT License\n\nCopyright \(c\) Paul Henschel/)
    expect(fiber.text).toMatch(/Permission is hereby granted/)
  })

  it('lists the reconciler react-three-fiber carries, under React’s licence', () => {
    const list = listPackages([join(nm, '@react-three/fiber'), join(nm, 'three'), join(nm, 'three')])
    expect(list.map((p) => p.name)).toEqual(['@react-three/fiber', 'react-reconciler', 'three'])
    const rec = list[1]
    expect(rec.version).toMatch(/^\d+\.\d+\.\d+$/)
    expect(rec.text).toBe(readPackage(join(nm, 'react')).text)
  })

  it('on the dev server, lists what the app depends on to run, not its dev tools or type declarations', () => {
    const names = listPackages(dependencyRoots(app)).map((p) => p.name)
    for (const n of ['react', 'react-dom', 'scheduler', 'three', 'zustand', 'clipper2-ts', '@react-three/fiber']) expect(names).toContain(n)
    for (const n of ['vite', 'vitest', 'typescript', 'oxlint']) expect(names).not.toContain(n)
    expect(names.some((n) => n.startsWith('@types/'))).toBe(false)
  })

  it('knows the version, the commit and the day it was built', () => {
    const info = buildInfo(app)
    expect(info.version).toBe(JSON.parse(readFileSync(join(app, 'package.json'), 'utf8')).version)
    expect(info.commit).toMatch(/^([0-9a-f]{7,})?$/)
    expect(info.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('a build lists the packages in the app and its workers, with their licences, beside index.html', { timeout: 120_000 }, async () => {
    const out = mkdtempSync(join(tmpdir(), 'about-build-'))
    // a production build, as the site gets (vitest runs as 'test')
    const env = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    try {
      await build({ root: app, configFile: join(app, 'vite.config.ts'), logLevel: 'silent', build: { outDir: out, emptyOutDir: true } })
      const list: OpenSourcePackage[] = JSON.parse(readFileSync(join(out, 'licenses.json'), 'utf8'))
      const names = list.map((p) => p.name)
      for (const n of ['react', 'react-dom', 'three', 'zustand', '@react-three/fiber', '@react-three/drei', 'react-reconciler']) expect(names).toContain(n)
      // used only by the workers
      expect(names).toContain('clipper2-ts')
      // dev tools, and drei's packages the app uses none of
      for (const n of ['vite', 'typescript', 'camera-controls', 'troika-three-text', 'hls.js']) expect(names).not.toContain(n)
      expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)))
      for (const p of list) {
        expect(p.version, p.name).toMatch(/^\d+\.\d+\.\d+/)
        expect(p.license, p.name).not.toBe('UNKNOWN')
        expect(p.url, p.name).toMatch(/^https:\/\//)
        expect(p.text.length, p.name).toBeGreaterThan(100)
      }
      // the version and commit went into the app
      const entry = /assets\/index-[\w-]+\.js/.exec(readFileSync(join(out, 'index.html'), 'utf8'))![0]
      const js = readFileSync(join(out, entry), 'utf8')
      const info = buildInfo(app)
      // (the minifier may quote a string with backticks)
      const quoted = (v: string) => new RegExp(`[\`"']${v.replace(/\./g, '\\.')}[\`"']`)
      expect(js).toMatch(quoted(info.version))
      if (info.commit) expect(js).toMatch(quoted(info.commit))
    } finally {
      process.env.NODE_ENV = env
      rmSync(out, { recursive: true, force: true })
    }
  })
})

const PACKAGES: OpenSourcePackage[] = [
  { name: 'three', version: '0.187.0', license: 'MIT', url: 'https://threejs.org/', text: 'The MIT License\n\nCopyright © 2010-2026 three.js authors' },
  { name: 'clipper2-ts', version: '3.0.0', license: 'BSL-1.0', url: 'https://github.com/countertype/clipper2-ts', text: 'Boost Software License' },
]

describe('the About box', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('shows the version from the build', () => {
    expect(BUILD.version).toBe(JSON.parse(readFileSync(join(app, 'package.json'), 'utf8')).version)
    const html = renderToStaticMarkup(<AboutContent packages={PACKAGES} onClose={() => {}} />)
    expect(html).toContain(`Version ${BUILD.version}`)
    if (BUILD.commit) expect(html).toContain(BUILD.commit)
    expect(html).toMatch(/role="dialog" aria-modal="true"/)
  })

  it('lists each package with its version and licence, opening to its licence text and a link', () => {
    const html = renderToStaticMarkup(<AboutContent packages={PACKAGES} onClose={() => {}} />)
    expect((html.match(/<details>/g) ?? []).length).toBe(2)
    expect(html).toMatch(/three<\/span><span[^>]*>0\.187\.0<\/span><span[^>]*>MIT</)
    expect(html).toContain('BSL-1.0')
    expect(html).toContain('<pre>Boost Software License</pre>')
    expect(html).toContain('<a href="https://github.com/countertype/clipper2-ts" target="_blank" rel="noopener noreferrer">github.com/countertype/clipper2-ts</a>')
  })

  it('shows that the list is loading', () => {
    const html = renderToStaticMarkup(<AboutContent packages={null} onClose={() => {}} />)
    expect(html).toContain('aria-busy="true"')
    expect(html).not.toContain('<details>')
  })

  it('writes the build day in the reader’s date format', () => {
    expect(buildDate('2026-12-28', 'en-US')).toBe('Dec 28, 2026')
    expect(buildDate('2026-12-28', 'de-DE')).toBe('28.12.2026')
    expect(buildDate('')).toBe('')
  })

  it('fetches the list once, and again after a failure', async () => {
    const fail = vi.fn().mockResolvedValue({ ok: false, status: 404 })
    vi.stubGlobal('fetch', fail)
    expect(await loadLicences()).toEqual([])
    const ok = vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve(PACKAGES) })
    vi.stubGlobal('fetch', ok)
    expect(await loadLicences()).toEqual(PACKAGES)
    expect(await loadLicences()).toEqual(PACKAGES)
    expect(ok).toHaveBeenCalledTimes(1)
    expect(ok.mock.calls[0][0]).toMatch(/^\.\/licenses\.json\?v=/)
  })
})
