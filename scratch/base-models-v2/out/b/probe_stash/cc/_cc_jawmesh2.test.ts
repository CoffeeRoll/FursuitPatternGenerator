// Scratch probe (code review): where the long triangles of the moving-jaw mesh lie. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildMouth } from '../src/model/mouth'
import { buildSplitHead } from '../src/render/splitHead'
import { loadStyledPresets } from './presetLoader'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
const inRing = (x: number, y: number, ring: number[][]) => {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
const inPoly = (x: number, y: number, poly: number[][][]) => inRing(x, y, poly[0]) && !poly.slice(1).some((h) => inRing(x, y, h))

it('where the long jaw triangles lie', { timeout: 900000 }, () => {
  const lines: string[] = [
    'base | long tris (edge > 15 mm) | centre outside the jaw region: count, area mm2 | centre off the surface: max mm | y of those centres | y of the front lip line | of all jaw tris: centre outside the region count, area mm2',
  ]
  for (const [style, id] of [['toony', 'cat'], ['toony', 'wolf'], ['realistic', 'otter'], ['toony', 'base'], ['realistic', 'fox'], ['toony', 'ferret']] as const) {
    const design = structuredClone(loadStyledPresets(style).find((p) => p.id === id)!.design)
    design.features.movingJaw = true
    const m = designHead(design)
    const r = buildRegions(m, design)
    const s = buildSplitHead(m, r, buildMouth(m, r))!
    const jawPoly = r.jaw!.L as unknown as number[][][]
    const P = s.jaw.positions
    const I = s.jaw.indices
    let long = 0
    let out = 0
    let outArea = 0
    let off = 0
    let yLo = Infinity
    let yHi = -Infinity
    let allOut = 0
    let allOutArea = 0
    for (let t = 0; t < I.length; t += 3) {
      const v = [0, 1, 2].map((k) => [P[3 * I[t + k]], P[3 * I[t + k] + 1], P[3 * I[t + k] + 2]])
      let e = 0
      for (let k = 0; k < 3; k++) e = Math.max(e, Math.hypot(v[k][0] - v[(k + 1) % 3][0], v[k][1] - v[(k + 1) % 3][1], v[k][2] - v[(k + 1) % 3][2]))
      const c: [number, number, number] = [(v[0][0] + v[1][0] + v[2][0]) / 3, (v[0][1] + v[1][1] + v[2][1]) / 3, (v[0][2] + v[1][2] + v[2][2]) / 3]
      const a = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]]
      const b = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]]
      const area = 0.5 * Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
      const sp = m.paramOf(c)
      const inside = inPoly(Math.abs(sp.theta), m.vOfZ(sp.z), jawPoly)
      if (!inside && area > 0.5) {
        allOut++
        allOutArea += area
      }
      if (e <= 15) continue
      long++
      const p = m.point(sp.z, sp.theta)
      off = Math.max(off, Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]))
      if (!inside) {
        out++
        outArea += area
        yLo = Math.min(yLo, c[1])
        yHi = Math.max(yHi, c[1])
      }
    }
    const lipY = m.lip.params.slice(m.lip.frontStart).map((q) => m.point(q.z, q.theta)[1])
    lines.push(
      `${style}:${id} | ${long} | ${out}, ${Math.round(outArea)} | ${off.toFixed(1)} | ${out ? `${yLo.toFixed(0)}..${yHi.toFixed(0)}` : '-'} | ${Math.min(...lipY).toFixed(0)}..${Math.max(...lipY).toFixed(0)} | ${allOut}, ${Math.round(allOutArea)}`,
    )
  }
  writeFileSync(`${OUT}/jawmesh2.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(7)
})
