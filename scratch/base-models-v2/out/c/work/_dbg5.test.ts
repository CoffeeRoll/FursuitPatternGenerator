import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildHeadMesh } from '../src/render/headGeometry'
import { pointInPoly } from '../src/model/paramPath'

// The official lip-zone dihedral metric (triangle level), with the worst off-line pairs located.
it('dbg5', () => {
  const out: string[] = []
  const f = (v: number) => v.toFixed(1)
  const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  for (const w of (process.env.WHO ?? 'realistic:bear').split(',')) {
    const [style, key] = w.split(':')
    const pr = ((loadStyledPresets as any)(style) as any[]).find((q) => q.id === key)
    const design = { ...pr.design, params: { ...pr.design.params, ...extra } }
    const model: any = designHead(design)
    const regions: any = (buildRegions as any)(model, design)
    const nu = 200, nv = 170, cols = nu + 1
    const m = buildHeadMesh(model, nu, nv)
    const P = m.positions, idx = m.indices, n = P.length / 3
    const lip = model.lip.params.map((q: any) => model.point(q.z, q.theta))
    const near = new Uint8Array(n), onLine = new Uint8Array(n), dl = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const j = Math.floor(i / cols)
      if (j > 120) break
      const u = -Math.PI + 2 * Math.PI * m.uvs[i * 2], v = m.uvs[i * 2 + 1]
      const x = Math.abs(P[i * 3]), y = P[i * 3 + 1], z = P[i * 3 + 2]
      let d2 = Infinity
      for (const q of lip) d2 = Math.min(d2, (q[0] - x) ** 2 + (q[1] - y) ** 2 + (q[2] - z) ** 2)
      dl[i] = Math.sqrt(d2)
      const isNose = v <= 0.5 && regions.nose.some((poly: any) => pointInPoly(u, v, poly))
      if (d2 < 24 * 24 && !isNose) near[i] = 1
      if (d2 < 3.5 * 3.5) onLine[i] = 1
    }
    const fn = (t: number) => {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2]
      const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx
      const l = Math.hypot(x, y, z) || 1
      return [x / l, y / l, z / l]
    }
    const ang = (t0: number, t1: number) => { const a = fn(t0), b = fn(t1); return (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI }
    const quads = idx.length / 6, qcols = cols - 1
    const off: any[] = []
    let nAll = 0
    for (let q = 0; q < quads; q++) {
      const t = q * 6
      const vs = [idx[t], idx[t + 1], idx[t + 2], idx[t + 5]]
      if (!vs.every((v) => near[v])) continue
      nAll++
      if (vs.some((v) => onLine[v])) continue
      const v0 = vs[0]
      const rec = (a: number, kind: string) => off.push({ a, kind, j: Math.floor(q / qcols), i: q % qcols, p: [P[v0 * 3], P[v0 * 3 + 1], P[v0 * 3 + 2]], d: dl[v0] })
      rec(ang(t, t + 3), 'diag')
      if ((q + 1) % qcols !== 0) rec(ang(t, t + 9), 'col')
      if (q + qcols < quads) rec(ang(t + 3, t + qcols * 6), 'row')
    }
    off.sort((a, b) => b.a - a.a)
    const p99 = off[Math.floor(off.length * 0.01)]?.a ?? 0
    out.push(`${w}: off-line pairs ${off.length} p99 ${f(p99)} max ${f(off[0]?.a ?? 0)}`)
    // what the top 1% consist of
    const top = off.slice(0, Math.floor(off.length * 0.01) + 1)
    const band = (lo: number, hi: number) => top.filter((r) => r.d >= lo && r.d < hi).length
    out.push(`  top 1%: ${top.length}; by kind diag ${top.filter((r) => r.kind === 'diag').length} col ${top.filter((r) => r.kind === 'col').length} row ${top.filter((r) => r.kind === 'row').length}; by distance to line <5: ${band(0, 5)} 5-8: ${band(5, 8)} 8-14: ${band(8, 14)} 14+: ${band(14, 99)}; front (z>zFront-25) ${top.filter((r) => r.p[2] > model.zFront - 25).length}`)
    const gaps = lip.slice(1).map((q: number[], k: number) => Math.hypot(q[0] - lip[k][0], q[1] - lip[k][1], q[2] - lip[k][2]))
    out.push(`  lip points ${lip.length}; spacing min ${f(Math.min(...gaps))} max ${f(Math.max(...gaps))}; first gaps ${gaps.slice(0, 6).map(f)} last ${gaps.slice(-4).map(f)}`)
    const dSeg = (h: number[]) => { let best = 1e9; const x = Math.abs(h[0]); for (let k = 0; k + 1 < lip.length; k++) { const a = lip[k], b = lip[k + 1]; const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const t = Math.max(0, Math.min(1, ((x - a[0]) * ab[0] + (h[1] - a[1]) * ab[1] + (h[2] - a[2]) * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1))); best = Math.min(best, Math.hypot(x - a[0] - t * ab[0], h[1] - a[1] - t * ab[1], h[2] - a[2] - t * ab[2])) } return best }
    for (const r of off.slice(0, +(process.env.TOP ?? 8))) {
      const h = r.p
      out.push(`  ${f(r.a)} ${r.kind} j=${r.j} i=${r.i} pos=${h.map(f)} dLine=${f(r.d)} dSeg=${f(dSeg(h))} above=${h[1] > lip.reduce((b: number[], q: number[]) => (Math.hypot(q[0] - Math.abs(h[0]), q[2] - h[2]) < Math.hypot(b[0] - Math.abs(h[0]), b[2] - h[2]) ? q : b))[1]} bump=${model.bumpAt(h[0], h[1], h[2]).toFixed(2)} lip=${model.lipDisp(h).toFixed(2)}`)
    }
  }
  writeFileSync(process.env.OUT ?? '/tmp/dbg5.txt', out.join('\n'))
})
