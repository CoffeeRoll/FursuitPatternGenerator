// Scratch probe (code review): does testing the triangle's centre on the flat map remove the membranes? Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildMouth } from '../src/model/mouth'
import { buildSplitHead } from '../src/render/splitHead'
import { buildSplitHead as fixedSplit } from './_cc_splitHead_fix'
import { loadStyledPresets } from './presetLoader'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
interface Mesh {
  positions: ArrayLike<number>
  indices: ArrayLike<number>
}
const stats = (m: Mesh, zMin: number) => {
  let longest = 0
  let count = 0
  let area = 0
  let all = 0
  for (let t = 0; t < m.indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => {
      const i = m.indices[t + k]
      return [m.positions[3 * i], m.positions[3 * i + 1], m.positions[3 * i + 2]]
    })
    const a = [v[1][0] - v[0][0], v[1][1] - v[0][1], v[1][2] - v[0][2]]
    const b = [v[2][0] - v[0][0], v[2][1] - v[0][1], v[2][2] - v[0][2]]
    const ar = 0.5 * Math.hypot(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
    all += ar
    if (Math.max(v[0][2], v[1][2], v[2][2]) < zMin) continue
    let e = 0
    for (let k = 0; k < 3; k++) e = Math.max(e, Math.hypot(v[k][0] - v[(k + 1) % 3][0], v[k][1] - v[(k + 1) % 3][1], v[k][2] - v[(k + 1) % 3][2]))
    longest = Math.max(longest, e)
    if (e > 15) {
      count++
      area += ar
    }
  }
  return `${m.indices.length / 3} tris, area ${Math.round(all)} mm2, longest front edge ${longest.toFixed(1)} mm, ${count} over 15 mm (${Math.round(area)} mm2)`
}

it('jaw mesh with the keep test on the flat map', { timeout: 900000 }, () => {
  const lines: string[] = []
  for (const [style, id] of [['toony', 'cat'], ['toony', 'wolf'], ['realistic', 'otter'], ['toony', 'base'], ['realistic', 'fox'], ['toony', 'ferret'], ['toony', 'rabbit'], ['realistic', 'dragon']] as const) {
    const design = structuredClone(loadStyledPresets(style).find((p) => p.id === id)!.design)
    design.features.movingJaw = true
    const m = designHead(design)
    const r = buildRegions(m, design)
    const mouth = buildMouth(m, r)
    const s = buildSplitHead(m, r, mouth)!
    const f = fixedSplit(m, r, mouth)!
    lines.push(`${style}:${id}`)
    lines.push(`  jaw   as is: ${stats(s.jaw, m.zFront - 50)}`)
    lines.push(`  jaw   fixed: ${stats(f.jaw, m.zFront - 50)}`)
    lines.push(`  upper as is: ${stats(s.upper, m.zFront - 50)}`)
    lines.push(`  upper fixed: ${stats(f.upper, m.zFront - 50)}`)
  }
  writeFileSync(`${OUT}/jawfix.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(40)
})
