import { describe, expect, it } from 'vitest'
import { DESIGN_VERSION, defaultDesign, earParamsFor, earSideShape, sanitizeDesign, type Design } from '../src/model/design'
import { EarModel } from '../src/model/earModel'
import { EAR_STYLES, applyEarStyle } from '../src/model/earStyles'
import {
  defaultEarFluff,
  earWrap,
  flatFrontLayers,
  flatPoint,
  fluffRing,
  fluffSpan,
  frontRing,
  frontStrips,
  frontZone,
  insetRing,
  sanitizeEarFluff,
  type EarFluff,
} from '../src/model/earWrap'
import { PARAM_DEF_MAP, defaultParams, type HeadParams } from '../src/model/params'
import { earFluffNote, earWrapNote } from '../src/model/earWrapNote'
import { scaleSizes } from '../src/model/scaleToFit'
import { designHead } from '../src/model/designHead'
import { buildEarParts, type EarPart } from '../src/render/featureGeometry'
import { designKey, useStore } from '../src/state/store'
import { loadStyledPresets } from './presetLoader'

/** Distance along the front of the (unfitted) ear at height s from w = a to w = b. */
function across(p: HeadParams, s: number, a: number, b: number): number {
  const ear = new EarModel(p)
  let d = 0
  let prev = ear.inner(a, s)
  for (let i = 1; i <= 400; i++) {
    const q = ear.inner(a + ((b - a) * i) / 400, s)
    d += Math.hypot(q[0] - prev[0], q[1] - prev[1], q[2] - prev[2])
    prev = q
  }
  return d
}

/** Shortest distance from the point (w, s) of the (unfitted) front to the ear's edge: up both sides and across the top. */
function fromEdge(p: HeadParams, w: number, s: number): number {
  const ear = new EarModel(p)
  const q = ear.inner(w, s)
  let m = Infinity
  const near = (e: number[]) => (m = Math.min(m, Math.hypot(e[0] - q[0], e[1] - q[1], e[2] - q[2])))
  for (let i = 0; i <= 1000; i++) {
    near(ear.inner(-1, i / 1000))
    near(ear.inner(1, i / 1000))
  }
  for (let i = 1; i < 100; i++) near(ear.inner(-1 + i / 50, 1))
  return m
}

const area = (ring: [number, number][]) => {
  let a = 0
  for (let i = 0; i + 1 < ring.length; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1]
  return a / 2
}

const withWrap = (d: Design, base: number, tip: number): HeadParams => ({ ...d.params, earWrap: base, earWrapTip: tip })
const styled = (id: string) => applyEarStyle(defaultDesign(), EAR_STYLES.find((s) => s.id === id)!)

