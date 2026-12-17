import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('dbg2', () => {
  const out: string[] = []
  const who = (process.env.WHO || 'realistic:rabbit').split(',')
  for (const w of who) {
    const [style, id] = w.split(':')
    const pr = loadStyledPresets(style as 'toony' | 'realistic').find((p) => p.id === id)!
    const d = structuredClone(pr.design)
    if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
    const m = designHead(d) as any
    const L = m.lipShape
    out.push(`== ${w} zFront ${m.zFront.toFixed(2)} zMC ${m.zMouthCorner.toFixed(2)} zTip0 ${m.zTip0.toFixed(2)} ycTip ${m.ycTip.toFixed(2)} rTip ${m.rTip.toFixed(2)} hm0 ${m.hm0} wm0 ${m.wm0} taper ${m.taper} hhChin ${m.hhChin.toFixed(2)} yRecede ${m.yRecede.toFixed(2)} cut ${m.cutY.toFixed(2)},${m.cutZ.toFixed(2)},${m.cutR.toFixed(2)}`)
    out.push('params ' + JSON.stringify({ nw: d.params.noseWidth, nh: d.params.noseHeight, np: d.params.noseProtrusion, ns: d.params.noseShape, ph: d.params.philtrumLength, lc: d.params.lipCurve, lw: d.params.lipWidth, lp: d.params.lipPuff, ml: d.params.muzzleLength, mw: d.params.muzzleWidth, mh: d.params.muzzleHeight, tr: d.params.muzzleTipRound, cr: d.params.chinRecede }))
    out.push('nose ' + JSON.stringify(m.nose, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)))
    out.push('lipShape ' + JSON.stringify(L, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v)))
    if (L) {
      out.push('front view sign map of the sheet on the hull (x right 0..90 step 2, y down from -10 to -100 step 2): + above, - below, . off')
      for (let y = -10; y >= -100; y -= 2) {
        let row = ''
        for (let x = 0.01; x <= 90; x += 2) {
          const q = m.frontLocate(x, y)
          const pt = m.hull(q.z, q.theta)
          if (Math.abs(pt[0] - x) > 1 || Math.abs(pt[1] - y) > 1) { row += '.'; continue }
          const l = m.lipLevel(L, pt[0], pt[1], pt[2])
          row += Math.abs(l) < 0.6 ? '0' : l > 0 ? '+' : '-'
        }
        out.push(`${String(y).padStart(5)} ${row}`)
      }
      out.push('side view sign map (z right from zMC-10 to zFront step 2, y down), surface point via sideLocate')
      for (let y = -10; y >= -100; y -= 2) {
        let row = ''
        for (let z = m.zMouthCorner - 10; z <= m.zFront; z += 2) {
          const th = m.sideLocate(z, y)
          const pt = m.hull(z, th)
          if (Math.abs(pt[1] - y) > 1) { row += '.'; continue }
          const l = m.lipLevel(L, pt[0], pt[1], pt[2])
          row += Math.abs(l) < 0.6 ? '0' : l > 0 ? '+' : '-'
        }
        out.push(`${String(y).padStart(5)} ${row}`)
      }
    }
  }
  writeFileSync(process.env.OUT || '/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/dbg2.txt', out.join('\n'))
})
