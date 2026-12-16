import { describe, expect, it } from 'vitest'
import { generateStrands, vertexNormals, type ImageLike } from '../src/render/strands'
import { buildParamMesh } from '../src/render/headGeometry'

/** A 100 x 100 mm square in the xy plane facing +z, uv over the square. */
const square = () => {
  const m = buildParamMesh((u, v) => [u * 100, v * 100, 0], 0, 1, 0, 1, 20, 20)
  return { ...m, normals: vertexNormals(m.positions, m.indices) }
}

function image(w: number, h: number, f: (x: number, y: number) => [number, number, number, number]): ImageLike {
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(f(x / w, y / h), (y * w + x) * 4)
  return { width: w, height: h, data }
}

describe('hair strands', () => {
  it('grow at the requested density with combs in the surface and normals out of it', () => {
    const mesh = square()
    const s = generateStrands([{ mesh, flow: [0, -1, 0], color: [1, 0.5, 0], pile: 30 }], { maxStrands: 1e6, density: 2, seed: 3 })
    expect(s.count).toBe(20000)
    for (let i = 0; i < s.count; i += 97) {
      const n = [s.normal[i * 3], s.normal[i * 3 + 1], s.normal[i * 3 + 2]]
      const c = [s.comb[i * 3], s.comb[i * 3 + 1], s.comb[i * 3 + 2]]
      expect(n[2]).toBeCloseTo(1, 4)
      expect(Math.hypot(c[0], c[1], c[2])).toBeCloseTo(1, 4)
      expect(Math.abs(c[2])).toBeLessThan(1e-4)
      // combed down, give or take the random turn
      expect(c[1]).toBeLessThan(-0.9)
      const L = s.params[i * 4]
      expect(L).toBeGreaterThan(30 * 0.8)
      expect(L).toBeLessThan(30 * 1.15)
      // sRGB orange to linear
      expect(s.color[i * 3] / s.color[i * 3 + 1]).toBeCloseTo(1 / 0.214, 1)
      const r = [s.root[i * 3], s.root[i * 3 + 1], s.root[i * 3 + 2]]
      expect(r[0]).toBeGreaterThanOrEqual(0)
      expect(r[0]).toBeLessThanOrEqual(100)
      expect(r[2]).toBeCloseTo(0, 5)
      // clump guides are close by
      expect(Math.hypot(s.clump[i * 3], s.clump[i * 3 + 1], s.clump[i * 3 + 2])).toBeLessThan(10)
    }
  })

  it('keeps to the budget, and any prefix of the strands is spread over the whole surface', () => {
    const s = generateStrands([{ mesh: square(), flow: [0, 1, 0], color: [1, 1, 1], pile: 10 }], { maxStrands: 5000, density: 50 })
    expect(s.count).toBe(5000)
    const quadrants = [0, 0, 0, 0]
    for (let i = 0; i < 400; i++) quadrants[(s.root[i * 3] > 50 ? 1 : 0) + (s.root[i * 3 + 1] > 50 ? 2 : 0)]++
    for (const q of quadrants) expect(q).toBeGreaterThan(60)
  })

  it('reads pile and colour from the painted textures and leaves bare and cut-out areas without hair', () => {
    // left half: 40 mm brown; right half: no pile (nose); top strip: transparent (eye hole)
    const mask = image(64, 64, (x) => (x < 0.5 ? [128, 128, 128, 255] : [0, 0, 0, 255]))
    const color = image(64, 64, (_x, y) => (y > 0.8 ? [0, 0, 0, 0] : [120, 80, 40, 255]))
    const s = generateStrands([{ mesh: square(), flow: [0, 1, 0], colorImage: color, maskImage: mask, maskScale: 80 }], {
      maxStrands: 20000,
      density: 2,
    })
    expect(s.count).toBeGreaterThan(20000 * 0.5 * 0.8 * 0.9)
    expect(s.count).toBeLessThan(20000 * 0.5 * 0.8 * 1.1)
    for (let i = 0; i < s.count; i++) {
      expect(s.root[i * 3]).toBeLessThan(51)
      expect(s.root[i * 3 + 1]).toBeLessThan(82)
    }
    const L = s.params[0]
    expect(L).toBeGreaterThan((128 / 255) * 80 * 0.8)
  })
})

describe('strand chunks', () => {
  it('split the strands into chunks that share one ribbon and cover every strand once', async () => {
    const { buildStrandChunks } = await import('../src/render/strandMaterial')
    const s = generateStrands([{ mesh: square(), flow: [0, -1, 0], color: [1, 0.5, 0], pile: 30 }], { maxStrands: 1e6, density: 2, seed: 3 })
    expect(s.count).toBe(20_000)
    const chunks = buildStrandChunks(s, 7_000)
    expect(chunks.map((g) => g.instanceCount)).toEqual([7_000, 7_000, 6_000])
    expect(new Set(chunks.map((g) => g.index)).size).toBe(1)
    const roots = chunks.map((g) => g.getAttribute('iRoot').array as Float32Array)
    expect(roots[1][0]).toBe(s.root[7_000 * 3])
    expect(roots[2].length).toBe(6_000 * 3)
    for (const r of roots) expect(r.buffer).toBe(s.root.buffer)
  })
})
