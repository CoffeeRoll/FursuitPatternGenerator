import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { HeadModel } from '../src/model/headModel'
import { loadStyledPresets } from './presetLoader'

it('probe', () => {
  const out: string[] = []
  for (const [style, id] of [['realistic', 'wolf'], ['toony', 'wolf'], ['toony', 'ferret'], ['toony', 'cat'], ['realistic', 'rabbit']] as const) {
    const d = loadStyledPresets(style).find((x) => x.id === id)!.design
    const flat = new HeadModel({ ...d.params, lipPuff: 0 })
    const puffy = new HeadModel({ ...d.params, lipPuff: 1 })
    const q = flat.lip.params[flat.lip.lobe]
    const r = (m: HeadModel, z: number, t: number) => { const p = m.point(z, t); return Math.hypot(p[0], p[1], p[2]) }
    const row: string[] = []
    let lift = 0
    let d3 = 0
    for (let k = 1; k <= 48; k++) {
      const t = q.theta - 0.02 * k
      if (t <= 0.02) break
      lift = Math.max(lift, r(puffy, q.z, t) - r(flat, q.z, t))
      const a = puffy.point(q.z, t), b = flat.point(q.z, t)
      d3 = Math.max(d3, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]))
      if (k % 6 === 0) row.push(`k${k}: radial ${lift.toFixed(2)} 3d ${d3.toFixed(2)}`)
    }
    const pf = flat.point(q.z, q.theta)
    out.push(`${style} ${id} lobe z=${q.z.toFixed(1)} theta=${q.theta.toFixed(3)} at (${pf.map((v) => v.toFixed(1)).join(', ')}) | ${row.join(' | ')}`)
  }
  writeFileSync(process.env.OUT!, out.join('\n') + '\n')
}, 600000)
