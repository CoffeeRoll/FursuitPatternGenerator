import { describe, expect, it } from 'vitest'
import { buildPattern } from '../src/pattern/buildPattern'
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
