import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { HeadModel } from '../src/model/headModel'
import { HeadModel as BaseModel } from './_baseHeadModel'
import { sanitizeParams } from '../src/model/params'

// Overall length: frontmost point of the finished surface and of the snout under the nose, baseline vs now.
it('probe7', () => {
  const out: string[] = []
  const f = (v: number) => v.toFixed(1).padStart(6)
  out.push('base               | zFront base/new | nose tip z base/new | snout front z (no nose) base/new | top of muzzle y at zFront-15 base/new | width at zFront-15 base/new')
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const params = sanitizeParams({ ...pr.design.params })
      const a = new BaseModel(params) as any
      const b = new HeadModel(params) as any
      const maxZ = (m: any, pt: (z: number, t: number) => number[]) => {
        let hi = -Infinity
        for (let i = 0; i <= 200; i++)
          for (let j = 0; j <= 120; j++) {
            const z = m.zFront - (i / 200) ** 2 * 60
            const t = -Math.PI + (j / 120) * 2 * Math.PI
            hi = Math.max(hi, pt(z, t)[2])
          }
        return hi
      }
      const tipA = maxZ(a, (z, t) => a.point(z, t))
      const tipB = maxZ(b, (z, t) => b.point(z, t))
      const snoutA = maxZ(a, (z, t) => a.hull(z, t))
      const snoutB = maxZ(b, (z, t) => b.foamPoint(z, t))
      const zr = Math.min(a.zFront, b.zFront) - 15
      const top = (m: any) => m.point(zr, 0)[1]
      const wid = (m: any) => {
        let w = 0
        for (let j = 0; j <= 120; j++) w = Math.max(w, Math.abs(m.point(zr, -Math.PI + (j / 120) * 2 * Math.PI)[0]))
        return 2 * w
      }
      out.push(`${style}:${pr.id}`.padEnd(18) + ` | ${f(a.zFront)} ${f(b.zFront)} | ${f(tipA)} ${f(tipB)} | ${f(snoutA)} ${f(snoutB)} | ${f(top(a))} ${f(top(b))} | ${f(wid(a))} ${f(wid(b))}`)
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
