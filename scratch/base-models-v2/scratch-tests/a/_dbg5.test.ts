import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('dbg5', () => {
  const out: string[] = []
  for (const style of ['toony', 'realistic'] as const) {
    for (const pr of loadStyledPresets(style)) {
      const m = designHead(structuredClone(pr.design)) as any
      const c = m.cheek
      const t = m.tuft
      const el = (e: any, x: number, y: number, z: number) => {
        const qx = (x - e.cx) / e.rx, qy = (y - e.cy) / e.ry, qz = (z - e.cz) / e.rz
        const k0 = Math.hypot(qx, qy, qz), k1 = Math.hypot(qx / e.rx, qy / e.ry, qz / e.rz)
        return (k0 * (k0 - 1)) / k1
      }
      const dc = c ? el(c, 0, m.apexY, m.apexZ) : NaN
      const dt = t ? el(t, 0, m.apexY, m.apexZ) : NaN
      const dcr = m.cran(0, m.apexY, m.apexZ)
      out.push(`${style}:${pr.id} zFront-apexZ ${(m.zFront - m.apexZ).toFixed(4)} muzLen ${m.muzLen.toFixed(1)} rTip ${m.rTip.toFixed(1)} topR ${m.topR.toFixed(1)} kCheek ${m.kCheek?.toFixed(1)} cheekDist ${dc.toFixed(1)} kTuft ${m.kTuft?.toFixed(1)} tuftDist ${dt.toFixed(1)} cranDist ${dcr.toFixed(1)} stopK ${m.stopBlend(m.apexZ).toFixed(1)}`)
    }
  }
  writeFileSync('/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/dbg5.txt', out.join('\n'))
})
