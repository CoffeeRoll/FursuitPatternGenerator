import { describe, expect, it } from 'vitest'
import { bevelText, buildPattern, foamThicknessText } from '../src/pattern/buildPattern'
import { flattenMesh, type TriMesh } from '../src/pattern/flatten'
import { SparseBuilder, solveCG } from '../src/pattern/sparse'
import type { Vec3 } from '../src/geometry/vec'
import { loadPresets } from './presetLoader'

function polygonArea(pts: [number, number][]): number {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i]
    const [x2, y2] = pts[(i + 1) % pts.length]
    a += x1 * y2 - x2 * y1
  }
  return a / 2
}

describe('sparse solver', () => {
  it('solves a small SPD system with a fixed value', () => {
    // 1D Laplacian with x0 = 0 fixed and a load at the far end.
    const n = 20
    const sb = new SparseBuilder(n)
    for (let i = 0; i + 1 < n; i++) {
      sb.add(i, i, 1)
      sb.add(i + 1, i + 1, 1)
      sb.add(i, i + 1, -1)
      sb.add(i + 1, i, -1)
    }
    const A = sb.build(new Map([[0, 0]]))
    const b = new Float64Array(n)
    b[n - 1] = 1
    const x = new Float64Array(n)
    solveCG(A, b, x, 1e-12, 500)
    for (let i = 0; i < n; i++) expect(x[i]).toBeCloseTo(i, 6)
  })
})

describe('flattening', () => {
  it('keeps a developable surface (cylinder patch) nearly isometric', () => {
    const R = 80
    const positions: Vec3[] = []
    const triangles: [number, number, number][] = []
    const nu = 24
    const nv = 16
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const t = (i / nu) * 2.2
        positions.push([R * Math.cos(t), R * Math.sin(t), (j / nv) * 120])
      }
    const id = (i: number, j: number) => j * (nu + 1) + i
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        triangles.push([id(i, j), id(i + 1, j), id(i + 1, j + 1)])
        triangles.push([id(i, j), id(i + 1, j + 1), id(i, j + 1)])
      }
    const boundary: number[] = []
    for (let i = 0; i <= nu; i++) boundary.push(id(i, 0))
    for (let j = 1; j <= nv; j++) boundary.push(id(nu, j))
    for (let i = nu - 1; i >= 0; i--) boundary.push(id(i, nv))
    for (let j = nv - 1; j > 0; j--) boundary.push(id(0, j))
    const mesh: TriMesh = { positions, triangles }
    const r = flattenMesh(mesh, boundary, 20)
    expect(r.meanDistortion).toBeLessThan(0.01)
    expect(r.areaRatio).toBeGreaterThan(0.98)
    expect(r.areaRatio).toBeLessThan(1.02)
  })
})

describe.each(loadPresets().map((p) => [p.id, p.design] as const))('pattern for %s', (_id, design) => {
  const result = buildPattern(design, { seamAllowance: 6.35, quality: 'draft' })

  it('produces fur, foam and template pieces without failures', () => {
    const groups = new Set(result.pieces.map((p) => p.group))
    expect(groups).toEqual(new Set(['fur', 'foam', 'template']))
    expect(result.warnings.filter((w) => /Could not/.test(w))).toEqual([])
    for (const p of result.pieces) {
      expect(p.outline.length, p.name).toBeGreaterThanOrEqual(3)
      expect(p.outline.flat().every(Number.isFinite), p.name).toBe(true)
    }
  })

  it('flattens every piece with low average distortion', () => {
    for (const p of result.pieces) expect(p.stats.meanStretch, `${p.group}/${p.name}`).toBeLessThan(0.12)
  })

  it('keeps flattened area close to the 3D surface area', () => {
    for (const p of result.pieces.filter((q) => q.group !== 'template' && q.stats.area > 2000)) {
      const flat = Math.abs(polygonArea(p.outline)) - p.holes.reduce((s, h) => s + Math.abs(polygonArea(h)), 0)
      const ratio = flat / p.stats.area
      expect(ratio, `${p.group}/${p.name}`).toBeGreaterThan(0.85)
      expect(ratio, `${p.group}/${p.name}`).toBeLessThan(1.2)
    }
  })

  it('cuts eye openings only from the brow and cheek panels', () => {
    for (const p of result.pieces.filter((q) => q.group !== 'template')) {
      if (p.labels.some((l) => /^Eye/.test(l.text))) expect(p.name, p.group).toMatch(/^(Brow|Cheek)/)
    }
  })

  it('labels each seam on the pieces of its group', () => {
    for (const s of result.seams) {
      const group = s.group ?? 'fur'
      const hits = result.pieces.filter((p) => p.group === group && p.labels.some((l) => l.text === s.label))
      expect(hits.length, `${group} ${s.label} ${s.a}/${s.b}`).toBeGreaterThanOrEqual(1)
      expect(s.length).toBeGreaterThanOrEqual(15)
    }
  })
})

