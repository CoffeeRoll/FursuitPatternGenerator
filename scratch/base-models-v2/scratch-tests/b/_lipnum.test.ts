import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('lipnum', () => {
  const lines: string[] = ['base              yTip ySplit  drop yJoin yCorn  fall xLobe xJoin  P    D  | padMax@.5 @1 | yFloor room | zFront-zCorner | lead']
  const f = (x: number, w = 6) => x.toFixed(1).padStart(w)
  const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const padMax = (puff: number) => {
        const d = structuredClone(pr.design)
        Object.assign(d.params, extra)
        d.params.lipPuff = puff
        const m = designHead(d) as any
        const L = m.lipShape
        if (!L) return { m, L, max: 0 }
        let max = 0
        for (let x = 0; x <= L.xJoin + 10; x += 1.5)
          for (let y = L.ySplit - L.drop - 2; y <= L.yTip + 6; y += 1) {
            const loc = m.frontLocate(Math.max(0.01, x), y)
            const q = m.hull(loc.z, loc.theta)
            max = Math.max(max, m.lipDisp(q))
          }
        return { m, L, max }
      }
      const a = padMax(pr.design.params.lipPuff)
      const b = padMax(1)
      const { m, L } = a
      const p = m.p
      if (!L) { lines.push(`${style}:${pr.id} no lip shape`); continue }
      let yFloor = Infinity
      for (let k = 0; k <= 24; k++) yFloor = Math.min(yFloor, m.point(m.zFront - 1 + ((m.zMouthCorner + m.zFront) / 2 - m.zFront + 1) * (k / 24), Math.PI)[1])
      lines.push(`${(style + ':' + pr.id).padEnd(17)} ${f(L.yTip)} ${f(L.ySplit)} ${f(L.drop, 5)} ${f(L.yJoin)} ${f(L.yCorner)} ${f(L.yJoin - L.yCorner, 5)} ${f(L.xLobe, 5)} ${f(L.xJoin, 5)} ${f(p.philtrumLength, 4)} ${f(p.lipCurve, 4)} | ${f(a.max, 5)} ${f(b.max, 5)} | ${f(yFloor)} ${f(L.yTip - yFloor, 5)} | ${f(m.zFront - m.zMouthCorner)} | puff ${p.lipPuff}`)
    }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 600000)
