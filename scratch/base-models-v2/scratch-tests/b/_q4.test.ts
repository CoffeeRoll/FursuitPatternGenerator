/** Scratch probe: the sharpest folds of the viewport mesh near the lip line (off the line), with what causes them. */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildHeadMesh } from '../src/render/headGeometry'

it('q4', () => {
  const out: string[] = []
  const who = (process.env.WHO ?? 'toony:cat').split(',')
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
      const rows = n / cols
      const P = (r: number, c: number) => { const i = (r * cols + c) * 3; return [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]] }
      const lip = m.lip.params.map((q) => m.point(q.z, q.theta))
      const dLip = (p: number[]) => { let d = Infinity; for (const q of lip) d = Math.min(d, Math.hypot(Math.abs(p[0]) - q[0], p[1] - q[1], p[2] - q[2])); return d }
      const nrm = (a: number[], b: number[], c: number[]) => { const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]; const x = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const l = Math.hypot(x[0], x[1], x[2]) || 1; return [x[0] / l, x[1] / l, x[2] / l] }
      const ang = (a: number[], b: number[]) => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI
      const list: { a: number; r: number; c: number; kind: string; p: number[]; d: number }[] = []
      for (let r = 1; r < rows - 2; r++)
        for (let c = Math.floor(cols / 2); c < cols - 2; c++) {
          const p = P(r, c)
          if (m.noseGauge(p as any) < 1.05) continue
          const d = dLip(p)
          if (d > 24 || d < 3.5) continue
          // quad normals around the vertex's edges: across the row edge (r,c)-(r,c+1) and the column edge (r,c)-(r+1,c)
          const q0 = nrm(P(r - 1, c), P(r, c), P(r - 1, c + 1))
          const q1 = nrm(P(r, c), P(r + 1, c), P(r, c + 1))
          const q2 = nrm(P(r, c + 1), P(r + 1, c + 1), P(r, c + 2))
          list.push({ a: ang(q0, q1), r, c, kind: 'between rows', p, d })
          list.push({ a: ang(q1, q2), r, c, kind: 'between cols', p, d })
        }
      list.sort((x, y) => y.a - x.a)
      out.push(`== ${style}:${pr.id} cols ${cols} rows ${rows} zFront ${m.zFront.toFixed(1)} zMouthCorner ${m.zMouthCorner.toFixed(1)}`)
      for (const e of list.slice(0, +(process.env.TOP ?? 14))) {
        const i = e.r * cols + e.c
        const v = mesh.uvs[i * 2 + 1], u = (mesh.uvs[i * 2] * 2 - 1) * Math.PI
        const z = m.zOfV(Math.max(1e-6, v))
        const h = mm.hull(z, u) as number[]
        out.push(`  ${e.a.toFixed(1).padStart(5)} deg ${e.kind} r ${e.r} c ${e.c} at ${e.p.map((q) => q.toFixed(1).padStart(6)).join(' ')} dLip ${e.d.toFixed(1)} u ${u.toFixed(3)} z ${z.toFixed(1)} bump ${mm.bumpAt(h[0], h[1], h[2]).toFixed(2)} lip ${mm.lipDisp(h).toFixed(2)} step ${Math.hypot(P(e.r + 1, e.c)[0] - e.p[0], P(e.r + 1, e.c)[1] - e.p[1], P(e.r + 1, e.c)[2] - e.p[2]).toFixed(1)}`)
      }
    }
  writeFileSync(process.env.OUT!, out.join('\n') + '\n')
}, 600000)
