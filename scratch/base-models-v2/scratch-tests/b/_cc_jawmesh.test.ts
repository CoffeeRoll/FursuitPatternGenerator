// Scratch probe (code review): triangles of the moving-jaw meshes that bridge the outline. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildMouth } from '../src/model/mouth'
import { buildSplitHead } from '../src/render/splitHead'
import { loadStyledPresets } from './presetLoader'
import { designHead as baseHead } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/designHead'
import { buildRegions as baseRegions } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/regions'
import { buildMouth as baseMouth } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/mouth'
import { buildSplitHead as baseSplit } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/render/splitHead'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
interface Mesh {
  positions: ArrayLike<number>
  indices: ArrayLike<number>
}
/** Longest triangle edge (mm) and how many triangles have an edge over 15 mm, in the front `depth` mm of a mesh. */
const longEdges = (m: Mesh, zMin: number) => {
  let longest = 0
  let count = 0
  let area = 0
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => {
      const i = m.indices[t + k]
      return [m.positions[3 * i], m.positions[3 * i + 1], m.positions[3 * i + 2]]
    })
    if (Math.max(v[0][2], v[1][2], v[2][2]) < zMin) continue
    let e = 0
    for (let k = 0; k < 3; k++) e = Math.max(e, Math.hypot(v[k][0] - v[(k + 1) % 3][0], v[k][1] - v[(k + 1) % 3][1], v[k][2] - v[(k + 1) % 3][2]))
    longest = Math.max(longest, e)
    if (e > 15) {
      count++
      const a = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]]
      const b = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]]
      area += 0.5 * Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
    }
  }
  return `${Math.round(longest)} mm, ${count} tris over 15 mm (${Math.round(area)} mm2)`
}

it('jaw mesh at the front', { timeout: 900000 }, () => {
  const lines: string[] = ['base | new jaw mesh: longest edge in the front 50 mm | new upper mesh | start jaw mesh | start upper mesh']
  for (const [style, id] of [['toony', 'cat'], ['toony', 'wolf'], ['realistic', 'otter'], ['toony', 'base'], ['realistic', 'fox'], ['toony', 'ferret']] as const) {
    const design = structuredClone(loadStyledPresets(style).find((p) => p.id === id)!.design)
    design.features.movingJaw = true
    const m = designHead(design)
    const r = buildRegions(m, design)
    const s = buildSplitHead(m, r, buildMouth(m, r))!
    const bm = baseHead(design as never)
    const br = baseRegions(bm, design as never)
    const bs = baseSplit(bm, br, baseMouth(bm, br))!
    lines.push(`${style}:${id} | ${longEdges(s.jaw, m.zFront - 50)} | ${longEdges(s.upper, m.zFront - 50)} | ${longEdges(bs.jaw, bm.zFront - 50)} | ${longEdges(bs.upper, bm.zFront - 50)}`)
  }
  writeFileSync(`${OUT}/jawmesh.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(7)
})
