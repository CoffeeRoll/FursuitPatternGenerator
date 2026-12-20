import { describe, expect, it } from 'vitest'
import { defaultFoamLayout, type Design } from '../src/model/design'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { dartToSpot } from '../src/model/darts'
import { seamsFromCut } from '../src/model/furSeams'
import { buildPattern, checkFurStaged, checkLimits, FOAM_STRETCH_LIMIT, type FurCheck } from '../src/pattern/buildPattern'
import { loadStyledPresets } from './presetLoader'

const raccoon = (): Design => {
  const d = structuredClone(loadStyledPresets('toony').find((p) => p.id === 'raccoon')!.design)
  d.features.baseType = 'foam'
  return d
}
const SPLIT = { autoSplit: 0.12, quality: 'draft' as const }
const foamCheck = (d: Design): FurCheck => {
  const { check, search } = checkFurStaged(d, SPLIT, undefined, 'foam')
  const cuts = search.map((s) => s()).filter((c) => !!c)
  return { ...check, cuts }
}

describe('foam check', () => {
  const d = raccoon()
  const check = foamCheck(d)
  const cheek = check.pieces.find((p) => p.name.startsWith('Cheek'))!

  it('measures the foam pieces on the foam mid-surface, as the pattern flattens them, with the foam limits', () => {
    expect(check.layer).toBe('foam')
    const flat = buildPattern(d, { seamAllowance: 6.35, quality: 'draft', autoSplit: 0 }).pieces.find((p) => p.group === 'foam' && p.name.startsWith('Cheek'))!
    expect(Math.abs(cheek.stretch - flat.stats.maxStretch)).toBeLessThan(0.005)
    const lim = checkLimits('foam')
    expect(lim.limit).toBe(FOAM_STRETCH_LIMIT)
    for (const p of check.pieces) {
      if (p.status === 'failed') continue
      const want = p.stretch > lim.limit ? 'stretch' : p.width < lim.narrow ? 'narrow' : p.stretch > lim.snug ? 'snug' : 'ok'
      expect(p.status, p.name).toBe(want)
    }
    expect(cheek.status).toBe('stretch')
    // no seam of the built-in foam needs a very steep bevel
    expect(check.bevels).toEqual([])
  }, 60_000)

  it('finds the cuts the pattern makes across too-curved foam pieces, and Keep as a seam divides the piece there', () => {
    const regions = buildRegions(designHead(d), d)
    const cut = check.cuts.find((c) => c.name.startsWith('Cheek'))!
    expect(cut).toBeTruthy()
    expect(regions.foam.some((r) => cut.key.startsWith(r.id + '#'))).toBe(true)
    let n = 0
    const seams = seamsFromCut(designHead(d), regions.foamSeams, cut.lines, () => `keep${n++}`)
    expect(seams.length).toBeGreaterThan(0)
    for (const s of seams) {
      expect(s.mirror).toBe(cut.lines.length % 2 === 0)
      expect(s.start).not.toBeNull()
      expect(s.end).not.toBeNull()
    }
    const kept: Design = { ...d, foamLayout: { ...defaultFoamLayout(), seams } }
    const after = buildRegions(designHead(kept), kept)
    expect(after.foamDangling).toEqual([])
    expect(after.foam.length).toBeGreaterThan(regions.foam.length)
    // the fur is not touched
    expect(JSON.stringify(after.fur)).toBe(JSON.stringify(regions.fur))
    // the kept seam does the pattern's split: the cheek is no longer cut by the pattern
    expect(foamCheck(kept).cuts.some((c) => c.name === 'Cheek')).toBe(false)
  }, 120_000)

  it('adds a dart from the nearest edge to the worst spot of a too-curved piece, which lowers its stretch', () => {
    const model = designHead(d)
    const edited: Design = { ...d, foamLayout: { ...defaultFoamLayout(), edits: {} } }
    const regions = buildRegions(model, d)
    const r = regions.foam.find((x) => cheek.key.startsWith(x.id + '#'))!
    const poly = r.geom[Number(cheek.key.split('#')[1])]
    const dart = dartToSpot(model, regions.foamSeams, poly, cheek.hotspot, cheek.pair, 'dart1')!
    expect(dart).toBeTruthy()
    expect(dart.points[1]).toEqual([...cheek.hotspot])
    const withDart: Design = { ...edited, foamLayout: { ...defaultFoamLayout(), darts: [dart] } }
    const after = buildRegions(designHead(withDart), withDart)
    expect(after.dartCuts.length).toBeGreaterThan(0)
    expect(after.dartCuts.every((c) => !c.problem)).toBe(true)
    const st = checkFurStaged(withDart, undefined, undefined, 'foam').check.pieces.find((p) => p.name.startsWith('Cheek'))!
    expect(st.stretch).toBeLessThan(cheek.stretch)
  }, 120_000)
})
