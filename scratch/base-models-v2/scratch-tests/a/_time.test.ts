import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { HeadModel } from '../src/model/headModel'
import { buildHeadMesh } from '../src/render/headGeometry'
import { HeadModel as BaseModel } from './_base/headModel'
import { buildHeadMesh as baseMesh } from './_base/headGeometry'
import { sanitizeParams } from '../src/model/params'

it('time', () => {
  const out: string[] = []
  const reps = +(process.env.REPS || 5)
  const rows: { id: string; a: number; b: number; ma: number; mb: number }[] = []
  for (const style of ['toony', 'realistic'] as const) {
    for (const pr of loadStyledPresets(style)) {
      const params = sanitizeParams(pr.design.params)
      let a = Infinity, b = Infinity, ma = Infinity, mb = Infinity
      for (let r = 0; r < reps; r++) {
        let t = performance.now()
        const m1 = new BaseModel(params as any)
        b = Math.min(b, performance.now() - t)
        t = performance.now()
        baseMesh(m1 as any)
        mb = Math.min(mb, performance.now() - t)
        t = performance.now()
        const m2 = new HeadModel(params)
        a = Math.min(a, performance.now() - t)
        t = performance.now()
        buildHeadMesh(m2)
        ma = Math.min(ma, performance.now() - t)
      }
      rows.push({ id: `${style}:${pr.id}`, a, b, ma, mb })
      out.push(`${style}:${pr.id}`.padEnd(20) + ` build ${a.toFixed(1)} (base ${b.toFixed(1)}) ${((a / b - 1) * 100).toFixed(0)}%   mesh ${ma.toFixed(1)} (base ${mb.toFixed(1)}) ${((ma / mb - 1) * 100).toFixed(0)}%`)
    }
  }
  const med = (xs: number[]) => xs.slice().sort((x, y) => x - y)[Math.floor(xs.length / 2)]
  out.push(`median build ${med(rows.map((r) => r.a)).toFixed(1)} vs ${med(rows.map((r) => r.b)).toFixed(1)}; ratio median ${med(rows.map((r) => r.a / r.b)).toFixed(3)} max ${Math.max(...rows.map((r) => r.a / r.b)).toFixed(3)}`)
  out.push(`median mesh ${med(rows.map((r) => r.ma)).toFixed(1)} vs ${med(rows.map((r) => r.mb)).toFixed(1)}; ratio median ${med(rows.map((r) => r.ma / r.mb)).toFixed(3)} max ${Math.max(...rows.map((r) => r.ma / r.mb)).toFixed(3)}`)
  writeFileSync('/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/time.txt', out.join('\n'))
})
