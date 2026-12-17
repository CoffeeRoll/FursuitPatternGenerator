import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('pole', () => {
  const out: string[] = []
  const pr = loadStyledPresets('toony').find((p) => p.id === 'ferret')!
  const model = designHead(structuredClone(pr.design))
  const M = model as unknown as Record<string, any>
  const pole = M.hull(model.zFront, 0)
  out.push(`pole ${pole.map((c: number) => c.toFixed(3)).join(',')} zFront ${model.zFront}`)
  for (const th of [0, Math.PI / 2, Math.PI]) {
    const s: string[] = []
    let prev = 0
    for (let k = 1; k <= 24; k++) {
      // equal steps in sqrt(dz): the radius should then grow evenly
      const dz = 0.0025 * k * k
      const h = M.hull(model.zFront - dz, th)
      const r = Math.hypot(h[0] - pole[0], h[1] - pole[1])
      s.push(`${dz.toFixed(3)}:${r.toFixed(3)}(${(r - prev).toFixed(3)})`)
      prev = r
    }
    out.push(`theta ${th.toFixed(2)}: ${s.join(' ')}`)
  }
  writeFileSync(process.env.OUT || '/tmp/pole.txt', out.join('\n') + '\n')
})