describe('ear wrap band', () => {
  it('has two mm sliders in the ear group: 10 mm at the base widening to 20 mm near the tip', () => {
    expect(PARAM_DEF_MAP.earWrap).toMatchObject({ group: 'ears', unit: 'mm', min: 0, max: 40, default: 10 })
    expect(PARAM_DEF_MAP.earWrapTip).toMatchObject({ group: 'ears', unit: 'mm', min: 0, max: 60, default: 20 })
  })

  it('with no width leaves the whole front to the inner ear, as before', () => {
    const w = earWrap(withWrap(defaultDesign(), 0, 0))
    expect(w.wrapped).toBe(false)
    expect(w.top).toBe(1)
    expect(w.span(0.4)).toEqual([-1, 1])
    expect(frontStrips(w, -0.06, 1).map((s) => s.zone)).toEqual(['inner'])
    expect(frontZone(w, 0.99, 0.99)).toBe('inner')
  })

  it('is as wide as asked, measured from the nearest point of the edge', () => {
    const p = withWrap(defaultDesign(), 10, 20)
    const w = earWrap(p)
    expect(w.narrowed).toBe(false)
    for (const s of [0, 0.2, 0.4, 0.6]) {
      if (s >= w.top) continue
      const band = 10 + 10 * s
      const [l, r] = w.span(s)
      expect(fromEdge(p, l, s)).toBeCloseTo(band, 0)
      expect(fromEdge(p, r, s)).toBeCloseTo(band, 0)
      // Across the row it is at least as wide (more where the side slopes in).
      expect(across(p, s, -1, l)).toBeGreaterThan(band - 0.5)
    }
  })

  it('ends the inner ear where the bands from the sides and over the top meet', () => {
    for (const { id, design } of loadStyledPresets('toony')) {
      // The presets' band (the raccoon has none by default, so it is put on here).
      const p = { ...earParamsFor(design, 'left'), earWrap: 10, earWrapTip: 20 }
      const w = earWrap(p)
      expect(w.top, id).toBeGreaterThan(0.5)
      expect(w.top, id).toBeLessThan(1)
      const band = w.base + (w.tip - w.base) * w.top
      const [l, r] = w.span(w.top)
      // The top of the inner ear is a band's width from the edge.
      expect(Math.abs(fromEdge(p, l, w.top) - band), id).toBeLessThan(0.6)
      expect(r - l).toBeCloseTo(0, 6)
      const [l2, r2] = w.span(w.top - 0.05)
      expect(r2 - l2, id).toBeGreaterThan(0)
      // Above the top the front is all band.
      expect(frontZone(w, (l + r) / 2, w.top + 0.01)).toBe('rim')
      expect(frontZone(w, (l2 + r2) / 2, w.top - 0.05)).toBe('inner')
    }
  })

  it('curls round the top of round ears as it does round the sides', () => {
    const cases: [string, HeadParams][] = [
      ...['fluffyRound', 'round', 'nub'].map((id): [string, HeadParams] => [id, withWrap(styled(id), 10, 20)]),
      ['nub 20/40 (narrowed)', withWrap(styled('nub'), 20, 40)],
      ['bear', earParamsFor(loadStyledPresets('toony').find((x) => x.id === 'bear')!.design, 'left')],
    ]
    for (const [name, p] of cases) {
      const w = earWrap(p)
      const band = (s: number) => w.base + (w.tip - w.base) * s
      // The border is at least about the width asked (as narrowed, and as the note says) all the way round.
      for (let k = 0; k <= 20; k++) {
        const s = (w.top * k) / 20
        const [l, r] = w.span(s)
        expect(fromEdge(p, l, s) / band(s), `${name} at ${s}`).toBeGreaterThan(0.8)
        expect(fromEdge(p, r, s) / band(s), `${name} at ${s}`).toBeGreaterThan(0.8)
      }
      // The inner ear still has a good height.
      expect(w.top, name).toBeGreaterThan(0.5)
      if (w.narrowed) {
        const d = { ...defaultDesign(), params: p }
        expect(earWrapNote(d)).toContain(`${Math.round(w.base)} mm at the base and ${Math.round(w.tip)} mm near the tip`)
      }
    }
  })

  it('narrows on small ears so they keep an inner ear', () => {
    const nub = styled('nub')
    // The defaults fit a Nubs ear; twice as wide do not.
    expect(earWrap(withWrap(nub, 10, 20)).narrowed).toBe(false)
    const w = earWrap(withWrap(nub, 20, 40))
    expect(w.narrowed).toBe(true)
    expect(w.base).toBeLessThan(20)
    expect(w.tip / w.base).toBeCloseTo(2, 6)
    expect(w.top).toBeGreaterThan(0.5)
    const [l, r] = w.span(0.25)
    expect(across(withWrap(nub, 20, 40), 0.25, l, r)).toBeGreaterThan(0.29 * across(nub.params, 0.25, -1, 1))
    // Wide ears are left as asked.
    expect(earWrap(withWrap(styled('fluffy'), 10, 20)).narrowed).toBe(false)
  })

  it('gives each ear its own inner ear when the ears differ', () => {
    const d = defaultDesign()
    const a: Design = { ...d, earRight: { ...earSideShape(d.params), earHeight: d.params.earHeight - 35, earWidth: d.params.earWidth - 25 } }
    const left = earWrap(earParamsFor(a, 'left'))
    const right = earWrap(earParamsFor(a, 'right'))
    expect(right.base).toBe(left.base)
    expect(Math.abs(right.top - left.top)).toBeGreaterThan(0.02)
  })

  it('is worked out once per ear shape and band, so the editor, the thumbnails, both 3D ears and the pattern share it', () => {
    const p = { ...defaultParams(), earWrap: 10, earWrapTip: 20 }
    const w = earWrap(p)
    expect(earWrap({ ...p })).toBe(w)
    // Settings that do not change the ear's shape or the band find the same zones.
    expect(earWrap({ ...p, headWidth: p.headWidth + 10, earSpread: p.earSpread + 5 })).toBe(w)
    for (const change of [{ earHeight: p.earHeight + 1 }, { earNotch: 0.3 }, { earWrap: 11 }, { earWrapTip: 19 }]) {
      const other = earWrap({ ...p, ...change })
      expect(other, JSON.stringify(change)).not.toBe(w)
      expect(earWrap({ ...p, ...change })).toBe(other)
    }
    expect(earWrap({ ...p, earWrapTip: 19 }).top).toBeGreaterThan(w.top)
    expect(earWrap(p)).toBe(w)
  })

  it('says which ear gets a narrower band than asked', () => {
    const nubs = EAR_STYLES.find((st) => st.id === 'nub')!.shape
    const small = { ...defaultParams(), ...nubs, earWrap: 18, earWrapTip: 22 }
    const big = { ...earSideShape(defaultParams()), earHeight: 160, earWidth: 120 }
    expect(earWrap(earParamsFor({ params: small, earRight: big }, 'left')).narrowed).toBe(true)
    expect(earWrap(earParamsFor({ params: small, earRight: big }, 'right')).narrowed).toBe(false)
    // Only the small left ear is narrowed: the note names it, with its own widths.
    const left = earWrap(small)
    expect(earWrapNote({ params: small, earRight: big })).toBe(
      `On the left ear the back fur wraps ${Math.round(left.base)} mm at the base and ${Math.round(left.tip)} mm near the tip, so there is still an inner ear.`,
    )
    // Only the small right ear is narrowed.
    const bigLeft = { ...small, ...big }
    expect(earWrapNote({ params: bigLeft, earRight: earSideShape(small) })).toMatch(/^On the right ear /)
    // Both narrowed by different amounts: each ear's widths.
    const smaller = { ...earSideShape(small), earWidth: nubs.earWidth! * 0.7 }
    expect(earWrapNote({ params: small, earRight: smaller })).toMatch(/^The back fur wraps .* on the left ear and .* on the right ear, so each still has an inner ear\.$/)
    // Matching ears, or no narrowing.
    expect(earWrapNote({ params: small, earRight: null })).toMatch(/^On these ears /)
    expect(earWrapNote({ params: { ...defaultParams(), earWrap: 10, earWrapTip: 20 }, earRight: null })).toBeNull()
  })

  it('scales with Scale to fit', () => {
    const s = scaleSizes({ earWrap: 10, earWrapTip: 20 }, 1.2)
    expect(s.earWrap).toBeCloseTo(12, 6)
    expect(s.earWrapTip).toBeCloseTo(24, 6)
  })

  it('splits the front into strips that cover it with no gap', () => {
    const w = earWrap(withWrap(defaultDesign(), 10, 20))
    const strips = frontStrips(w, -0.06, 0.8)
    expect(strips.map((s) => s.zone)).toEqual(w.top < 0.8 ? ['rim', 'inner', 'rim', 'rim'] : ['rim', 'inner', 'rim'])
    for (const s of [0, 0.3, Math.min(0.79, w.top - 0.01)]) {
      const at = strips.filter((t) => s >= t.s0 && s <= t.s1).map((t) => [t.from(s), t.to(s)])
      expect(at[0][0]).toBe(-1)
      expect(at[1][0]).toBeCloseTo(at[0][1], 9)
      expect(at[2][0]).toBeCloseTo(at[1][1], 9)
      expect(at[2][1]).toBe(1)
    }
  })

  it('draws the inner ear and the fluff as closed counter-clockwise rings', () => {
    const w = earWrap(withWrap(defaultDesign(), 10, 20))
    const ring = insetRing(w, 0, 1)!
    expect(ring[0]).toEqual(ring[ring.length - 1])
    expect(area(ring)).toBeGreaterThan(0)
    expect(Math.max(...ring.map((q) => q[1]))).toBeCloseTo(w.top, 6)
    const cut = insetRing(w, 0, 0.3)!
    expect(Math.max(...cut.map((q) => q[1]))).toBeCloseTo(0.3, 6)
    expect(area(cut)).toBeLessThan(area(ring))
    const f = { ...defaultEarFluff(), enabled: true, size: 0.5 }
    const fr = fluffRing(w, f, 0)!
    expect(area(fr)).toBeGreaterThan(0)
    expect(area(fr)).toBeLessThan(area(ring))
    expect(Math.max(...fr.map((q) => q[1]))).toBeCloseTo(0.5 * w.top, 6)
    for (const s of [0, 0.1, 0.2]) {
      const [fl, frr] = fluffSpan(w, f, s)
      const [l, r] = w.span(s)
      expect(fl).toBeGreaterThanOrEqual(l - 1e-9)
      expect(frr).toBeLessThanOrEqual(r + 1e-9)
    }
  })
})

