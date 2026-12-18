import { describe, expect, it } from 'vitest'
import { buildPattern } from '../src/pattern/buildPattern'
import { HeadModel } from '../src/model/headModel'
import { buildRegions } from '../src/model/regions'
import { computeFit, EYE_RIM_LIMIT } from '../src/model/fit'
import { PILE_MAX, PILE_MIN, defaultFur, sanitizeDesign, type Design } from '../src/model/design'
import { maxPile, pileAt, pileText, trimmedPileAt } from '../src/model/fur'
import { rasterizeFlow, sampleFlow } from '../src/render/furFlow'
import { buildHeadMesh } from '../src/render/headGeometry'
import { buildEarParts } from '../src/render/featureGeometry'
import { loadPresets } from './presetLoader'

const preset = (id: string): Design => structuredClone(loadPresets().find((p) => p.id === id)!.design)
const draft = { seamAllowance: 6.35, quality: 'draft' as const }

describe('pile length', () => {
  it('fills in fur defaults for old designs', () => {
    const d = sanitizeDesign({ ...preset('wolf'), fur: undefined, markings: preset('wolf').markings.map((m) => ({ ...m, pile: undefined })) })
    expect(d.fur).toEqual(defaultFur())
    expect(d.markings.every((m) => m.pile === null)).toBe(true)
  })

  it('clamps pile lengths', () => {
    const d = sanitizeDesign({ ...preset('wolf'), fur: { pile: 500, trim: 'no' } })
    expect(d.fur.pile).toBe(PILE_MAX)
    expect(d.fur.trim).toBe(true)
    const e = sanitizeDesign({ ...preset('wolf'), fur: { pile: -3, trim: false } })
    expect(e.fur.pile).toBe(PILE_MIN)
    expect(e.fur.trim).toBe(false)
  })

  it('every preset carries a pile', () => {
    for (const p of loadPresets()) {
      const d = sanitizeDesign(p.design)
      expect(d.fur.pile, p.id).toBeGreaterThanOrEqual(PILE_MIN)
    }
  })

  it('formats pile in mm and inches', () => {
    expect(pileText(22)).toBe('22 mm (7/8") pile')
    expect(pileText(25.4)).toBe('25 mm (1") pile')
    expect(pileText(38)).toBe('38 mm (1 1/2") pile')
  })

  it('uses a marking pile inside the marking', () => {
    const d = preset('fox')
    const cheeks = d.markings.find((m) => m.pile !== null)!
    expect(cheeks.pile).toBe(40)
    expect(maxPile(d)).toBe(40)
    const model = new HeadModel(d.params)
    const regions = buildRegions(model, d)
    const r = regions.fur.find((x) => x.marking?.id === cheeks.id)!
    // a point well inside the marking region
    const outline = r.geom[0][0]
    let best: [number, number] | null = null
    for (let a = 0; a < 200 && !best; a++) {
      const i = Math.floor((a * 7919) % outline.length)
      const j = Math.floor((a * 104729 + outline.length / 2) % outline.length)
      const u = (outline[i][0] + outline[j][0]) / 2
      const v = (outline[i][1] + outline[j][1]) / 2
      if (regions.fur.findLastIndex((x) => x.geom.some((poly) => pointIn(u, v, poly))) === regions.fur.indexOf(r)) best = [u, v]
    }
    expect(best).not.toBeNull()
    expect(pileAt(d, regions, best![0], best![1])).toBe(40)
    // the nose is bare: halfway between the tip and the top of the nose outline
    const ring = regions.nose[0][0]
    const top = ring.filter(([u]) => Math.abs(u) < 0.2).reduce((m, [, v]) => Math.max(m, v), 0)
    expect(top).toBeGreaterThan(0)
    expect(trimmedPileAt(d, regions, 0, top / 2)).toBe(0)
  })

  it('prints the pile on fur pieces', () => {
    const d = preset('fox')
    const r = buildPattern(d, draft)
    const fur = r.pieces.filter((p) => p.group === 'fur')
    expect(fur.length).toBeGreaterThan(0)
    for (const p of fur) expect(p.info.some((l) => / pile$/.test(l)), p.name).toBe(true)
    expect(r.pieces.filter((p) => p.group === 'foam').every((p) => !p.info.some((l) => / pile$/.test(l)))).toBe(true)
    expect(fur.some((p) => p.info.some((l) => l.includes('40 mm')))).toBe(true)
    expect(fur.some((p) => p.info.some((l) => l.includes(`${d.fur.pile} mm`)))).toBe(true)
  })

  it('gives ear-tip parts the tip pile', () => {
    const d = preset('fox')
    const tip = d.markings.find((m) => m.type === 'earTips' && m.enabled)
    if (!tip) return
    tip.pile = 12
    const parts = buildEarParts(new HeadModel(d.params), d, 'left')
    expect(parts.some((p) => p.pile === 12)).toBe(true)
    expect(parts.some((p) => p.pile === d.fur.pile)).toBe(true)
  })
})

