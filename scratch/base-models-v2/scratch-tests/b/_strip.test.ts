import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildMarkingGeom } from '../src/model/regions'
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

it('strip', () => {
  const lines: string[] = []
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const design = pr.design
      const marking = design.markings.find((m: any) => m.type === 'lowerFace')
      if (!marking) continue
      const model = designHead(design)
      const ring = buildMarkingGeom(model, marking)[0][0]
      const out: number[] = []
      for (let i = 0; i <= model.lip.frontStart; i++) {
        const q = model.lip.params[i]
        const v = model.vOfZ(q.z)
        let j = 0
        while (j + 2 < ring.length && ring[j + 1][1] < v) j++
        const theta = Math.abs(lerp(ring[j][0], ring[j + 1][0], (v - ring[j][1]) / (ring[j + 1][1] - ring[j][1])))
        const a = model.point(q.z, q.theta)
        const b = model.point(q.z, theta)
        out.push(Math.sign(q.theta - theta) * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]))
      }
      const s = [...out].sort((a, b) => a - b)
      const mean = out.reduce((a, b) => a + b, 0) / Math.max(1, out.length)
      lines.push(`${(style + ':' + pr.id).padEnd(18)} ${String((marking as any).name ?? '').padEnd(16)} n ${out.length} min ${s[0]?.toFixed(1)} med ${s[Math.floor(s.length / 2)]?.toFixed(1)} max ${s[s.length - 1]?.toFixed(1)} mean ${mean.toFixed(1)} | front->corner ${out.filter((_, i) => i % Math.max(1, Math.round(out.length / 8)) === 0).reverse().map((x) => x.toFixed(0)).join(' ')}`)
    }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
})
