/** Lip heights, new model vs the baseline copy, all bases. OUT=/abs/file.txt */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { HeadModel as Base } from './_base/headModel'
import { HeadModel } from '../src/model/headModel'
import { headOptions } from '../src/model/designHead'

it('lipy', () => {
  const out: string[] = []
  out.push('base                 | new: noseTop noseBot split lobe join corner chin | base: split lobe join corner chin | zFront new/base')
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const d = pr.design
      const row = (M: typeof HeadModel | typeof Base) => {
        const m = new (M as typeof HeadModel)(d.params, undefined, headOptions(d))
        const P = m.lip.params.map((q) => m.point(q.z, q.theta))
        const n = P.length
        let chin = Infinity
        for (let k = 0; k <= 30; k++) chin = Math.min(chin, m.point(m.zFront - 0.5 - k * 1.2, Math.PI)[1])
        return { split: P[n - 1][1], lobe: P[m.lip.lobe][1], join: P[m.lip.frontStart][1], corner: P[0][1], chin, zFront: m.zFront, m }
      }
      const a = row(HeadModel)
      const b = row(Base)
      const no = a.m.noseOutline
      const top = a.m.point(no[0].z, no[0].theta)[1]
      const bot = a.m.point(no[no.length - 1].z, no[no.length - 1].theta)[1]
      const f = (x: number) => x.toFixed(1).padStart(7)
      out.push(`${(style + ':' + pr.id).padEnd(20)} | ${f(top)}${f(bot)}${f(a.split)}${f(a.lobe)}${f(a.join)}${f(a.corner)}${f(a.chin)} | ${f(b.split)}${f(b.lobe)}${f(b.join)}${f(b.corner)}${f(b.chin)} | ${f(a.zFront)}${f(b.zFront)}`)
    }
  writeFileSync(process.env.OUT || '/tmp/lipy.txt', out.join('\n') + '\n')
})
