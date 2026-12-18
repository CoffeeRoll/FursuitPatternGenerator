import { describe, expect, it } from 'vitest'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildMouth } from '../src/model/mouth'
import { buildSplitHead, fineFrontEdge } from '../src/render/splitHead'

/**
 * With a moving jaw the head is drawn from its own two meshes (the head without the lower jaw,
 * and the jaw), triangulated region by region instead of on the viewport's regular grid. The nose
 * pad on the snout's top front edge and the lip pads have to look as clean there as on the
 * regular mesh: fine triangles at the front, well shaped right up to the front pole, shaded with
 * normals that agree with the triangles.
 */
const BASES: ['toony' | 'realistic', string][] = [
  ['toony', 'cat'],
  ['toony', 'wolf'],
  ['realistic', 'otter'],
  ['realistic', 'rabbit'],
]

type V3 = [number, number, number]

function inside(nose: [number, number][][][], u: number, v: number): boolean {
  let hit = false
  for (const poly of nose)
    for (const ring of poly) {
      let c = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i]
        const [xj, yj] = ring[j]
        if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) c = !c
      }
      if (c) hit = !hit
    }
  return hit
}

function measure(style: 'toony' | 'realistic', id: string) {
  const design = structuredClone(loadStyledPresets(style).find((p) => p.id === id)!.design)
  design.features.movingJaw = true
  const model = designHead(design)
  const regions = buildRegions(model, design)
  const split = buildSplitHead(model, regions, buildMouth(model, regions))!
  const m = split.upper
  const count = m.positions.length / 3
  const P = (i: number): V3 => [m.positions[3 * i], m.positions[3 * i + 1], m.positions[3 * i + 2]]
  const N = (i: number): V3 => [m.normals[3 * i], m.normals[3 * i + 1], m.normals[3 * i + 2]]
  const angle = (a: V3, b: V3) => (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b))))) * 180) / Math.PI
  const noseOff: number[] = []
  const noseEdge: number[] = []
  let flipped = 0
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [m.indices[t], m.indices[t + 1], m.indices[t + 2]]
    const [a, b, c] = ids.map(P)
    if (a[2] < model.zFront - 70) continue
    const e1: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const e2: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
    const face: V3 = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
    if (Math.hypot(...face) < 1e-4) continue
    const off = Math.max(...ids.map((i) => angle(face, N(i))))
    if (off > 90) flipped++
    const u = ids.reduce((s, i) => s + m.uvs[2 * i] * 2 * Math.PI - Math.PI, 0) / 3
    const v = ids.reduce((s, i) => s + m.uvs[2 * i + 1], 0) / 3
    if (!inside(regions.nose, u, v)) continue
    noseOff.push(off)
    noseEdge.push(Math.max(Math.hypot(...e1), Math.hypot(...e2), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2])))
  }
  const at = (arr: number[], f: number) => arr.slice().sort((x, y) => x - y)[Math.min(arr.length - 1, Math.floor(arr.length * f))]
  // the vertices at the front pole, and the ones on the line where the fine front meets the rest
  const vEdge = fineFrontEdge(model, regions)
  const pole: number[] = []
  const seam: V3[] = []
  for (let i = 0; i < count; i++) {
    const v = m.uvs[2 * i + 1]
    if (v < 1e-7) pole.push(i)
    if (Math.abs(v - vEdge) < 1e-6) seam.push(P(i))
  }
  let poleSpread = 0
  for (const i of pole) poleSpread = Math.max(poleSpread, angle(N(pole[0]), N(i)))
  // how far across the texture a triangle at the pole reaches
  let poleSpan = 0
  for (let t = 0; t < m.indices.length; t += 3) {
    const ids = [m.indices[t], m.indices[t + 1], m.indices[t + 2]]
    if (!ids.some((i) => m.uvs[2 * i + 1] < 1e-7)) continue
    const xs = ids.map((i) => m.uvs[2 * i])
    poleSpan = Math.max(poleSpan, Math.max(...xs) - Math.min(...xs))
  }
  let seamGap = 0
  seam.forEach((p, i) => {
    let best = Infinity
    seam.forEach((q, j) => {
      if (i !== j) best = Math.min(best, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]))
    })
    seamGap = Math.max(seamGap, best)
  })
  let vNose = 0
  for (const poly of regions.nose) for (const ring of poly) for (const q of ring) vNose = Math.max(vNose, q[1])
  return {
    flipped,
    noseTriangles: noseOff.length,
    noseOffMedian: at(noseOff, 0.5),
    noseOff90: at(noseOff, 0.9),
    noseEdge95: at(noseEdge, 0.95),
    noseEdgeMax: at(noseEdge, 1),
    poleCount: pole.length,
    poleSpread,
    poleSpan,
    seamCount: seam.length,
    seamGap,
    noseInsideFront: vEdge > vNose,
  }
}

