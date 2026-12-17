import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildHeadMesh } from '../src/render/headGeometry'

function pointInPoly(u: number, v: number, poly: [number, number][][]): boolean {
  let inside = false
  for (const ring of poly) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i], [xj, yj] = ring[j]
      if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside
    }
  }
  return inside
}

it('dbg6', () => {
  const out: string[] = []
  const who = (process.env.WHO || 'realistic:rabbit,toony:cat').split(',')
  for (const w of who) {
    const [style, id] = w.split(':')
    const pr = loadStyledPresets(style as 'toony' | 'realistic').find((p) => p.id === id)!
    const d = structuredClone(pr.design)
    if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
    const model = designHead(d) as any
    const regions = buildRegions(model, d)
    const m = buildHeadMesh(model)
    const pos = m.positions, idx = m.indices
    const n = pos.length / 3
    let cols = 0
    while (cols < n && m.uvs[cols * 2 + 1] === m.uvs[1]) cols++
    const isNose = new Uint8Array(n)
    for (let i = 0; i < n; i++) {
      const u = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, -Math.PI + 2 * Math.PI * m.uvs[i * 2])), v = Math.max(m.uvs[i * 2 + 1], 1e-5)
      if (v <= 0.5 && regions.nose.some((poly: any) => pointInPoly(u, v, poly))) isNose[i] = 1
    }
    const lipL: number[][] = model.lip.params.map((q: any) => model.point(q.z, q.theta))
    const lipPts = [...lipL, ...lipL.map((p) => [-p[0], p[1], p[2]])]
    const faceN = new Float32Array(idx.length)
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3
      const u = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]]
      const v = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]]
      const nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
      const l = Math.hypot(nn[0], nn[1], nn[2]) || 1
      faceN[t] = nn[0] / l; faceN[t + 1] = nn[1] / l; faceN[t + 2] = nn[2] / l
    }
    const near = new Uint8Array(n), onLine = new Uint8Array(n), dLine = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]
      let d2 = Infinity
      for (const p of lipPts) d2 = Math.min(d2, (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2)
      dLine[i] = Math.sqrt(d2)
      if (d2 < 24 * 24 && !isNose[i]) near[i] = 1
      if (d2 < 3.5 * 3.5) onLine[i] = 1
    }
    const quads = idx.length / 6
    const qcols = cols - 1
    const ang = (t0: number, t1: number) => (Math.acos(Math.max(-1, Math.min(1, faceN[t0] * faceN[t1] + faceN[t0 + 1] * faceN[t1 + 1] + faceN[t0 + 2] * faceN[t1 + 2]))) * 180) / Math.PI
    const rows: { a: number; q: number; kind: string; line: boolean }[] = []
    for (let q = 0; q < quads; q++) {
      const t = q * 6
      const vs = [idx[t], idx[t + 1], idx[t + 2], idx[t + 5]]
      if (!vs.every((v) => near[v])) continue
      const line = vs.some((v) => onLine[v])
      rows.push({ a: ang(t, t + 3), q, kind: 'diag', line })
      if ((q + 1) % qcols !== 0) rows.push({ a: ang(t, t + 6 + 3), q, kind: 'right', line })
      if (q + qcols < quads) rows.push({ a: ang(t + 3, t + qcols * 6), q, kind: 'down', line })
    }
    const off = rows.filter((r) => !r.line).sort((a, b) => b.a - a.a)
    const on = rows.filter((r) => r.line).sort((a, b) => b.a - a.a)
    out.push(`== ${w}: ${rows.length} angles, off ${off.length}; off p99 ${off[Math.floor(off.length * 0.01)]?.a.toFixed(1)} max ${off[0]?.a.toFixed(1)}; on max ${on[0]?.a.toFixed(1)}`)
    const N = model.nose
    const desc = (r: { a: number; q: number; kind: string }) => {
      const j = Math.floor(r.q / qcols), i = r.q % qcols
      const v0 = idx[r.q * 6]
      const x = pos[v0 * 3], y = pos[v0 * 3 + 1], z = pos[v0 * 3 + 2]
      const th = -Math.PI + 2 * Math.PI * m.uvs[v0 * 2]
      // nose gauge at the point
      const dy = y - N.oy, dz = z - N.oz
      const b = dy * N.ty + dz * N.tz
      const hull = model.hull(model.zOfV(m.uvs[v0 * 2 + 1]), th)
      const L = model.lipShape
      const h = L ? model.lipLevel(L, Math.abs(hull[0]), hull[1], hull[2]) : NaN
      // quad edge lengths
      const v1 = idx[r.q * 6 + 1], v3 = idx[r.q * 6 + 5]
      const e1 = Math.hypot(pos[v1 * 3] - x, pos[v1 * 3 + 1] - y, pos[v1 * 3 + 2] - z)
      const e2 = Math.hypot(pos[v3 * 3] - x, pos[v3 * 3 + 1] - y, pos[v3 * 3 + 2] - z)
      return `  ${r.a.toFixed(1)} ${r.kind} row ${j} col ${i} th ${(th * 180 / Math.PI).toFixed(0)} pos ${x.toFixed(1)},${y.toFixed(1)},${z.toFixed(1)} dLine ${dLine[v0].toFixed(1)} h ${h.toFixed(1)} noseB ${b.toFixed(1)} edges ${e1.toFixed(2)}x${e2.toFixed(2)} disp ${model.lipDisp(hull).toFixed(2)}`
    }
    out.push(' worst off-line:')
    for (const r of off.slice(0, 25)) out.push(desc(r))
    out.push(' worst on-line:')
    for (const r of on.slice(0, 8)) out.push(desc(r))
    // histogram of off-line angles by row
    const byRow = new Map<number, number[]>()
    for (const r of off) { const j = Math.floor(r.q / qcols); if (!byRow.has(j)) byRow.set(j, []); byRow.get(j)!.push(r.a) }
    out.push(' by row: ' + [...byRow.entries()].sort((a, b) => a[0] - b[0]).slice(0, 40).map(([j, a]) => `${j}:${Math.max(...a).toFixed(0)}/${a.length}`).join(' '))
  }
  writeFileSync(process.env.OUT || '/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/dbg6.txt', out.join('\n'))
})
