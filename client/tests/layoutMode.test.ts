import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import {
  COARSE,
  COMPACT_BAR,
  compactBarFor,
  createLayoutStore,
  isStackedMode,
  isPhoneMode,
  PHONE,
  isTextField,
  NOT_DESKTOP,
  layoutModeFor,
  NARROW_BAR,
  nextMode,
  PHONE_LANDSCAPE,
  PHONE_PORTRAIT,
  STACKED,
  TABLET_NARROW,
  TABLET_PORTRAIT,
  type LayoutMode,
  type MediaHost,
} from '../src/hooks/useLayoutMode'

const here = dirname(fileURLToPath(import.meta.url))

/** A tiny evaluator for the media queries used here (width, height, orientation, pointer), for a fake viewport. */
function matches(query: string, v: { w: number; h: number; coarse: boolean }): boolean {
  return query.split(',').some((part) =>
    part
      .trim()
      .split(/\s+and\s+/)
      .every((cond) => {
        const m = /^\((min|max)?-?(width|height|orientation|pointer):\s*([\w.]+?)(px)?\)$/.exec(cond.trim())
        if (!m) throw new Error(`unknown condition ${cond}`)
        const [, minmax, feat, val] = m
        if (feat === 'orientation') return (v.h >= v.w ? 'portrait' : 'landscape') === val
        if (feat === 'pointer') return (v.coarse ? 'coarse' : 'fine') === val
        const x = feat === 'width' ? v.w : v.h
        return minmax === 'min' ? x >= Number(val) : x <= Number(val)
      }),
  )
}

const queryMode = (w: number, h: number): LayoutMode => {
  const v = { w, h, coarse: false }
  const hits = (
    [
      ['phone-landscape', PHONE_LANDSCAPE],
      ['phone-portrait', PHONE_PORTRAIT],
      ['tablet', TABLET_PORTRAIT],
    ] as const
  ).filter(([, q]) => matches(q, v))
  expect(hits.length, `${w}x${h} matches ${hits.map((x) => x[0]).join(' and ')}`).toBeLessThanOrEqual(1)
  return hits[0]?.[0] ?? 'desktop'
}

