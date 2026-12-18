import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { designHead } from '../src/model/designHead'
import { loadStyledPresets } from './presetLoader'
it('lip dump', () => {
  const [style, id] = (process.env.WHO || 'toony:otter').split(':')
  const d = structuredClone(loadStyledPresets(style as 'toony').find((p) => p.id === id)!.design)
  Object.assign(d.params, JSON.parse(process.env.PARAMS || '{}'))
  const m = designHead(d)
  const { params, frontStart, lobe } = m.lip
  const pts = params.map((q) => m.point(q.z, q.theta))
  const out = [`frontStart ${frontStart} lobe ${lobe} n ${pts.length}`]
  for (let i = 0; i < pts.length; i++) {
    let turn = 0
    if (i >= 1 && i + 1 < pts.length) {
      const a = [0, 1, 2].map((k) => pts[i][k] - pts[i - 1][k]), b = [0, 1, 2].map((k) => pts[i + 1][k] - pts[i][k])
      turn = (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b) || 1)))) * 180) / Math.PI
    }
    const seg = i ? Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]) : 0
    out.push(`${i} x ${pts[i][0].toFixed(2)} y ${pts[i][1].toFixed(2)} z ${pts[i][2].toFixed(2)} th ${params[i].theta.toFixed(3)} seg ${seg.toFixed(2)} turn ${turn.toFixed(1)}`)
  }
  writeFileSync(process.env.OUT!, out.join('\n') + '\n')
})
