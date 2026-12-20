import { describe, expect, it } from 'vitest'
import { stretchTintShown } from '../src/state/seamActions'
import { meshOutline } from '../src/render/meshOutline'
import type { MeshArrays } from '../src/render/headGeometry'
import type { Vec3 } from '../src/geometry/vec'

/** A flat grid of nx by ny unit squares from (x0, 0), facing +z. */
function grid(nx: number, ny: number, x0 = 0): MeshArrays {
  const pos: number[] = []
  const nrm: number[] = []
  const idx: number[] = []
  for (let j = 0; j <= ny; j++)
    for (let i = 0; i <= nx; i++) {
      pos.push(x0 + i, j, 0)
      nrm.push(0, 0, 1)
    }
  const at = (i: number, j: number) => j * (nx + 1) + i
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) idx.push(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j), at(i + 1, j + 1), at(i, j + 1))
  return { positions: new Float32Array(pos), normals: new Float32Array(nrm), uvs: new Float32Array((pos.length / 3) * 2), indices: new Uint32Array(idx) }
}

function join(a: MeshArrays, b: MeshArrays): MeshArrays {
  const n = a.positions.length / 3
  const cat = (x: Float32Array, y: Float32Array) => Float32Array.from([...x, ...y])
  return {
    positions: cat(a.positions, b.positions),
    normals: cat(a.normals, b.normals),
    uvs: cat(a.uvs, b.uvs),
    indices: Uint32Array.from([...a.indices, ...[...b.indices].map((k) => k + n)]),
  }
}

const key = (p: Vec3) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`

describe('Seams view: stretch tint', () => {
  const st = (category: string, sub: string | undefined, showCheck: boolean) => ({ category, subTab: { seams: sub }, seamEditor: { showCheck } })

  it('is off in Fur seams until Show stretch is on, always on in Check, and off outside the Seams tab', () => {
    expect(stretchTintShown(st('seams', 'layout', false))).toBe(false)
    expect(stretchTintShown(st('seams', undefined, false))).toBe(false)
    expect(stretchTintShown(st('seams', 'layout', true))).toBe(true)
    expect(stretchTintShown(st('seams', 'check', false))).toBe(true)
    expect(stretchTintShown(st('color', 'check', true))).toBe(false)
    expect(stretchTintShown(st('head', undefined, true))).toBe(false)
  })
})

describe('Seams view: outlines of the ear zones, hair puff and cheek fluff', () => {
  it('draws the perimeter of one piece as one closed line', () => {
    const lines = meshOutline(grid(3, 2))
    expect(lines).toHaveLength(1)
    const pts = lines[0]
    const distinct = new Set(pts.map(key))
    // 2 * (3 + 2) vertices on the edge of a 3 x 2 grid, none inside it
    expect(distinct.size).toBe(10)
    for (const p of pts) expect(p[0] === 0 || p[0] === 3 || p[1] === 0 || p[1] === 2).toBe(true)
    expect(key(pts[0])).toBe(key(pts[pts.length - 1]))
  })

  it('draws no line where two parts meet, only round the outside', () => {
    const lines = meshOutline(join(grid(2, 2), grid(2, 2, 2)))
    expect(lines).toHaveLength(1)
    expect(new Set(lines[0].map(key)).size).toBe(12)
    for (const p of lines[0]) expect(p[0] === 2 && p[1] > 0 && p[1] < 2).toBe(false)
  })

  it('lifts the line off the surface along its normals', () => {
    for (const p of meshOutline(grid(2, 1), 1.5)[0]) expect(p[2]).toBeCloseTo(1.5, 5)
  })
})
