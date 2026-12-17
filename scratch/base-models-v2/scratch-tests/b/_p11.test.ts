import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildHeadMesh } from '../src/render/headGeometry'

// Mesh rows around a column: z, position, hull position, bump, and the turn between successive row steps.
it('p11', () => {
  const out: string[] = []
  const who = (process.env.WHO ?? 'toony:ferret').split(',')
  const col = +(process.env.COL ?? 58)
  const [r0, r1] = (process.env.ROWS ?? '40,60').split(',').map(Number)
  const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`)) continue
      const m = designHead({ ...pr.design, params: { ...pr.design.params, ...extra } })
      const mm = m as unknown as Record<string, any>
      const mesh = buildHeadMesh(m)
      const n = mesh.positions.length / 3
      let cols = 0
      while (cols < n && mesh.uvs[cols * 2 + 1] === mesh.uvs[1]) cols++
      out.push(`${style}:${pr.id} cols ${cols} rows ${n / cols} zFront ${m.zFront.toFixed(1)}`)
      let prev: number[] | null = null, pd: number[] | null = null
      let prevH: number[] | null = null, pdH: number[] | null = null
      for (let r = r0; r <= r1; r++) {
        const i = r * cols + col
        const v = mesh.uvs[i * 2 + 1], u = (mesh.uvs[i * 2] * 2 - 1) * Math.PI
        const z = m.zOfV(Math.max(1e-6, v))
        const p = [mesh.positions[i * 3], mesh.positions[i * 3 + 1], mesh.positions[i * 3 + 2]]
        const h = mm.hull(z, u) as number[]
        const dir = (a: number[], b: number[]) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(d[0], d[1], d[2]) || 1; return [d[0] / l, d[1] / l, d[2] / l, l] }
        const angle = (a: number[], b: number[]) => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI
        let t = 0, tH = 0, step = 0
        if (prev) { const d = dir(prev, p); step = d[3]; if (pd) t = angle(pd, d); pd = d }
        if (prevH) { const d = dir(prevH, h); if (pdH) tH = angle(pdH, d); pdH = d }
        prev = p; prevH = h
        out.push(`  row ${r} v ${v.toFixed(4)} z ${z.toFixed(2)} pos ${p.map((q) => q.toFixed(1).padStart(6)).join(' ')} hull ${h.map((q) => q.toFixed(1).padStart(6)).join(' ')} bump ${mm.bumpAt(h[0], h[1], h[2]).toFixed(2)} lip ${mm.lipDisp(h).toFixed(2)} step ${step.toFixed(2)} turn ${t.toFixed(1).padStart(5)} hull turn ${tH.toFixed(1).padStart(5)} cran ${mm.cran(h[0], h[1], h[2]).toFixed(1)} muz ${mm.muz(h[0], h[1], h[2]).toFixed(1)}`)
      }
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
