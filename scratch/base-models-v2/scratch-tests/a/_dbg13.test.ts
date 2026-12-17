import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// Round trip of the nose outline through the surface tables, at the size first asked for.
it('dbg13', () => {
  const out: string[] = []
  const who = (process.env.WHO || 'toony:ferret').split(',')
  for (const w of who) {
    const [style, id] = w.split(':')
    const pr = loadStyledPresets(style as 'toony' | 'realistic').find((p) => p.id === id)!
    const d = structuredClone(pr.design)
    if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
    const m = designHead(d) as any
    const N = m.nose
    const g = m.dbgNose
    out.push(`== ${w} ${JSON.stringify(g)} halfW now ${N.halfW.toFixed(1)} zFront ${m.zFront.toFixed(2)}`)
    const k = g.aW / N.halfW // undo the shrink
    const f = (x: number, y: number, z: number) => m.sculpt(x, y, z)
    m.noseRim.forEach(([a0, b0]: [number, number], i: number) => {
      const a = a0 * k, b = N.bc + (b0 - N.bc) * k
      const y0 = N.oy + b * N.ty + N.far * N.ny
      const z0 = N.oz + b * N.tz + N.far * N.nz
      const t = m.march(f, a, y0, z0, 0, -N.ny, -N.nz, 2 * N.far)
      if (t === null) { out.push(`${i} a ${a.toFixed(1)} b ${b.toFixed(1)} miss`); return }
      const at = [a, y0 - N.ny * t, z0 - N.nz * t]
      const q = m.paramOf(at)
      const h = m.hull(Math.min(q.z, m.zFront - 1e-3), Math.abs(q.theta))
      const dd = Math.hypot(h[0] - at[0], h[1] - at[1], h[2] - at[2])
      out.push(`${i} a ${a.toFixed(1)} b ${b.toFixed(1)} at ${at.map((v: number) => v.toFixed(2)).join(' ')} param z ${q.z.toFixed(2)} th ${q.theta.toFixed(3)} hull ${h.map((v: number) => v.toFixed(2)).join(' ')} err ${dd.toFixed(2)}${dd > 1 ? '  <<<<' : ''}`)
    })
  }
  writeFileSync(process.env.OUT || '/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/dbg13.txt', out.join('\n'))
})
