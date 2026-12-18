import { test } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildHeadMesh } from '../src/render/headGeometry'

test('lead', () => {
  const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
  const lines: string[] = []
  const who = (process.env.WHO ?? 'toony:cat,realistic:rabbit').split(',')
  const poss = (process.env.POS ?? '0.5,0.75,1').split(',').map(Number)
  for (const w of who) {
    const [st, id] = w.split(':') as ['toony' | 'realistic', string]
    for (const pos of poss) {
      const design = structuredClone(sets[st].find((p) => p.id === id)!.design)
      design.params.nosePosition = pos
      if (process.env.PARAMS) Object.assign(design.params, JSON.parse(process.env.PARAMS))
      const model = designHead(design) as any
      const geo = buildHeadMesh(model)
      const pos3 = geo.positions as Float32Array
      let zN = -Infinity, zO = -Infinity, qO = [0, 0, 0], qN = [0, 0, 0], gO = 0
      for (let i = 0; i < pos3.length; i += 3) {
        const q: [number, number, number] = [pos3[i], pos3[i + 1], pos3[i + 2]]
        if (q[2] < model.zFront - 40) continue
        const g = model.noseGauge(q)
        if (g < 1) { if (q[2] > zN) { zN = q[2]; qN = q } }
        else if (q[2] > zO) { zO = q[2]; qO = q; gO = g }
      }
      const n = model.nosePad
      const f = (x: number) => x.toFixed(1)
      lines.push(`${w} pos=${pos}: lead ${f(zN - zO)} | nose front y=${f(qN[1])} z=${f(qN[2])} | other front x=${f(qO[0])} y=${f(qO[1])} z=${f(qO[2])} gauge ${gO.toFixed(2)} | pad W=${f(n.W)} H=${f(n.H)} T=${f(n.T)} tilt=${f(Math.atan2(n.sin, n.cos) * 57.3)} qy=${f(n.qy)} qz=${f(n.qz)} off=${f(n.offset)} yLow=${f(n.yLow)} | boss=${f(model.zTipF - model.zTip0)} zTipF=${f(model.zTipF)} zFront=${f(model.zFront)} yLean=${f(model.yLean)} yStop=${f(model.yStop)} lean=${model.lean.toFixed(2)} | lipTopY=${f(model.point(model.lip.params[model.lip.params.length - 1].z, model.lip.params[model.lip.params.length - 1].theta)[1])} puff=${design.params.lipPuff} whisk=${design.params.whiskerPads} muzLen=${f(model.muzLen)}`)
    }
  }
  writeFileSync(process.env.OUT ?? '/tmp/r2.txt', lines.join('\n') + '\n')
})
