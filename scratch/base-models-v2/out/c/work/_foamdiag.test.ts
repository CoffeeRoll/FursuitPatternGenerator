import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { designHead } from '../src/model/designHead'
import { loadStyledPresets } from './presetLoader'

// Throwaway: is the foam's middle surface near the nose a clean sheet? Flipped triangles (folds), squeezed cells, per base, for the surface
// taken from the finished head (old) and from the snout under the nose (new).
it('foam mid-surface near the nose', () => {
  const who = (process.env.WHO ?? 'realistic:wolf,realistic:raccoon,realistic:cat,toony:wolf').split(',')
  const lines: string[] = []
  for (const w of who) {
    const [style, id] = w.split(':')
    const preset = loadStyledPresets(style as 'toony' | 'realistic').find((p) => p.id === id)!
    const model = designHead(structuredClone(preset.design)) as any
    const h = preset.design.params.foamThickness / 2
    const n = model.nose
    const nt = 200
    const nz = 110
    const dzs = 0.5
    type P = { q: number[]; m: number[] }
    const grid = (mode: 'old' | 'new'): P[][] => {
      const g: P[][] = []
      for (let j = 0; j < nz; j++) {
        const z = model.zFront - 0.3 - j * dzs
        const row: P[] = []
        for (let i = 0; i <= nt; i++) {
          const th = 0.01 + (Math.PI - 0.02) * (i / nt)
          const under = mode === 'new' ? model.underNose(z, th) : null
          if (under) row.push({ q: [under.point[0] - under.normal[0] * h, under.point[1] - under.normal[1] * h, under.point[2] - under.normal[2] * h], m: under.normal })
          else {
            const p = model.point(z, th)
            const m = model.normal(z, th)
            row.push({ q: [p[0] - m[0] * h, p[1] - m[1] * h, p[2] - m[2] * h], m })
          }
        }
        g.push(row)
      }
      return g
    }
    const area = (a: number[], b: number[], c: number[]): number[] => {
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]]
      return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    }
    const res: Record<string, any> = {}
    const surf: Record<string, P[][]> = { old: grid('old'), new: grid('new') }
    for (const mode of ['old', 'new']) {
      const g = surf[mode]
      let flipA = 0
      let totA = 0
      let nFlip = 0
      const box = [1e9, -1e9, 1e9, -1e9, 1e9, -1e9]
      for (let j = 0; j + 1 < nz; j++) {
        for (let i = 0; i < nt; i++) {
          const quad = [g[j][i], g[j][i + 1], g[j + 1][i + 1], g[j + 1][i]]
          for (const [a, b, c] of [[0, 1, 2], [0, 2, 3]]) {
            const cr = area(quad[a].q, quad[b].q, quad[c].q)
            const A = 0.5 * Math.hypot(cr[0], cr[1], cr[2])
            const m = quad[a].m
            const s = cr[0] * m[0] + cr[1] * m[1] + cr[2] * m[2]
            totA += A
            // rows run backwards and theta forwards: which sign is 'outward' is the same everywhere, so take the common one below
            if (s > 0) { flipA += A; nFlip++; const q = quad[a].q; box[0] = Math.min(box[0], q[0]); box[1] = Math.max(box[1], q[0]); box[2] = Math.min(box[2], q[1]); box[3] = Math.max(box[3], q[1]); box[4] = Math.min(box[4], q[2]); box[5] = Math.max(box[5], q[2]) }
          }
        }
      }
      res[mode] = { totA: +totA.toFixed(0), posA: +flipA.toFixed(1), nPos: nFlip, box: box.map((v) => +v.toFixed(1)) }
    }
    lines.push(`${style} ${id}: h ${h} rTip ${model.rTip.toFixed(1)} nose W ${n.W.toFixed(1)} H ${n.H.toFixed(1)} D ${n.D.toFixed(1)} cap ${n.cap.toFixed(1)} rb ${n.rb.toFixed(1)} ey ${n.ey.toFixed(1)} ez ${n.ez.toFixed(1)} zFront ${model.zFront.toFixed(1)}`)
    lines.push(`   old ${JSON.stringify(res.old)}`)
    lines.push(`   new ${JSON.stringify(res.new)}`)
  }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 600000)
