import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// Nose rim per meridian and the slice tops near it. WHO=toony:ferret PARAMS='{"muzzleVertical":-110}' OUT=/abs/file
it('probe11', () => {
  const out: string[] = []
  const extra = JSON.parse(process.env.PARAMS ?? '{}')
  for (const w of (process.env.WHO ?? 'toony:ferret').split(',')) {
    const [style, id] = w.split(':') as ['toony' | 'realistic', string]
    const pr = loadStyledPresets(style).find((q) => q.id === id)!
    const d = structuredClone(pr.design)
    Object.assign(d.params, extra)
    const m = designHead(d) as any
    out.push(`== ${w} zFront ${m.zFront.toFixed(2)} zNose ${m.zNose.toFixed(2)} C ${m.C.toFixed(1)} B ${m.B.toFixed(1)} zFace ${m.zFace.toFixed(1)} ycm ${m.ycm.toFixed(1)} hm0 ${m.hm0.toFixed(1)} muzLen ${m.muzLen.toFixed(1)}`)
    const n = m.noseRim.length - 1
    const row: string[] = []
    for (let i = 0; i <= n; i += 6) row.push(`${((180 * i) / n).toFixed(0)}:${(m.zFront - m.noseRim[i]).toFixed(1)}`)
    out.push('rim depth behind the pole by meridian (deg:mm): ' + row.join(' '))
    for (let dz = 2; dz <= 40; dz += 2) {
      const z = m.zFront - dz
      const top = m.hull(z, 0)
      const bot = m.hull(z, Math.PI)
      out.push(`  dz ${dz}: top y ${top[1].toFixed(1)} bottom y ${bot[1].toFixed(1)} gauge top ${m.noseGauge(m.point(z, 0)).toFixed(2)} cranZ at this top+6 ${(m.marchZ((x: number, y: number, zz: number) => m.cran(x, y, zz), 0, top[1] + 6, m.C + 50, -1) ?? NaN).toFixed(1)}`)
    }
    let zc = -Infinity
    let yc = 0
    for (let y = m.ycm + m.hm0; y < m.B; y += 2) {
      const z = m.marchZ((x: number, yy: number, zz: number) => m.cran(x, yy, zz), 0, y, m.C + 50, -1)
      if (z !== null && z > zc) { zc = z; yc = y }
    }
    out.push(`cranium frontmost above the muzzle top: z ${zc.toFixed(1)} at y ${yc.toFixed(1)} (behind the pole by ${(m.zFront - zc).toFixed(1)})`)
  }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
