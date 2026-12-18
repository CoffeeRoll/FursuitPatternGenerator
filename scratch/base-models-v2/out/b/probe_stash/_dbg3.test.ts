import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildHeadMesh } from '../src/render/headGeometry'
import { buildRegions } from '../src/model/regions'

it('dbg3', () => {
  const out: string[] = []
  const who = (process.env.WHO ?? 'toony:cat').split(',')
  const extra = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`) && !who.includes('all')) continue
      const m = designHead({ ...pr.design, params: { ...pr.design.params, ...extra } })
      const mm = m as unknown as Record<string, any>
      const mesh = buildHeadMesh(m)
      const pos = mesh.positions, idx = mesh.indices
      const n = pos.length / 3
      if (process.env.HULL) for (let i = 0; i < n; i++) { const h = mm.hull(m.zOfV(Math.max(1e-6, mesh.uvs[i * 2 + 1])), (mesh.uvs[i * 2] * 2 - 1) * Math.PI); pos[i * 3] = h[0]; pos[i * 3 + 1] = h[1]; pos[i * 3 + 2] = h[2] }
      let cols = 0
      while (cols < n && mesh.uvs[cols * 2 + 1] === mesh.uvs[1]) cols++
      const lipL = m.lip.params.map((q) => m.point(q.z, q.theta))
      const lip = [...lipL, ...lipL.map((p) => [-p[0], p[1], p[2]])]
      const near = new Uint8Array(n), onLine = new Uint8Array(n)
      const hullOf = (i: number) => mm.hull(m.zOfV(Math.max(1e-6, mesh.uvs[i * 2 + 1])), (mesh.uvs[i * 2] * 2 - 1) * Math.PI)
      for (let i = 0; i < n; i++) {
        const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]
        let d2 = Infinity
        for (const p of lip) d2 = Math.min(d2, (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2)
        if (d2 < 24 * 24 && mesh.uvs[i * 2 + 1] > 0 && m.noseGauge(hullOf(i)) >= 1) near[i] = 1
        if (d2 < 3.5 * 3.5) onLine[i] = 1
      }
      const fn = new Float32Array(idx.length)
      for (let t = 0; t < idx.length; t += 3) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3
        const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2]
        const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
        const l = Math.hypot(nx, ny, nz) || 1
        fn[t] = nx / l; fn[t + 1] = ny / l; fn[t + 2] = nz / l
      }
      const ang = (t0: number, t1: number) => (Math.acos(Math.max(-1, Math.min(1, fn[t0] * fn[t1] + fn[t0 + 1] * fn[t1 + 1] + fn[t0 + 2] * fn[t1 + 2]))) * 180) / Math.PI
      const quads = idx.length / 6, qcols = cols - 1
      const list: { a: number; q: number; kind: string }[] = []
      for (let q = 0; q < quads; q++) {
        const t = q * 6
        const vs = [idx[t], idx[t + 1], idx[t + 2], idx[t + 5]]
        if (!vs.every((v) => near[v])) continue
        if (vs.some((v) => onLine[v])) continue
        list.push({ a: ang(t, t + 3), q, kind: 'diag' })
        if ((q + 1) % qcols !== 0) list.push({ a: ang(t, t + 9), q, kind: 'right' })
        if (q + qcols < quads) list.push({ a: ang(t + 3, t + qcols * 6), q, kind: 'down' })
      }
      list.sort((x, y) => y.a - x.a)
      const L = mm.lipShape
      out.push(`${style}:${pr.id} off-line edges ${list.length} p99 ${list[Math.floor(list.length * 0.01)]?.a.toFixed(1)} max ${list[0]?.a.toFixed(1)}  lip: amp ${L?.amp.toFixed(2)} rFront ${L?.rFront.toFixed(1)} rSide ${L?.rSide.toFixed(1)} xLobe ${L?.xLobe.toFixed(1)} xJoin ${L?.xJoin.toFixed(1)} ySplit ${L?.ySplit.toFixed(1)} drop ${L?.drop.toFixed(1)} yJoin ${L?.yJoin.toFixed(1)} yCorner ${L?.yCorner.toFixed(1)} zCorner ${L?.zCorner.toFixed(1)} zJoin ${L?.zJoin.toFixed(1)} zFrontL ${L?.zFront.toFixed(1)} yTip ${L?.yTip.toFixed(1)} noseSlope ${L?.noseSlope.toFixed(2)} lean ${mm.lean.toFixed(2)} boss ${(mm.zTipF - mm.zTip0).toFixed(1)}`)
      for (const e of list.slice(0, Number(process.env.TOP ?? 14))) {
        const i = idx[e.q * 6]
        const h = hullOf(i)
        const yLine = L ? mm.lipShape && (() => { const x = Math.abs(h[0]); return 0 })() : 0
        void yLine
        const dLine = Math.sqrt(Math.min(...lip.map((p) => (p[0] - pos[i * 3]) ** 2 + (p[1] - pos[i * 3 + 1]) ** 2 + (p[2] - pos[i * 3 + 2]) ** 2)))
        out.push(`  ${e.a.toFixed(1)} ${e.kind} row ${Math.floor(i / cols)} col ${i % cols} pos (${[0, 1, 2].map((k) => pos[i * 3 + k].toFixed(1))}) hull (${h.map((x: number) => x.toFixed(1))}) dLine ${dLine.toFixed(1)} gauge ${m.noseGauge(h).toFixed(2)} lip ${mm.lipDisp(h).toFixed(2)} bump ${mm.bumpAt(h[0], h[1], h[2]).toFixed(2)}`)
      }
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
