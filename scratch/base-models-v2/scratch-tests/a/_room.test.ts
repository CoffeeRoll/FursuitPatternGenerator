/** How the raised features (whisker bumps, lip pads) fit in the room behind the nose tip. */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('room', () => {
  const out: string[] = []
  const who = (process.env.WHO || 'realistic:rabbit').split(',')
  const over = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  for (const w of who) {
    const [style, id] = w.split(':') as ['toony' | 'realistic', string]
    const pr = loadStyledPresets(style).find((p) => p.id === id)!
    const design = structuredClone(pr.design)
    Object.assign(design.params, over)
    const model = designHead(design)
    const M = model as unknown as Record<string, any>
    out.push(`== ${w} zFront ${model.zFront.toFixed(2)} zNoseFront ${M.zNoseFront.toFixed(2)} amp ${M.lipShape ? M.lipShape.amp.toFixed(2) : 0} bumps ${JSON.stringify(M.bumps.filter((b: any) => b.mirror && b.a > 0).map((b: any) => Object.fromEntries(Object.entries(b).map(([k, v]) => [k, typeof v === 'number' ? +v.toFixed(1) : v]))))}`)
    let n = 0, over1 = 0, worst = 0, worstAt = ''
    const rows: string[] = []
    for (let i = 0; i < 30; i++) {
      const zs = model.zFront - 0.3 - 0.05 * i * i
      const cells: string[] = []
      for (let j = 0; j <= 20; j++) {
        const ts = (0.25 + 0.75 * (j / 20)) * Math.PI
        const q = M.hull(zs, ts)
        const bump = M.bumpAt(q[0], q[1], q[2])
        const lip = M.lipDisp(q)
        const nn = M.hullNormal(zs, ts, q)
        if (nn[2] <= 0.05) { cells.push('   .   '); continue }
        const lift = M.noseLift(q[0], q[1], q[2])
        const room = (M.zNoseFront - 2 - q[2] - (lift > 0 ? lift * M.nose.nz : 0)) / nn[2]
        const d = bump + lip
        n++
        if (d > 0.85 * room) over1++
        if (room > 0 && d / room > worst) { worst = d / room; worstAt = `x ${q[0].toFixed(1)} y ${q[1].toFixed(1)} z ${q[2].toFixed(1)} bump ${bump.toFixed(1)} lip ${lip.toFixed(1)} room ${room.toFixed(1)}` }
        cells.push(`${bump.toFixed(1)}+${lip.toFixed(1)}/${room.toFixed(0)}`.padStart(10))
      }
      if (i % 3 === 0) rows.push(`dz ${(model.zFront - zs).toFixed(1).padStart(5)}: ${cells.join(' ')}`)
    }
    out.push(`points ${n}, over 0.85 room: ${over1}, worst d/room ${worst.toFixed(2)} at ${worstAt}`)
    out.push(...rows)
  }
  writeFileSync(process.env.OUT || '/tmp/room.txt', out.join('\n') + '\n')
})
