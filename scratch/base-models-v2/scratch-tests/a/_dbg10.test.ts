import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// Centre-plane profile of the head near the snout: for each z, the tops and bottoms of the solid along the vertical line x = 0.
it('dbg10', () => {
  const out: string[] = []
  const who = (process.env.WHO || 'toony:ferret').split(',')
  for (const w of who) {
    const [style, id] = w.split(':')
    const pr = loadStyledPresets(style as 'toony' | 'realistic').find((p) => p.id === id)!
    const d = structuredClone(pr.design)
    if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
    const m = designHead(d) as any
    out.push(`== ${w} zFront ${m.zFront.toFixed(1)} zFace ${m.zFace.toFixed(1)} zTip0 ${m.zTip0.toFixed(1)} ycm ${m.ycm.toFixed(1)} ycTip ${m.ycTip.toFixed(1)} C ${m.C} B ${m.B} muzLen ${m.muzLen.toFixed(1)} nose ${JSON.stringify(m.dbgNose)} oy ${m.nose.oy.toFixed(1)} oz ${m.nose.oz.toFixed(1)}`)
    for (let dz = 0; dz <= 70; dz += 2) {
      const z = m.zFront - dz
      // intervals of solid along y
      const segs: string[] = []
      let inside = false
      let y0 = 0
      for (let y = m.B + 40; y >= -m.B - 60; y -= 0.5) {
        const f = m.sculpt(0, y, z) <= 0
        if (f && !inside) { inside = true; y0 = y }
        if (!f && inside) { inside = false; segs.push(`[${y0.toFixed(1)}..${(y + 0.5).toFixed(1)}]`) }
      }
      const w2 = m.wOfZ(z)
      const g = m.guides(w2)
      out.push(`dz ${dz} z ${z.toFixed(1)} solid ${segs.join(' ')}  table cy ${g.cy.toFixed(1)} top ${(m.hull(z, 0)[1]).toFixed(1)} bot ${(m.hull(z, Math.PI)[1]).toFixed(1)}`)
    }
  }
  writeFileSync(process.env.OUT || '/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/dbg10.txt', out.join('\n'))
})