function pointIn(u: number, v: number, poly: [number, number][][]): boolean {
  const inRing = (ring: [number, number][]) => {
    let c = false
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]
      const [xj, yj] = ring[j]
      if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) c = !c
    }
    return c
  }
  return inRing(poly[0]) && !poly.slice(1).some(inRing)
}

describe('fit with fur', () => {
  it('adds the fur to the outside size only', () => {
    const d = preset('wolf')
    const model = new HeadModel(d.params)
    const regions = buildRegions(model, d)
    const bare = computeFit(model, regions)
    const fit = computeFit(model, regions, d)
    expect(fit.status).toBe(bare.status)
    expect(fit.minClearance).toBeCloseTo(bare.minClearance)
    expect(fit.fur!.finished.width).toBeGreaterThan(fit.head.width + d.fur.pile * 0.5)
    expect(fit.fur!.finished.width).toBeLessThan(fit.head.width + 2 * d.fur.pile + 2)
  })

  it('warns when long fur reaches the eyes', () => {
    const d = preset('wolf')
    const model = new HeadModel(d.params)
    const regions = buildRegions(model, d)
    const trimmed = computeFit(model, regions, d).fur!
    expect(trimmed.visionBlocked).toBe(d.fur.pile * 0.22 > EYE_RIM_LIMIT)
    d.fur.trim = false
    const shaggy = computeFit(model, regions, d).fur!
    expect(shaggy.eyeRim).toBeGreaterThan(trimmed.eyeRim)
    expect(shaggy.visionBlocked).toBe(true)
  })
})

describe('fur nap from the pattern', () => {
  it('gives one unit direction per sewn head triangle', () => {
    const d = preset('wolf')
    const r = buildPattern(d, { ...draft, flowOnly: true })
    expect(r.pieces).toEqual([])
    const f = r.flow!
    expect(f.length).toBeGreaterThan(9 * 200)
    expect(f.length % 9).toBe(0)
    for (let t = 0; t < f.length; t += 9) {
      expect(Math.hypot(f[t + 6], f[t + 7], f[t + 8])).toBeCloseTo(1, 4)
    }
    // Mirrored halves: the symmetric design gives mirror-image flow.
    let left = 0
    let right = 0
    for (let t = 0; t < f.length; t += 9) {
      const u = (f[t] + f[t + 2] + f[t + 4]) / 3
      if (u > 0.05) left += f[t + 6]
      if (u < -0.05) right += f[t + 6]
    }
    // (Each half is meshed and flattened on its own, so the sums differ by a few percent:
    // measured 0.1-5% across head shapes, mostly beside the centre seam at the back.)
    expect(Math.abs(left + right)).toBeLessThan(0.06 * Math.abs(left))
  })

  it('points mostly backwards on the top of the head', () => {
    const d = preset('wolf')
    const f = buildPattern(d, { ...draft, flowOnly: true }).flow!
    const field = rasterizeFlow(f)
    const head = buildHeadMesh(new HeadModel(d.params), 40, 40)
    const nap = sampleFlow(field, head.uvs)
    let covered = 0
    let back = 0
    let top = 0
    const n = head.uvs.length / 2
    for (let i = 0; i < n; i++) {
      const l = Math.hypot(nap[3 * i], nap[3 * i + 1], nap[3 * i + 2])
      if (l > 0.5) covered++
      const u = head.uvs[2 * i] * 2 * Math.PI - Math.PI
      const v = head.uvs[2 * i + 1]
      if (Math.abs(u) < 0.4 && v > 0.4 && v < 0.8 && l > 0.5) {
        top++
        if (nap[3 * i + 2] < 0) back++
      }
    }
    expect(covered / n).toBeGreaterThan(0.75)
    expect(top).toBeGreaterThan(0)
    expect(back / top).toBeGreaterThan(0.8)
  })

  it('also returns the flow with a full pattern when asked', () => {
    const r = buildPattern(preset('cat'), { ...draft, flow: true })
    expect(r.pieces.length).toBeGreaterThan(0)
    expect(r.flow!.length).toBeGreaterThan(0)
    expect(buildPattern(preset('cat'), draft).flow).toBeUndefined()
  })
})