describe('layout mode', () => {
  it('picks the mode for every target size', () => {
    const cases: [number, number, LayoutMode][] = [
      [320, 568, 'phone-portrait'],
      [320, 658, 'phone-portrait'],
      [360, 740, 'phone-portrait'],
      [375, 548, 'phone-portrait'],
      [390, 664, 'phone-portrait'],
      [412, 839, 'phone-portrait'],
      [568, 320, 'phone-landscape'],
      [750, 342, 'phone-landscape'],
      [863, 360, 'phone-landscape'],
      [600, 960, 'tablet'],
      [673, 841, 'tablet'],
      [768, 1024, 'tablet'],
      [1024, 768, 'desktop'],
      [1280, 800, 'desktop'],
      [1440, 900, 'desktop'],
      [1920, 1080, 'desktop'],
    ]
    for (const [w, h, mode] of cases) {
      expect(layoutModeFor(w, h), `${w}x${h}`).toBe(mode)
      expect(queryMode(w, h), `${w}x${h} by the queries`).toBe(mode)
    }
  })

  it('agrees with the media queries at the edges, and the queries never overlap', () => {
    const ws = [300, 500, 599, 599.98, 600, 601, 767, 767.98, 768, 900, 1023, 1023.98, 1024, 1100]
    const hs = [300, 499, 500, 500.02, 501, 599, 600, 768, 1023, 1024, 1200]
    for (const w of ws) for (const h of hs) expect(layoutModeFor(w, h), `${w}x${h}`).toBe(queryMode(w, h))
  })

  it('uses the compact top bar on phones and on tablets under 768 px wide', () => {
    expect(compactBarFor('phone-portrait', 320)).toBe(true)
    expect(compactBarFor('phone-landscape', 863)).toBe(true)
    expect(compactBarFor('tablet', 673)).toBe(true)
    expect(compactBarFor('tablet', 768)).toBe(false)
    expect(compactBarFor('desktop', 500)).toBe(false)
    for (const [w, h] of [
      [600, 960],
      [673, 841],
      [768, 1024],
      [700, 600],
    ]) {
      expect(matches(TABLET_NARROW, { w, h, coarse: false }), `${w}x${h}`).toBe(compactBarFor(layoutModeFor(w, h), w) && layoutModeFor(w, h) === 'tablet')
    }
  })

  it('the compact top bar query agrees with compactBarFor at the edges', () => {
    const ws = [300, 320, 339.98, 340, 599.98, 600, 767.98, 768, 863, 1023.98, 1024]
    const hs = [300, 320, 499, 500, 500.02, 568, 664, 768, 841, 1024]
    for (const w of ws) for (const h of hs) expect(matches(COMPACT_BAR, { w, h, coarse: true }), `${w}x${h}`).toBe(compactBarFor(layoutModeFor(w, h), w))
  })

  it('the stacked and not-desktop queries agree with the modes at the edges', () => {
    const ws = [300, 320, 599.98, 600, 767.98, 768, 863, 1023.98, 1024, 1280]
    const hs = [300, 320, 499, 500, 500.02, 568, 664, 768, 841, 1024]
    for (const w of ws) {
      for (const h of hs) {
        const mode = layoutModeFor(w, h)
        expect(matches(STACKED, { w, h, coarse: true }), `${w}x${h}`).toBe(isStackedMode(mode))
        expect(matches(NOT_DESKTOP, { w, h, coarse: false }), `${w}x${h}`).toBe(mode !== 'desktop')
        expect(matches(PHONE, { w, h, coarse: true }), `${w}x${h}`).toBe(isPhoneMode(mode))
      }
    }
    expect(isStackedMode('phone-landscape')).toBe(false)
    expect(isStackedMode('desktop')).toBe(false)
  })

  it('keeps the mode while the person types', () => {
    expect(nextMode('phone-portrait', 'phone-landscape', true)).toBe('phone-portrait')
    expect(nextMode('phone-portrait', 'phone-landscape', false)).toBe('phone-landscape')
    expect(nextMode('tablet', 'phone-landscape', true)).toBe('tablet')
    // turning a tablet from portrait to landscape while typing still reaches the desktop layout, as the CSS does
    expect(nextMode('tablet', 'desktop', true)).toBe('desktop')
    expect(nextMode('desktop', 'tablet', true)).toBe('tablet')
    expect(isTextField({ tagName: 'INPUT', type: 'text' })).toBe(true)
    expect(isTextField({ tagName: 'INPUT' })).toBe(true)
    expect(isTextField({ tagName: 'INPUT', type: 'number' })).toBe(true)
    expect(isTextField({ tagName: 'INPUT', type: 'range' })).toBe(false)
    expect(isTextField({ tagName: 'TEXTAREA' })).toBe(true)
    expect(isTextField({ tagName: 'BUTTON' })).toBe(false)
    // a select brings up no keyboard, so it does not hold the layout still
    expect(isTextField({ tagName: 'SELECT' })).toBe(false)
    expect(isTextField(null)).toBe(false)
  })

  it('mobile.css uses the same queries as the code', () => {
    const css = readFileSync(join(here, '../src/mobile.css'), 'utf8')
    for (const q of [PHONE, PHONE_PORTRAIT, PHONE_LANDSCAPE, TABLET_PORTRAIT, TABLET_NARROW, STACKED, NOT_DESKTOP, COMPACT_BAR, NARROW_BAR, COARSE]) {
      expect(css.includes(`@media ${q} {`), q).toBe(true)
    }
    // every rule sits inside a media block: nothing at the top level but comments and @media blocks
    const top = css.replace(/\/\*[\s\S]*?\*\//g, '')
    let depth = 0
    let outside = ''
    for (let i = 0; i < top.length; i++) {
      const c = top[i]
      if (c === '{') depth++
      else if (c === '}') depth--
      else if (depth === 0) outside += c
    }
    expect(outside.replace(/@media[^{]*/g, '').trim()).toBe('')
  })
})

/** A fake window: a viewport size, a pointer type and a focused element, with media change events. */
function fakeHost(w: number, h: number, coarse = true) {
  const v = { w, h, coarse }
  const subs: { q: string; f: () => void }[] = []
  const winSubs: (() => void)[] = []
  const host: MediaHost & { set: (w: number, h: number) => void; focus: (el: unknown) => void; subs: number } = {
    matchMedia: (q: string) => ({
      get matches() {
        return matches(q, v)
      },
      addEventListener: (_t, f) => subs.push({ q, f }),
      removeEventListener: (_t, f) => {
        const i = subs.findIndex((s) => s.q === q && s.f === f)
        if (i >= 0) subs.splice(i, 1)
      },
    }),
    addEventListener: (_t, f) => winSubs.push(f),
    removeEventListener: (_t, f) => {
      const i = winSubs.indexOf(f)
      if (i >= 0) winSubs.splice(i, 1)
    },
    document: { activeElement: null },
    set(nw, nh) {
      v.w = nw
      v.h = nh
      for (const s of [...subs]) s.f()
    },
    focus(el) {
      this.document!.activeElement = el
      for (const f of [...winSubs]) f()
    },
    get subs() {
      return subs.length + winSubs.length
    },
  }
  return host
}

describe('layout store', () => {
  it('is desktop without matchMedia', () => {
    const s = createLayoutStore(undefined)
    expect(s.getSnapshot().mode).toBe('desktop')
  })

  it('follows rotation, keeps the snapshot stable, and unsubscribes', () => {
    const host = fakeHost(390, 664)
    const s = createLayoutStore(host)
    expect(s.getSnapshot()).toEqual({ mode: 'phone-portrait', compactBar: true, coarse: true })
    expect(s.getSnapshot()).toBe(s.getSnapshot())
    let calls = 0
    const off = s.subscribe(() => calls++)
    host.set(664, 390)
    expect(s.getSnapshot().mode).toBe('phone-landscape')
    expect(calls).toBeGreaterThan(0)
    const before = s.getSnapshot()
    const n = calls
    host.set(664, 390)
    expect(s.getSnapshot()).toBe(before)
    expect(calls).toBe(n)
    host.set(673, 841)
    expect(s.getSnapshot()).toEqual({ mode: 'tablet', compactBar: true, coarse: true })
    host.set(768, 1024)
    expect(s.getSnapshot()).toEqual({ mode: 'tablet', compactBar: false, coarse: true })
    off()
    expect(host.subs).toBe(0)
  })

  it('does not switch while a text field has focus, and catches up on blur', () => {
    const host = fakeHost(320, 568)
    const s = createLayoutStore(host)
    s.subscribe(() => {})
    host.focus({ tagName: 'INPUT', type: 'text' })
    host.set(320, 300) // the keyboard shrinks the viewport
    expect(s.getSnapshot().mode).toBe('phone-portrait')
    host.focus(null)
    expect(s.getSnapshot().mode).toBe('phone-landscape')
  })
})