describe('saved designs and the ear wrap', () => {
  it('keep no band and no ear fluff when saved before version 3', () => {
    for (const version of [1, 2]) {
      const d = sanitizeDesign({ version, params: { earHeight: 130 } })
      expect(d.version).toBe(DESIGN_VERSION)
      expect(d.params.earWrap).toBe(0)
      expect(d.params.earWrapTip).toBe(0)
      expect(d.earFluff.enabled).toBe(false)
    }
    // Saved with no params at all.
    expect(sanitizeDesign({ version: 2 }).params.earWrap).toBe(0)
  })

  it('keep the band they were saved with from version 3 on', () => {
    const d = sanitizeDesign(JSON.parse(JSON.stringify({ ...defaultDesign(), params: { ...defaultDesign().params, earWrap: 7, earWrapTip: 31 } })))
    expect(d.params.earWrap).toBe(7)
    expect(d.params.earWrapTip).toBe(31)
  })

  it('give presets and new designs the default band', () => {
    expect(defaultDesign().params.earWrap).toBe(10)
    expect(defaultDesign().params.earWrapTip).toBe(20)
    // ... except the raccoon, whose ear fronts stay light to the edge (as on a real raccoon) instead of showing
    // a dark band of back fur under its white rims.
    for (const { id, design } of loadStyledPresets('realistic')) {
      expect(design.params.earWrap, id).toBe(id === 'raccoon' ? 0 : 10)
      expect(design.params.earWrapTip, id).toBe(id === 'raccoon' ? 0 : 20)
    }
  })

  it('turn the ear fluff on only in the cat preset (white over its pink inner ear), in both base sets', () => {
    expect(defaultDesign().earFluff.enabled).toBe(false)
    for (const style of ['toony', 'realistic'] as const) {
      for (const { id, design } of loadStyledPresets(style)) {
        expect(design.earFluff.enabled, `${style} ${id}`).toBe(id === 'cat')
        if (id === 'cat') expect(design.earFluff).toEqual({ enabled: true, color: '#fbf8f2', pile: 40, size: 0.3 })
      }
    }
    // Picking an ear style leaves the ear fluff as it was.
    const cat = loadStyledPresets('toony').find((p) => p.id === 'cat')!.design
    for (const style of EAR_STYLES) expect(applyEarStyle(cat, style).earFluff).toEqual(cat.earFluff)
  })

  it('sanitize the ear fluff', () => {
    expect(sanitizeEarFluff(undefined)).toEqual(defaultEarFluff())
    expect(defaultEarFluff().enabled).toBe(false)
    const f = sanitizeEarFluff({ enabled: true, color: '#ABCDEF', pile: 999, size: -1 })
    expect(f).toEqual({ enabled: true, color: '#abcdef', pile: 150, size: 0.2 })
    expect(sanitizeEarFluff({ enabled: 'yes', color: 'red' })).toEqual(defaultEarFluff())
  })

  it('turn the ear fluff on in white, with a note when that is nearly the inner ear colour', () => {
    // White reads on pink, grey and brown inner ears; on a cream one it shows only as longer fur, so a note says so.
    expect(defaultEarFluff().color).toBe('#ffffff')
    const on = { ...defaultEarFluff(), enabled: true }
    const presets = loadStyledPresets('toony')
    const inner = (id: string) => presets.find((p) => p.id === id)!.design.colors.innerEar
    for (const id of ['fox', 'husky', 'raccoon']) expect(earFluffNote(on, inner(id)), id).toMatch(/^Nearly the inner ear’s colour/)
    for (const id of ['cat', 'rabbit', 'wolf', 'bear']) expect(earFluffNote(on, inner(id)), id).toBeNull()
    expect(earFluffNote({ ...on, color: '#b07850' }, inner('fox'))).toBeNull()
    expect(earFluffNote({ ...on, enabled: false }, inner('fox'))).toBeNull()
  })

  it('mark the pattern out of date when the ear fluff is turned on or changed', () => {
    const fox = loadStyledPresets('toony').find((p) => p.id === 'fox')!.design
    useStore.getState().loadDesign(fox)
    const made = designKey(useStore.getState().design)
    useStore.getState().setPatternState({ designKey: made })
    const stale = () => useStore.getState().pattern.designKey !== designKey(useStore.getState().design)
    expect(stale()).toBe(false)
    useStore.getState().setEarFluff({ enabled: true })
    expect(stale()).toBe(true)
    // Each setting of the tuft changes what is cut, so each one changes the key.
    const on = useStore.getState().design
    const changes: Partial<EarFluff>[] = [{ color: '#ff8899' }, { pile: 90 }, { size: 0.4 }, { enabled: false }]
    for (const c of changes) expect(designKey({ ...on, earFluff: { ...on.earFluff, ...c } }), JSON.stringify(c)).not.toBe(designKey(on))
  })
})

