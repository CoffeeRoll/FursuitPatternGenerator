import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('dbg', () => {
  const out: string[] = []
  const who = (process.env.WHO || 'toony:ferret').split(',')
  for (const w of who) {
    const [style, id] = w.split(':')
    const pr = loadStyledPresets(style as 'toony' | 'realistic').find((p) => p.id === id)!
    const d = structuredClone(pr.design)
    if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
    const m = designHead(d)
    out.push(`== ${w} zFront ${m.zFront.toFixed(2)} zMC ${m.zMouthCorner.toFixed(2)} noseY ${m.noseY.toFixed(2)}`)
    out.push('nose frame ' + JSON.stringify(m.noseFrame))
    out.push('nose outline (theta, z, x, y):')
    for (const q of m.noseOutline) {
      const pnt = m.point(q.z, q.theta)
      out.push(`  ${q.theta.toFixed(3)} ${q.z.toFixed(2)}  ${pnt[0].toFixed(1)} ${pnt[1].toFixed(1)} v=${m.vOfZ(q.z).toFixed(4)}`)
    }
    out.push(`lip: frontStart ${m.lip.frontStart} lobe ${m.lip.lobe}`)
    m.lip.params.forEach((q, i) => {
      const pnt = m.point(q.z, q.theta)
      out.push(`  ${i} th ${q.theta.toFixed(3)} z ${q.z.toFixed(2)}  x ${pnt[0].toFixed(1)} y ${pnt[1].toFixed(1)}`)
    })
    // centre-line profile near the tip
    out.push('profile (bottom centre line then top): z, yBottom, yTop')
    for (let k = 0; k <= 40; k++) {
      const z = m.zFront - 0.02 * k * k - 0.01
      out.push(`  ${z.toFixed(2)} ${m.point(z, Math.PI)[1].toFixed(2)} ${m.point(z, 0)[1].toFixed(2)}`)
    }
  }
  writeFileSync(process.env.OUT || '/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/dbg.txt', out.join('\n'))
})
