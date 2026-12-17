import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// The nose rim per meridian. WHO=toony:ferret PARAMS=... OUT=...
it('probe5', () => {
  const out: string[] = []
  const w = process.env.WHO ?? 'toony:ferret'
  const extra = JSON.parse(process.env.PARAMS ?? '{}')
  const [style, id] = w.split(':') as ['toony' | 'realistic', string]
  const pr = loadStyledPresets(style).find((q) => q.id === id)!
  const d = structuredClone(pr.design)
  Object.assign(d.params, extra)
  const m = designHead(d) as unknown as Record<string, any>
  const f = (v: number) => v.toFixed(1)
  out.push(`zFront ${m.zFront.toFixed(2)} W ${f(m.nosePad.W)} H ${f(m.nosePad.H)}`)
  for (let i = 0; i <= 120; i += 3) {
    const th = (Math.PI * i) / 120
    const z = m.noseRim[i]
    const q = m.point(z, th)
    out.push(`  th ${(th * 180 / Math.PI).toFixed(0)}: dz ${f(m.zFront - z)} -> (${f(q[0])}, ${f(q[1])}, ${f(q[2])}) gauge ${m.noseGauge(q).toFixed(2)}`)
  }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