/** Surface area of a part's mesh (mm²). */
function meshArea(p: EarPart): number {
  const P = p.mesh.positions
  const I = p.mesh.indices
  let a = 0
  for (let k = 0; k < I.length; k += 3) {
    const [i, j, l] = [I[k] * 3, I[k + 1] * 3, I[k + 2] * 3]
    const u = [P[j] - P[i], P[j + 1] - P[i + 1], P[j + 2] - P[i + 2]]
    const v = [P[l] - P[i], P[l + 1] - P[i + 1], P[l + 2] - P[i + 2]]
    a += Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2
  }
  return a
}

describe('3D ears with the wrap band', () => {
  const fox = loadStyledPresets('toony').find((p) => p.id === 'fox')!.design
  const unwrapped = (d: Design): Design => ({ ...d, params: { ...d.params, earWrap: 0, earWrapTip: 0 } })

  it('build the front as a border of back fur round a smaller inner ear', () => {
    const d = defaultDesign()
    const parts = buildEarParts(designHead(d), d, 'left')
    expect(parts.map((p) => p.role)).toEqual(['outer', 'rim', 'inner'])
    const rim = parts[1]
    expect(rim.color).toBe(d.colors.earOuter)
    expect(rim.pile).toBe(d.earFur.back ?? d.fur.pile)
    expect(parts[2].color).toBe(d.colors.innerEar)
    // The border and the inner ear cover the front with no gap: as much as the old inner ear did.
    const before = buildEarParts(designHead(d), unwrapped(d), 'left').find((p) => p.role === 'inner')!
    expect(meshArea(rim) + meshArea(parts[2])).toBeCloseTo(meshArea(before), -2)
    expect(meshArea(rim)).toBeGreaterThan(0.2 * meshArea(before))
    // Fur on the border turns toward the nearer edge.
    expect(rim.mesh.flow).toBeTruthy()
  })

  it('wrap the tip marking onto the front edge, and the inner ear too with Inner too', () => {
    const model = designHead(fox)
    const tip = fox.markings.find((m) => m.type === 'earTips')!
    const roles = buildEarParts(model, fox, 'left').map((p) => `${p.role}:${p.color}`)
    expect(roles).toEqual([
      `outer:${fox.colors.earOuter}`,
      `tip:${tip.color}`,
      `rim:${fox.colors.earOuter}`,
      `inner:${fox.colors.innerEar}`,
      `tip:${tip.color}`,
    ])
    const inner = structuredClone(fox)
    for (const m of inner.markings) if (m.type === 'earTips') m.extent = 0.7
    const a = buildEarParts(model, fox, 'left').filter((p) => p.role === 'tip')
    const b = buildEarParts(model, inner, 'left').filter((p) => p.role === 'tip')
    expect(meshArea(b[1])).toBeGreaterThanOrEqual(meshArea(a[1]) - 1e-6)
  })
})

