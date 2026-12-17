import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// What moves the nose's edge off the sculpted hull: the bumps and the lip pads at the rim points.
it('p6', () => {
  const out: string[] = []
  const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  const who = (process.env.WHO ?? 'all').split(',')
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`) && !who.includes('all')) continue
      const m = designHead({ ...pr.design, params: { ...pr.design.params, ...extra } })
      const mm = m as unknown as Record<string, any>
      const rim = m.noseRim
      const N = rim.length - 1
      out.push(`${style}:${pr.id} zCap ${mm.zCap.toFixed(1)} zFront ${m.zFront.toFixed(1)}`)
      for (let i = 0; i <= N; i += 6) {
        const th = (Math.PI * i) / N
        const q = mm.hull(rim[i], th)
        const p = m.point(rim[i], th)
        const bump = mm.bumpAt(q[0], q[1], q[2])
        const lip = mm.lipDisp(q)
        out.push(`  th ${((180 * i) / N).toFixed(0).padStart(3)} hull ${q.map((v: number) => v.toFixed(1)).join(' ')}  bump ${bump.toFixed(2)} lip ${lip.toFixed(2)}  moved ${[p[0] - q[0], p[1] - q[1], p[2] - q[2]].map((v) => v.toFixed(1)).join(' ')}`)
      }
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
