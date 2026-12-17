/** Front-view height fields z(x, y) of the hull and of the finished surface, and the fields laid on the hull (for finding where a ridge comes from). */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('lap', () => {
  const [style, id] = (process.env.WHO || 'realistic:rabbit').split(':') as ['toony' | 'realistic', string]
  const over = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  const pr = loadStyledPresets(style).find((p) => p.id === id)!
  const design = structuredClone(pr.design)
  Object.assign(design.params, over)
  const model = designHead(design)
  const M = model as unknown as Record<string, any>
  const half = Number(process.env.HALF || 26)
  const n = Number(process.env.N || 180)
  const yc = M.noseFrame.origin[1] - Number(process.env.DOWN || 8)
  // seed samples: a cloud of (z, theta) with their xy, to start Newton near
  const seeds: number[][] = []
  for (let i = 0; i < 70; i++) {
    const z = model.zFront - 0.02 - 0.012 * i * i
    for (let j = 0; j <= 72; j++) {
      const th = (j / 72) * Math.PI
      seeds.push([z, th])
    }
  }
  const solve = (f: (z: number, th: number) => number[], x: number, y: number, z0: number, t0: number): number[] | null => {
    let z = z0, th = t0
    for (let it2 = 0; it2 < 30; it2++) {
      const p = f(z, th)
      const ex = p[0] - x, ey = p[1] - y
      if (ex * ex + ey * ey < 1e-8) return [z, th, p[2]]
      const dz = 0.01, dt = 0.0005
      const pz = f(Math.min(model.zFront - 1e-4, z + dz) === z + dz ? z + dz : z - dz, th)
      const sgn = Math.min(model.zFront - 1e-4, z + dz) === z + dz ? 1 : -1
      const pt = f(z, th + dt)
      const a = (pz[0] - p[0]) / (sgn * dz), b = (pt[0] - p[0]) / dt
      const c = (pz[1] - p[1]) / (sgn * dz), d = (pt[1] - p[1]) / dt
      const det = a * d - b * c
      if (Math.abs(det) < 1e-12) return null
      let sz = (-ex * d + ey * b) / det
      let st = (-a * ey + c * ex) / det
      const lim = 2
      if (Math.abs(sz) > lim) { st *= lim / Math.abs(sz); sz = Math.sign(sz) * lim }
      z = Math.min(model.zFront - 1e-4, z + sz)
      th = Math.min(Math.PI, Math.max(0, th + st))
    }
    return null
  }
  const mk = (f: (z: number, th: number) => number[]) => {
    const sp = seeds.map(([z, th]) => f(z, th))
    const grid: (number[] | null)[] = []
    for (let j = 0; j < n; j++) {
      let prev: number[] | null = null
      for (let i = 0; i < n; i++) {
        const x = (half * (i + 0.5)) / n
        const y = yc + half - (2 * half * (j + 0.5)) / n
        let r: number[] | null = prev ? solve(f, x, y, prev[0], prev[1]) : null
        if (!r) {
          let best = 0, bd = Infinity
          for (let k = 0; k < sp.length; k++) {
            const d2 = (sp[k][0] - x) ** 2 + (sp[k][1] - y) ** 2
            if (d2 < bd) { bd = d2; best = k }
          }
          r = solve(f, x, y, seeds[best][0], seeds[best][1])
        }
        grid.push(r)
        prev = r
      }
    }
    return grid
  }
  const hullG = mk((z, th) => M.hull(z, th))
  const finG = mk((z, th) => model.point(z, th))
  const fields = hullG.map((r) => {
    if (!r) return null
    const b = M.hull(r[0], r[1])
    return [r[2], M.bumpAt(b[0], b[1], b[2]), M.lipDisp(b), M.noseLift(b[0], b[1], b[2]), M.noseClear(Math.abs(b[0]), b[1], b[2])]
  })
  writeFileSync(process.env.OUT || '/tmp/lap.json', JSON.stringify({ n, half, yc, hull: fields, fin: finG.map((r) => (r ? r[2] : null)) }))
})