describe('3D ear fluff tuft', () => {
  const withFluff = (d: Design, size = 0.55): Design => ({ ...d, earFluff: { enabled: true, color: '#fafafa', pile: 70, size } })

  it('adds a tuft part last, in its own colour and pile, standing out of the ear', () => {
    const d = defaultDesign()
    const model = designHead(d)
    const plain = buildEarParts(model, d, 'left')
    const parts = buildEarParts(model, withFluff(d), 'left')
    expect(parts.map((p) => p.role)).toEqual([...plain.map((p) => p.role), 'fluff'])
    const tuft = parts[parts.length - 1]
    expect(tuft.color).toBe('#fafafa')
    expect(tuft.pile).toBe(70)
    expect(tuft.lift).toBeGreaterThan(0)
    expect(tuft.mesh.flow).toBeTruthy()
    // The other parts are untouched by the tuft.
    for (let i = 0; i < plain.length; i++) expect(Array.from(parts[i].mesh.positions)).toEqual(Array.from(plain[i].mesh.positions))
    // Turned off, there is none.
    expect(buildEarParts(model, { ...withFluff(d), earFluff: { ...withFluff(d).earFluff, enabled: false } }, 'left').some((p) => p.role === 'fluff')).toBe(false)
  })

  it('reaches further up the inner ear with a bigger size, and stands off the inner ear', () => {
    const d = defaultDesign()
    const model = designHead(d)
    const top = (dd: Design) => {
      const P = buildEarParts(model, dd, 'left').find((p) => p.role === 'fluff')!.mesh.positions
      let y = -Infinity
      for (let i = 1; i < P.length; i += 3) y = Math.max(y, P[i])
      return y
    }
    expect(top(withFluff(d, 0.9))).toBeGreaterThan(top(withFluff(d, 0.3)) + 10)
    const parts = buildEarParts(model, withFluff(d), 'left')
    expect(meshArea(parts.find((p) => p.role === 'fluff')!)).toBeGreaterThan(0.1 * meshArea(parts.find((p) => p.role === 'inner')!))
  })

  it('works without a wrap band too (the inner ear is then the whole front)', () => {
    const d = { ...defaultDesign(), params: { ...defaultDesign().params, earWrap: 0, earWrapTip: 0 } }
    const roles = buildEarParts(designHead(d), withFluff(d), 'right').map((p) => p.role)
    expect(roles).toEqual(['outer', 'inner', 'fluff'])
  })
})

