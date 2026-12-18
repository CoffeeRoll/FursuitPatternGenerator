import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// How far each lip sample's hull point is off the line's own height, and the roots of one slice.
it('probe9', () => {
  const out: string[] = []
  for (const w of (process.env.WHO ?? 'realistic:rabbit').split(',')) {
    const [style, id] = w.split(':') as ['toony' | 'realistic', string]
    const pr = loadStyledPresets(style).find((q) => q.id === id)!
    const m = designHead(structuredClone(pr.design)) as any
    const L = m.lipShape
    out.push(`== ${w} xLobe ${L.xLobe.toFixed(2)} xJoin ${L.xJoin.toFixed(2)} ySplit ${L.ySplit.toFixed(2)} drop ${L.drop.toFixed(2)} yJoin ${L.yJoin.toFixed(2)} yCorner ${L.yCorner.toFixed(2)} zCorner ${L.zCorner.toFixed(2)} zJoin(zEase) ${L.zJoin.toFixed(2)} zFront ${L.zFront.toFixed(2)} fs ${m.lip.frontStart}`)
    const front = (x: number) => {
      if (x >= L.xJoin) return L.yJoin
      if (x <= L.xLobe) {
        const u = 1 - (Math.sqrt(x * x + L.peak * L.peak) - L.peak) / (Math.sqrt(L.xLobe * L.xLobe + L.peak * L.peak) - L.peak)
        return L.ySplit - L.drop * (1 - u * u * u)
      }
      const t = (x - L.xLobe) / (L.xJoin - L.xLobe)
      return L.ySplit - L.drop + (L.yJoin - L.ySplit + L.drop) * t * t * (3 - 2 * t)
    }
    const sweep = (z: number) => {
      if (z >= L.zJoin) return 0
      const ww = z <= L.zCorner ? 1 : (L.zJoin - z) / (L.zJoin - L.zCorner)
      return ww * ww
    }
    const lineY = (x: number, z: number) => front(x) - (L.yJoin - L.yCorner) * sweep(z)
    m.lip.params.forEach((q: any, i: number) => {
      const h = m.hull(q.z, q.theta)
      const pt = m.point(q.z, q.theta)
      const n = m.normal(q.z, q.theta)
      if (i < 34) out.push(`  ${i}: z ${q.z.toFixed(2)} th ${q.theta.toFixed(3)} hull (${h.map((c: number) => c.toFixed(2))}) lineY ${lineY(Math.abs(h[0]), h[2]).toFixed(2)} off ${(h[1] - lineY(Math.abs(h[0]), h[2])).toFixed(2)} disp ${Math.hypot(pt[0] - h[0], pt[1] - h[1], pt[2] - h[2]).toFixed(2)} nz ${n[2].toFixed(2)}`)
    })
    for (const z of [147, 149, 150, 151, 153]) {
      const row: string[] = []
      for (let k = 0; k <= 40; k++) {
        const th = 1.5 + (k / 40) * 1.0
        const h = m.hull(z, th)
        row.push(`${th.toFixed(3)}:${(h[1] - lineY(Math.abs(h[0]), h[2])).toFixed(1)}`)
      }
      out.push(`slice z ${z}: ` + row.join(' '))
    }
  }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
