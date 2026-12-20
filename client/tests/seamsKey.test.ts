import { describe, expect, it } from 'vitest'
import type { Design } from '../src/model/design'
import { designHead } from '../src/model/designHead'
import { applyPick, type PickTarget } from '../src/model/picking'
import { buildRegions } from '../src/model/regions'
import { ON_SEAM, SeamLineIndex, noseEdges } from '../src/model/colourSeams'
import type { EvalSeam } from '../src/model/furSeams'
import { buildEarParts } from '../src/render/featureGeometry'
import { meshOutline } from '../src/render/meshOutline'
import { SEAM_PASS_THROUGH, SEWN_PARTS, blocksSeamTools, seamKeyRows } from '../src/state/seamActions'
import { loadStyledPresets } from './presetLoader'

/**
 * The Seams tab's key and the parts around the head: the nose edge is drawn, the key lists every
 * kind of line on the head, the fur neck, hair and cheek fluff let Move seam and Draw seam through,
 * Paint colours every part sewn on by itself, and each ear zone is outlined all round.
 */

const presets: [string, Design][] = (['toony', 'realistic'] as const).flatMap((style) =>
  loadStyledPresets(style).map((p) => [`${style}/${p.id}`, p.design] as [string, Design]),
)

function dressed(d: Design): Design {
  const out = structuredClone(d)
  out.skirt = { ...out.skirt, enabled: true, throat: out.skirt.throat ?? '#8a5a3c' }
  out.hair = { ...out.hair, enabled: true }
  out.cheekFluff = { ...out.cheekFluff, enabled: true }
  out.earFluff = { ...out.earFluff, enabled: true }
  return out
}

describe('nose edge', () => {
  it.each(presets)('%s: the fur edge round the nose is drawn all the way round, once', (_name, design) => {
    const model = designHead(design)
    const regions = buildRegions(model, design)
    const lines = noseEdges(regions)
    expect(lines.length).toBe(regions.nose.length)
    const index = new SeamLineIndex(lines)
    for (const poly of regions.nose) {
      const ring = poly[0]
      // every point of the nose outline that is on the head (not the nose tip at v = 0, not the
      // centre line under it at u = ±pi, which lie inside the nose) is on a drawn line
      for (const [u, v] of ring) {
        if (v < 1e-6 || Math.abs(Math.abs(u) - Math.PI) < 1e-6) continue
        expect(index.distance(u, v)).toBeLessThanOrEqual(ON_SEAM)
      }
    }
    for (const line of lines) {
      expect(line.length).toBeGreaterThan(8)
      for (const [, v] of line) expect(v).toBeGreaterThan(1e-6)
      // a closed loop round the nose: both ends are the same point on the head
      const a = model.point(model.zOfV(line[0][1]), line[0][0])
      const b = model.point(model.zOfV(line[line.length - 1][1]), line[line.length - 1][0])
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(0.5)
    }
  })
})

describe('seam key', () => {
  const seam = (kind: EvalSeam['kind'], hidden = false) => ({ kind, hidden }) as EvalSeam
  it('lists only the kinds of line that are on the head', () => {
    expect(seamKeyRows({ seams: [seam('builtin')], dangling: 0, centre: false, cuts: false })).toEqual(['seam', 'colour'])
    expect(
      seamKeyRows({ seams: [seam('builtin'), seam('custom'), seam('fixed'), seam('builtin', true)], dangling: 1, centre: false, cuts: true }),
    ).toEqual(['seam', 'drawn', 'fixed', 'colour', 'cut', 'hidden', 'open'])
    // centre seams are drawn grey like the lip line; the hidden centre lines of the layout are not drawn
    expect(seamKeyRows({ seams: [seam('builtin'), seam('fixed', true)], dangling: 0, centre: true, cuts: false })).toEqual(['seam', 'fixed', 'colour'])
    expect(seamKeyRows({ seams: [seam('builtin'), seam('fixed', true)], dangling: 0, centre: false, cuts: false })).toEqual(['seam', 'colour'])
  })
})

describe('parts in the Seams tab', () => {
  it('the fur neck, hair and cheek fluff let the seam tools through to the head; the head, ears and eyes do not', () => {
    for (const kind of ['hair', 'cheekFluff', 'skirt', 'throat'] as const) {
      expect(SEAM_PASS_THROUGH.has(kind)).toBe(true)
      expect(blocksSeamTools({ skin: true, passThrough: true })).toBe(false)
    }
    for (const kind of ['ear', 'eye', 'nose', 'piece'] as const) expect(SEAM_PASS_THROUGH.has(kind)).toBe(false)
    expect(blocksSeamTools({ skin: true, headSurface: true })).toBe(true)
    expect(blocksSeamTools({ skin: true, pick: { kind: 'ear' } })).toBe(true)
    expect(blocksSeamTools({})).toBe(false)
  })

  it.each(presets.filter((_, i) => i % 4 === 0))('%s: Paint colours every part sewn on by itself', (_name, preset) => {
    const design = dressed(preset)
    const model = designHead(design)
    const regions = buildRegions(model, design)
    const targets: PickTarget[] = [{ kind: 'hair' }, { kind: 'cheekFluff' }, { kind: 'skirt' }, { kind: 'throat' }]
    for (const side of ['left', 'right'] as const)
      for (const part of new Set(buildEarParts(model, design, side).map((p) => p.role))) targets.push({ kind: 'ear', part, side })
    for (const t of targets) {
      expect(SEWN_PARTS.has(t.kind)).toBe(true)
      const color = '#123456'
      const after = applyPick(design, regions, t, null, { color })
      expect(JSON.stringify(after), JSON.stringify(t)).not.toBe(JSON.stringify(design))
      expect(JSON.stringify(after)).toContain(color)
      // painting again with the same colour changes nothing more
      expect(JSON.stringify(applyPick(after, regions, t, null, { color }))).toBe(JSON.stringify(after))
    }
    expect(applyPick(design, regions, { kind: 'skirt' }, null, { color: '#123456' }).skirt.color).toBe('#123456')
    expect(applyPick(design, regions, { kind: 'throat' }, null, { color: '#123456' }).skirt.throat).toBe('#123456')
  })

  it.each(presets.filter((_, i) => i % 3 === 0))('%s: every ear zone is outlined by closed lines', (_name, preset) => {
    const design = dressed(preset)
    const model = designHead(design)
    for (const side of ['left', 'right'] as const)
      for (const part of buildEarParts(model, design, side)) {
        const lines = meshOutline(part.mesh, 0.4)
        expect(lines.length, part.role).toBeGreaterThan(0)
        for (const line of lines) {
          expect(line.length).toBeGreaterThan(3)
          const a = line[0]
          const b = line[line.length - 1]
          expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), part.role).toBeLessThan(1e-6)
        }
      }
  })
})
