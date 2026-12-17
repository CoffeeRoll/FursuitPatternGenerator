import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('dbg4', () => {
  const out: string[] = []
  const who = (process.env.WHO || 'realistic:rabbit').split(',')
  for (const w of who) {
    const [style, id] = w.split(':')
    const pr = loadStyledPresets(style as 'toony' | 'realistic').find((p) => p.id === id)!
    const d = structuredClone(pr.design)
    if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
    const m = designHead(d) as any
    out.push(`== ${w} zFront ${m.zFront.toFixed(4)} apexY ${m.apexY.toFixed(2)} apexZ ${m.apexZ.toFixed(3)} topR ${m.topR.toFixed(2)} topK ${m.topK.toFixed(2)} rTip ${m.rTip.toFixed(2)} zNoseFront ${m.zNoseFront.toFixed(2)}`)
    // table rows near the pole
    const NT = 121
    for (let i = 0; i < 14; i++) {
      const z = m.zOfW(i / 219)
      out.push(`slice ${i} dz ${(m.zFront - z).toFixed(4)} cy ${m.cyT[i].toFixed(3)} gw ${m.gwT[i].toFixed(3)} gh ${m.ghT[i].toFixed(3)} rTop ${m.rT[i * NT].toFixed(3)} rSide ${m.rT[i * NT + 60].toFixed(3)} rBot ${m.rT[i * NT + 120].toFixed(3)}`)
    }
    // accuracy: exact surface points at offsets from the apex vs the hull
    out.push('offset (dx, dy) from apex: exact z, hull z-roundtrip error (mm)')
    for (const [dx, dy] of [[0, 1], [0, -1], [1, 0], [2, 0], [3, 0], [0, 3], [0, -3], [3, -3], [5, 0], [0, -5], [0, 5], [5, -5], [8, 0], [0, -8], [8, -8], [12, 0], [0, -12]]) {
      const x = dx, y = m.apexY + dy
      const z = m.marchZ((a: number, b: number, c: number) => m.sculpt(a, b, c), x, y, m.zFront + 40, -1)
      if (z === null) { out.push(`  ${dx},${dy}: miss`); continue }
      const q = m.paramOf([x, y, z])
      const h = m.hull(q.z, q.theta)
      const n = m.hullNormal(q.z, q.theta, h)
      const g = m.gradient((a: number, b: number, c: number) => m.sculpt(a, b, c), [x, y, z])
      out.push(`  ${dx},${dy}: z ${z.toFixed(3)} (dz ${(m.zFront - z).toFixed(3)}) theta ${q.theta.toFixed(3)} hull err ${Math.hypot(h[0] - x, h[1] - y, h[2] - z).toFixed(3)}  normal err deg ${(Math.acos(Math.min(1, n[0] * g[0] + n[1] * g[1] + n[2] * g[2])) * 180 / Math.PI).toFixed(2)}`)
    }
  }
  writeFileSync(process.env.OUT || '/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/dbg4.txt', out.join('\n'))
})
