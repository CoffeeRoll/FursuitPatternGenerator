/** Scan one slider over values: lip self-crossing, and basic placement numbers.
 *   OUT=/abs/file.txt WHO=toony:ferret KEY=muzzleVertical VALS=-50,-60 npx vitest run tests/_scan.test.ts */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

function segCross(a: number[], b: number[], c: number[], d: number[]): boolean {
  const o = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b)
  return o1 * o2 < -1e-9 && o3 * o4 < -1e-9
}

it('scan', () => {
  const out: string[] = []
  const who = (process.env.WHO || 'toony:ferret').split(',')
  const key = process.env.KEY || 'muzzleVertical'
  const vals = (process.env.VALS || '-50,-70,-90,-110').split(',').map(Number)
  const dump = !!process.env.DUMP
  for (const w of who) {
    const [style, id] = w.split(':') as ['toony' | 'realistic', string]
    const pr = loadStyledPresets(style).find((p) => p.id === id)!
    for (const val of vals) {
      const design = structuredClone(pr.design)
      ;(design.params as unknown as Record<string, number>)[key] = val
      const model = designHead(design)
      const any = model as unknown as Record<string, any>
      const lipL = model.lip.params.map((q) => model.point(q.z, q.theta))
      const fs = model.lip.frontStart
      const a2 = lipL.map((p, i) => (i >= fs ? [p[0], p[1]] : [p[2], p[1]]))
      let crossed = ''
      for (let i = 0; i + 1 < a2.length && !crossed; i++) for (let j = i + 2; j + 1 < a2.length; j++) {
        if ((i < fs) !== (j < fs) || (i + 1 < fs) !== (j + 1 < fs)) continue
        if (segCross(a2[i], a2[i + 1], a2[j], a2[j + 1])) { crossed = `${i}x${j}`; break }
      }
      out.push(`${w} ${key}=${val}: crossed=${crossed || 'no'} fs=${fs} lobe=${model.lip.lobe} B=${any.B} ycm=${any.ycm.toFixed(1)} hm0=${any.hm0} zFace=${any.zFace.toFixed(1)} zTip0=${any.zTip0.toFixed(1)} zFront=${model.zFront.toFixed(1)} zMC=${model.zMouthCorner.toFixed(1)} zStop=${model.zStop.toFixed(1)} ycTip=${any.ycTip.toFixed(1)}`)
      if (dump) lipL.forEach((p, i) => out.push(`  ${i} z=${model.lip.params[i].z.toFixed(2)} th=${((model.lip.params[i].theta * 180) / Math.PI).toFixed(1)}  ${p.map((c) => c.toFixed(1)).join(' ')}`))
    }
  }
  writeFileSync(process.env.OUT || '/tmp/scan.txt', out.join('\n') + '\n')
})