describe('flat ear drawings (ear shape editor, style thumbnails)', () => {
  const area = (r: [number, number][]) => {
    let a = 0
    for (let i = 0; i < r.length; i++) {
      const [x0, y0] = r[i]
      const [x1, y1] = r[(i + 1) % r.length]
      a += x0 * y1 - x1 * y0
    }
    return a / 2
  }
  const inside = (r: [number, number][], [x, y]: [number, number]) => {
    let c = false
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i]
      const [xj, yj] = r[j]
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c
    }
    return c
  }
  const look = { back: '#aa5522', inner: '#f0c0c0' }

  it('with no band fill the whole front with the inner ear, as the 3D ear shows it', () => {
    const p = { ...earParamsFor(defaultDesign(), 'left'), earWrap: 0, earWrapTip: 0 }
    const ear = new EarModel(p)
    const layers = flatFrontLayers(ear, earWrap(p), look)
    expect(layers.map((l) => [l.zone, l.color])).toEqual([['back', look.back], ['inner', look.inner]])
    expect(area(layers[1].ring)).toBeCloseTo(area(layers[0].ring), 6)
    expect(area(layers[0].ring)).toBeCloseTo(area(ear.outline(64)), 6)
    expect(area(frontRing(0, 1))).toBeGreaterThan(0)
  })

  it('draw the inner ear inset by the band, matching the 3D zones', () => {
    const p = earParamsFor(defaultDesign(), 'left')
    const ear = new EarModel(p)
    const wrap = earWrap(p)
    const [back, inner] = flatFrontLayers(ear, wrap, look)
    expect(inner.zone).toBe('inner')
    expect(area(inner.ring)).toBeGreaterThan(0.2 * area(back.ring))
    expect(area(inner.ring)).toBeLessThan(0.8 * area(back.ring))
    let checked = 0
    for (let s = 0.05; s < 0.95; s += 0.1)
      for (let w = -0.95; w <= 0.95; w += 0.1) {
        const zone = frontZone(wrap, w, s)
        const [l, r] = wrap.span(s)
        if (Math.min(Math.abs(w - l), Math.abs(w - r)) < 0.04) continue // too close to the line to call
        expect(inside(inner.ring, flatPoint(ear, w, s)), `w ${w.toFixed(2)} s ${s.toFixed(2)}`).toBe(zone === 'inner')
        checked++
      }
    expect(checked).toBeGreaterThan(100)
  })

  it('wrap a tip marking onto the border, and over the inner ear with Inner too', () => {
    const p = earParamsFor(defaultDesign(), 'left')
    const ear = new EarModel(p)
    const wrap = earWrap(p)
    const tip = { color: '#222222', start: 0.6, inner: false }
    const zones = flatFrontLayers(ear, wrap, { ...look, tip }).map((l) => l.zone)
    expect(zones).toEqual(['back', 'tip', 'inner'])
    const both = flatFrontLayers(ear, wrap, { ...look, tip: { ...tip, inner: true } })
    expect(both.map((l) => l.zone)).toEqual(['back', 'tip', 'inner', 'tip'])
    expect(Math.min(...both[3].ring.map(([, y]) => y))).toBeCloseTo(0.6 * ear.H, 6)
    // No band: the tip shows on the front only with Inner too.
    const flat = { ...p, earWrap: 0, earWrapTip: 0 }
    expect(flatFrontLayers(new EarModel(flat), earWrap(flat), { ...look, tip }).map((l) => l.zone)).toEqual(['back', 'inner'])
  })

  it('draw the ear fluff tuft last, in its colour, inside the inner ear', () => {
    const p = earParamsFor(defaultDesign(), 'left')
    const ear = new EarModel(p)
    const wrap = earWrap(p)
    const fluff = { ...defaultEarFluff(), enabled: true, color: '#ffffff' }
    const layers = flatFrontLayers(ear, wrap, { ...look, fluff })
    const last = layers[layers.length - 1]
    expect([last.zone, last.color]).toEqual(['fluff', '#ffffff'])
    const inner = layers.find((l) => l.zone === 'inner')!
    expect(area(last.ring)).toBeLessThan(area(inner.ring))
    expect(flatFrontLayers(ear, wrap, { ...look, fluff: defaultEarFluff() }).some((l) => l.zone === 'fluff')).toBe(false)
  })
})