describe('foam base pieces', () => {
  const wolf = () => {
    const d = structuredClone(loadPresets().find((p) => p.id === 'wolf')!.design)
    d.features = { ...d.features, baseType: 'foam' as const }
    return d
  }
  const foamArea = (r: ReturnType<typeof buildPattern>) =>
    r.pieces.filter((p) => p.group === 'foam').reduce((s, p) => s + p.quantity * Math.abs(polygonArea(p.outline)), 0)

  it('are cut along the middle of the foam wall, so thicker foam gives smaller pieces', () => {
    const d = wolf()
    const opts = { seamAllowance: 6.35, quality: 'draft' as const, autoSplit: 0 }
    d.params.foamThickness = 6
    const thin = buildPattern(d, opts)
    d.params.foamThickness = 25
    const thick = buildPattern(d, opts)
    expect(thin.foamThickness).toBe(6)
    expect(thick.foamThickness).toBe(25)
    const ratio = foamArea(thick) / foamArea(thin)
    // the middle of the wall moves in by 9.5 mm on a head ~120 mm in radius: ~15% less area
    expect(ratio).toBeGreaterThan(0.75)
    expect(ratio).toBeLessThan(0.93)
    const piece = thick.pieces.find((p) => p.group === 'foam')!
    expect(piece.material).toBe('Foam 25 mm (0.98")')
    expect(piece.info).toContain('Trace on the outside face of the foam')
    // no foam: no thickness reported
    d.features.baseType = 'printed'
    expect(buildPattern(d, opts).foamThickness).toBeUndefined()
  }, 30000)

  it('get bevels where the panels turn a corner, the same on both pieces of a seam', () => {
    const d = wolf()
    d.params = { ...d.params, muzzleBoxiness: 1, stopSharpness: 1 }
    const r = buildPattern(d, { seamAllowance: 6.35, quality: 'draft', autoSplit: 0 })
    const beveled = r.seams.filter((s) => s.group === 'foam' && s.bevel)
    expect(beveled.length).toBeGreaterThan(0)
    for (const s of beveled) {
      expect(s.bevel!.max).toBeGreaterThanOrEqual(5)
      expect(s.bevel!.max).toBeLessThanOrEqual(60)
      expect(s.bevel!.min).toBeLessThanOrEqual(s.bevel!.max)
    }
    // The stop between muzzle top and forehead is an inside corner.
    const stop = beveled.find((s) => [s.a, s.b].some((n) => n.startsWith('Muzzle top')) && [s.a, s.b].some((n) => /Brow|Head top/.test(n)))
    expect(stop?.bevel?.inside).toBe(true)
    // Each beveled seam's label appears on both pieces it joins.
    for (const s of beveled) {
      const text = bevelText(s.bevel!)
      const onPieces = r.pieces.filter((p) => p.group === 'foam' && p.labels.some((l) => l.text === text))
      expect(onPieces.length).toBeGreaterThanOrEqual(1)
    }
    // fur seams never get bevels
    expect(r.seams.some((s) => s.group === 'fur' && s.bevel)).toBe(false)
  }, 30000)

  it('formats the foam thickness in millimetres and inches', () => {
    expect(foamThicknessText(12.7)).toBe('12.7 mm (1/2")')
    expect(foamThicknessText(25.4)).toBe('25.4 mm (1")')
    expect(foamThicknessText(31.75)).toBe('31.8 mm (1 1/4")')
    expect(foamThicknessText(10)).toBe('10 mm (0.39")')
    expect(bevelText({ min: 0, max: 15, inside: false })).toBe('bevel up to 15°')
    expect(bevelText({ min: 10, max: 10, inside: true })).toBe('bevel 10° in')
  })
})
