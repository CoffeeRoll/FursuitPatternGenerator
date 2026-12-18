import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { HeadModel } from '../src/model/headModel'
import { HeadModel as BaseModel } from './_baseHeadModel'
import { sanitizeParams } from '../src/model/params'

// Lip and nose heights: baseline vs now, all bases.
it('probe6', () => {
  const out: string[] = []
  const f = (v: number) => v.toFixed(1).padStart(6)
  out.push('base               | nose bottom  base/new | split y  base/new | lobe y  base/new | corner y base/new | zFront base/new | chin y base/new')
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const params = sanitizeParams({ ...pr.design.params })
      const a = new BaseModel(params) as any
      const b = new HeadModel(params) as any
      const y = (m: any, i: number) => m.point(m.lip.params[i].z, m.lip.params[i].theta)[1]
      const last = (m: any) => m.lip.params.length - 1
      const noseA = a.noseY - params.noseHeight / 2
      const noseB = b.hull(b.noseRim[120], Math.PI)[1]
      // chin: lowest point of the centre line in the front 40 mm
      const chin = (m: any) => {
        let lo = Infinity
        for (let k = 1; k <= 30; k++) lo = Math.min(lo, m.point(m.zFront - (k / 30) * 40, Math.PI)[1])
        return lo
      }
      out.push(
        `${style}:${pr.id}`.padEnd(18) +
          ` | ${f(noseA)} ${f(noseB)} | ${f(y(a, last(a)))} ${f(y(b, last(b)))} | ${f(y(a, a.lip.lobe))} ${f(y(b, b.lip.lobe))} | ${f(y(a, 0))} ${f(y(b, 0))} | ${f(a.zFront)} ${f(b.zFront)} | ${f(chin(a))} ${f(chin(b))}`,
      )
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
