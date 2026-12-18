import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// Which part of the volume forms the surface along a meridian: distances to cranium, muzzle, cheek.
it('p10', () => {
  const out: string[] = []
  const who = (process.env.WHO ?? 'toony:cat').split(',')
  const [X0, Y0] = (process.env.AT ?? '-48,-47').split(',').map(Number)
  const [Z0, Z1, DZ] = (process.env.Z ?? '130,150,1').split(',').map(Number)
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`)) continue
      const m = designHead(pr.design)
      const mm = m as unknown as Record<string, any>
      const zm = (Z0 + Z1) / 2
      let th = 0, best = Infinity
      for (let i = -1800; i <= 1800; i++) {
        const t = (Math.PI * i) / 1800
        const q = mm.hull(zm, t)
        const d = (q[0] - X0) ** 2 + (q[1] - Y0) ** 2
        if (d < best) { best = d; th = t }
      }
      const c = mm.cheek
      out.push(`${style}:${pr.id} theta ${((th * 180) / Math.PI).toFixed(1)} kCheek ${mm.kCheek.toFixed(1)} cheek c ${c.cx.toFixed(1)} ${c.cy.toFixed(1)} ${c.cz.toFixed(1)} r ${c.rx.toFixed(1)} ${c.ry.toFixed(1)} ${c.rz.toFixed(1)} stopBlend ${mm.stopBlend(zm).toFixed(1)}`)
      for (let z = Z0; z <= Z1 + 1e-9; z += DZ) {
        const h = mm.hull(z, th) as number[]
        const ax = Math.abs(h[0])
        const ex = (ax - c.cx) / c.rx, ey = (h[1] - c.cy) / c.ry, ez = (h[2] - c.cz) / c.rz
        const k = Math.hypot(ex, ey, ez)
        out.push(`  z ${z.toFixed(1)} hull ${h.map((v) => v.toFixed(1).padStart(6)).join(' ')}  cran ${mm.cran(h[0], h[1], h[2]).toFixed(1).padStart(6)} muz ${mm.muz(h[0], h[1], h[2]).toFixed(1).padStart(6)} cheek(norm r) ${k.toFixed(2)} volume ${mm.volume(h[0], h[1], h[2]).toFixed(2)}`)
      }
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
