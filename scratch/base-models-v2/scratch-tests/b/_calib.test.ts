import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('calib', () => {
  const lines: string[] = ['base               ycm  slope muzLen  hm0 taper ycTip | zFace-zC (zC-zFace)/muzLen | yCorn  axis@zC-0.1hm0  axis@face-0.1hm0  diffA diffB | yTipSeat yFrontOld  lift | yJoin fall']
  const f = (x: number, w = 6, d = 1) => x.toFixed(d).padStart(w)
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const m = designHead(structuredClone(pr.design)) as any
      const p = m.p
      const L = m.lipShape
      const zc = m.zMouthCorner
      const yCorn = m.hull(zc, (96 * Math.PI) / 180)[1]
      const a = m.ycm + m.slope * (zc - m.zFace) - 0.1 * m.hm0
      const b = m.ycm - 0.1 * m.hm0
      const yFrontOld = m.ycTip + 0.45 * m.hm0 * m.taper - 0.5 * p.noseHeight * (1 + 0.08 * p.noseShape)
      lines.push(`${(style + ':' + pr.id).padEnd(17)} ${f(m.ycm)} ${f(m.slope, 6, 3)} ${f(m.muzLen)} ${f(m.hm0, 5)} ${f(m.taper, 5, 2)} ${f(m.ycTip)} | ${f(m.zFace - zc)} ${f((zc - m.zFace) / m.muzLen, 6, 2)} | ${f(yCorn)} ${f(a)} ${f(b)} ${f(yCorn - a)} ${f(yCorn - b)} | ${f(L ? L.yTip : NaN)} ${f(yFrontOld)} ${f(L ? L.yTip - yFrontOld : NaN)} | ${f(L ? L.yJoin : NaN)} ${f(L ? L.yJoin - L.yCorner : NaN)}`)
    }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 600000)
