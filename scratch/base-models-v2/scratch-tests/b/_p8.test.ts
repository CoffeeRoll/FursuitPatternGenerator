import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// Profile along one meridian through the muzzle/face junction: hull, bump, lip pad, displaced point, turn per step.
it('p8', () => {
  const out: string[] = []
  const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  const who = (process.env.WHO ?? 'toony:cat').split(',')
  const [X0, Y0] = (process.env.AT ?? '-48,-47').split(',').map(Number)
  const [Z0, Z1, DZ] = (process.env.Z ?? '130,150,0.5').split(',').map(Number)
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`)) continue
      const m = designHead({ ...pr.design, params: { ...pr.design.params, ...extra } })
      const mm = m as unknown as Record<string, any>
      // the meridian whose hull point at the middle z is nearest (X0, Y0)
      const zm = (Z0 + Z1) / 2
      let th = 0, best = Infinity
      for (let i = -1800; i <= 1800; i++) {
        const t = (Math.PI * i) / 1800
        const q = mm.hull(zm, t)
        const d = (q[0] - X0) ** 2 + (q[1] - Y0) ** 2
        if (d < best) { best = d; th = t }
      }
      out.push(`${style}:${pr.id} theta ${((th * 180) / Math.PI).toFixed(1)} deg`)
      let ph: number[] | null = null, pf: number[] | null = null, dh: number[] | null = null, df: number[] | null = null
      for (let z = Z0; z <= Z1 + 1e-9; z += DZ) {
        const h = mm.hull(z, th) as number[]
        const f = mm.featured(z, th) as number[]
        const bump = mm.bumpAt(h[0], h[1], h[2])
        const lip = mm.lipDisp(h)
        let turnH = 0, turnF = 0
        const dir = (a: number[], b: number[]) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(d[0], d[1], d[2]) || 1; return d.map((v) => v / l) }
        const angle = (a: number[], b: number[]) => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI
        if (ph) { const d = dir(ph, h); if (dh) turnH = angle(dh, d); dh = d }
        if (pf) { const d = dir(pf, f); if (df) turnF = angle(df, d); df = d }
        ph = h; pf = f
        out.push(`  z ${z.toFixed(1)} hull ${h.map((v) => v.toFixed(2).padStart(7)).join(' ')}  bump ${bump.toFixed(2)} lip ${lip.toFixed(2)}  moved ${Math.hypot(f[0] - h[0], f[1] - h[1], f[2] - h[2]).toFixed(2)}  out ${f.map((v) => v.toFixed(2).padStart(7)).join(' ')}  turn hull ${turnH.toFixed(1).padStart(5)} out ${turnF.toFixed(1).padStart(5)}`)
      }
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
