import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// Where the forehead starts to overhang the bridge as the muzzle is lowered.
it('dbg12', () => {
  const out: string[] = []
  const who = (process.env.WHO || 'toony:ferret,toony:cat,toony:base,toony:wolf,toony:rabbit,toony:bear,realistic:rabbit,realistic:cat,realistic:ferret').split(',')
  for (const w of who) {
    const [st, id] = w.split(':')
    const pr = loadStyledPresets(st as 'toony' | 'realistic').find((p) => p.id === id)!
    for (let mv = -40; mv >= -110; mv -= 5) {
      const d = structuredClone(pr.design)
      if (mv > d.params.muzzleVertical) continue
      d.params.muzzleVertical = mv
      const m = designHead(d) as any
      let two = 0
      for (let dz = 0; dz <= 130; dz += 1) {
        const z = m.zFront - dz
        let n = 0
        let inside = false
        for (let y = m.B + 40; y >= -m.B - 100; y -= 1) {
          const f = m.sculpt(0, y, z) <= 0
          if (f && !inside) { inside = true; n++ }
          if (!f) inside = false
        }
        if (n > 1) two++
      }
      const cran = (x: number, y: number, z: number) => m.cran(x, y, z)
      const yTop = m.ycm + m.hm0
      const zTop = m.marchZ(cran, 0, yTop, m.C + 50, -1)
      let zMax = -Infinity
      for (let y = yTop; y <= m.B; y += 2) { const z = m.marchZ(cran, 0, y, m.C + 50, -1); if (z !== null && z > zMax) zMax = z }
      const zAxis = m.marchZ(cran, 0, m.ycm, m.C + 50, -1)
      out.push(`${w} mv ${mv} ycm ${m.ycm.toFixed(0)} yTop ${yTop.toFixed(0)} overhang at top ${(zMax - zTop).toFixed(1)} at axis ${(zMax - zAxis).toFixed(1)} kStop ${m.kStop.toFixed(0)} muzLen ${m.muzLen.toFixed(0)} two-solid ${two} lipCross? noseH ${(2 * m.nose.halfH).toFixed(1)}`)
    }
  }
  writeFileSync('/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/dbg12.txt', out.join('\n'))
})