describe('head meshes for a moving jaw', () => {
  for (const [style, id] of BASES) {
    const r = measure(style, id)
    it(`${style} ${id}: the nose is made of fine triangles that face the way they are shaded`, () => {
      // 5 mm triangles gave 60 to 400 on a nose, edges up to 22 mm, and normals 16 to 27 degrees off
      expect(r.noseTriangles).toBeGreaterThan(200)
      expect(r.noseInsideFront).toBe(true)
      // (the realistic otter's wide nose comes out at 3.4 mm rather than 2.3: rows are spaced by
      // the head's typical scale along v, which is larger beside the pole of a wide flat snout)
      expect(r.noseEdge95).toBeLessThan(6)
      expect(r.noseEdgeMax).toBeLessThan(7)
      expect(r.noseOffMedian).toBeLessThan(15)
      expect(r.noseOff90).toBeLessThan(27)
      expect(r.flipped).toBe(0)
    })
    it(`${style} ${id}: one normal at the front pole, whichever side it is reached from`, () => {
      expect(r.poleCount).toBeGreaterThan(1)
      expect(r.poleSpread).toBeLessThan(0.5)
    })
    it(`${style} ${id}: a triangle at the front pole takes its paint from its own direction`, () => {
      // with one shared pole vertex a triangle reached across half the texture (0.5)
      expect(r.poleSpan).toBeLessThan(0.35)
    })
    it(`${style} ${id}: the fine front and the rest of the head meet point for point`, () => {
      expect(r.seamCount).toBeGreaterThan(40)
      expect(r.seamGap).toBeLessThan(1e-3)
    })
  }
})

/**
 * The two meshes keep to their own side of the lip line. The triangles of the fine front are
 * chosen on a flat map around the front pole, so "inside the region" has to be decided on that
 * map too: decided on the parameters instead, the mesher kept triangles that span the dip of the
 * lip line (edges of 40-70 mm, flaps of jaw above the mouth that show as dark triangles when
 * the jaw opens).
 */
describe('moving jaw: the meshes keep to their side of the lip line (all 24 bases)', () => {
  it('no long triangle in the fine front, no jaw above the lip line, no upper head below it', () => {
    const bad: string[] = []
    for (const style of ['toony', 'realistic'] as const)
      for (const preset of loadStyledPresets(style)) {
        const design = structuredClone(preset.design)
        design.features.movingJaw = true
        const model = designHead(design)
        const regions = buildRegions(model, design)
        const mouth = buildMouth(model, regions)
        const split = buildSplitHead(model, regions, mouth)!
        const vEdge = fineFrontEdge(model, regions)
        // the front of the lip line as height over |x|: from its highest point to the centre
        let top = 0
        for (let i = 0; i < mouth.lip.length - 6; i++) if (mouth.lip[i][1] > mouth.lip[top][1]) top = i
        const front = mouth.lip.slice(top)
        const lipY = (x: number) => {
          for (let i = 0; i + 1 < front.length; i++) {
            const a = front[i]
            const b = front[i + 1]
            if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0])
          }
          return front[front.length - 1][1]
        }
        const scan = (m: { positions: Float32Array; uvs: Float32Array; indices: Uint32Array }, wrongSide: 1 | -1) => {
          let longest = 0
          let wrong = 0
          for (let t = 0; t < m.indices.length; t += 3) {
            const ids = [m.indices[t], m.indices[t + 1], m.indices[t + 2]]
            const [a, b, c] = ids.map((i): V3 => [m.positions[3 * i], m.positions[3 * i + 1], m.positions[3 * i + 2]])
            if (ids.every((i) => m.uvs[2 * i + 1] < vEdge - 1e-6)) longest = Math.max(longest, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), Math.hypot(b[0] - c[0], b[1] - c[1], b[2] - c[2]), Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]))
            const cx = Math.abs(a[0] + b[0] + c[0]) / 3
            if ((a[2] + b[2] + c[2]) / 3 < front[0][2] || cx > front[0][0] - 2) continue
            if (((a[1] + b[1] + c[1]) / 3 - lipY(cx)) * wrongSide <= 3) continue
            const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
            const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
            wrong += 0.5 * Math.hypot(e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0])
          }
          return { longest, wrong }
        }
        const jaw = scan(split.jaw, 1)
        const upper = scan(split.upper, -1)
        const id = `${style} ${preset.id}`
        if (jaw.longest > 8 || upper.longest > 8) bad.push(`${id}: longest edge in the fine front ${jaw.longest.toFixed(1)} (jaw) / ${upper.longest.toFixed(1)} (head) mm`)
        if (jaw.wrong > 20) bad.push(`${id}: ${jaw.wrong.toFixed(0)} mm2 of jaw more than 3 mm above the lip line`)
        if (upper.wrong > 20) bad.push(`${id}: ${upper.wrong.toFixed(0)} mm2 of head more than 3 mm below the lip line`)
      }
    expect(bad).toEqual([])
  }, 120000)
})
