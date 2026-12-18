/** Refine leg 2 probe (scratch, never commit). MODE2=edges|dent OUT=file WHO=toony:ferret,... PARAMS='{}' */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { HeadModel } from '../src/model/headModel'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { pointInPoly } from '../src/model/paramPath'
import { buildHeadMesh } from '../src/render/headGeometry'
import { loadStyledPresets } from './presetLoader'

const deg = (r: number) => (r * 180) / Math.PI
it('r2', () => {
  const out: string[] = []
  const what = process.env.MODE2 || 'edges'
  for (const w of (process.env.WHO || 'toony:ferret').split(',')) {
    const [style, id] = w.split(':')
    const d = structuredClone(loadStyledPresets(style as 'toony').find((p) => p.id === id)!.design)
    Object.assign(d.params, JSON.parse(process.env.PARAMS || '{}'))
    if (what === 'prof') {
      const m = designHead(d) as unknown as HeadModel & { hull(z: number, t: number): number[]; zStop?: number }
      const th = (Number(process.env.TH || 79) * Math.PI) / 180
      const z0 = Number(process.env.Z0 || 153.6)
      out.push(`${w} zStop ${(m as unknown as { zStop: number }).zStop} zMouthCorner ${m.zMouthCorner.toFixed(1)} zFront ${m.zFront.toFixed(1)}`)
      let prevH: number[] | null = null, prevP: number[] | null = null, dirH = [0, 0, 0], dirP = [0, 0, 0]
      for (let z = z0 - 7; z <= z0 + 7.01; z += 1) {
        const h = m.hull(z, th), q = m.point(z, th), nn = m.normal(z, th)
        const disp = (q[0] - h[0]) * nn[0] + (q[1] - h[1]) * nn[1] + (q[2] - h[2]) * nn[2]
        let tH = 0, tP = 0
        if (prevH && prevP) {
          const a = [h[0] - prevH[0], h[1] - prevH[1], h[2] - prevH[2]], b = [q[0] - prevP[0], q[1] - prevP[1], q[2] - prevP[2]]
          const ang = (u: number[], v: number[]) => deg(Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (Math.hypot(...u) * Math.hypot(...v) || 1)))))
          if (Math.hypot(...dirH) > 0) { tH = ang(dirH, a); tP = ang(dirP, b) }
          dirH = a; dirP = b
        }
        prevH = h; prevP = q
        out.push(`  z ${z.toFixed(1)} hull ${h.map((v) => v.toFixed(2)).join(' ')} point ${q.map((v) => v.toFixed(2)).join(' ')} disp ${disp.toFixed(2)} turnHull ${tH.toFixed(1)} turnPoint ${tP.toFixed(1)}`)
      }
      continue
    }
    if (what === 'dent') {
      const m = new HeadModel(d.params)
      const { origin, up } = m.noseFrame
      const o = m.noseOutline.map((q) => {
        const p = m.point(q.z, q.theta)
        return [p[0], (p[0] - origin[0]) * up[0] + (p[1] - origin[1]) * up[1] + (p[2] - origin[2]) * up[2], q.theta, q.z]
      })
      out.push(`${w} outline n ${o.length} halfW ${m.nose!.halfW.toFixed(2)} halfH ${m.nose!.halfH.toFixed(2)} zFront ${m.zFront.toFixed(2)}`)
      for (let i = 2; i < o.length; i++) {
        const d0 = [o[i - 1][0] - o[i - 2][0], o[i - 1][1] - o[i - 2][1]]
        const d1 = [o[i][0] - o[i - 1][0], o[i][1] - o[i - 1][1]]
        const l = Math.hypot(d0[0], d0[1]) * Math.hypot(d1[0], d1[1])
        const a = l < 1e-9 ? 0 : deg(Math.atan2((d0[0] * d1[1] - d0[1] * d1[0]) / l, (d0[0] * d1[0] + d0[1] * d1[1]) / l))
        if (a > 0.3 || i > o.length - 6 || i < 5) out.push(`  ${i - 1} across ${o[i - 1][0].toFixed(2)} up ${o[i - 1][1].toFixed(2)} th ${o[i - 1][2].toFixed(3)} z ${o[i - 1][3].toFixed(2)} turn ${a.toFixed(2)} seg ${Math.hypot(d1[0], d1[1]).toFixed(2)}`)
      }
      continue
    }
    const model = designHead(d)
    const mesh = buildHeadMesh(model)
    const pos = mesh.positions
    const tri = mesh.indices
    const n = pos.length / 3
    let cols = 0
    while (cols < n && mesh.uvs[cols * 2 + 1] === mesh.uvs[1]) cols++
    const nu = cols - 1
    const nv = n / cols - 1
    const nose = buildRegions(model, d).nose
    const lip = model.lip.params.map((q) => model.point(q.z, q.theta))
    const near = new Uint8Array(n)
    const onLine = new Uint8Array(n)
    const dist = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      const u = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, (2 * mesh.uvs[i * 2] - 1) * Math.PI))
      const v = Math.max(mesh.uvs[i * 2 + 1], 1e-5)
      const isNose = v <= 0.5 && nose.some((poly) => pointInPoly(u, v, poly))
      const x = Math.abs(pos[i * 3])
      let d2 = Infinity
      for (const p of lip) d2 = Math.min(d2, (p[0] - x) ** 2 + (pos[i * 3 + 1] - p[1]) ** 2 + (pos[i * 3 + 2] - p[2]) ** 2)
      dist[i] = Math.sqrt(d2)
      if (d2 < 24 * 24 && !isNose) near[i] = 1
      if (d2 < 3.5 * 3.5) onLine[i] = 1
    }
    const fn = new Float64Array(tri.length)
    for (let t = 0; t < tri.length; t += 3) {
      const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2]
      const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      const l = Math.hypot(nx, ny, nz)
      fn[t] = nx / l; fn[t + 1] = ny / l; fn[t + 2] = nz / l
    }
    const between = (t0: number, t1: number) => deg(Math.acos(Math.max(-1, Math.min(1, fn[t0] * fn[t1] + fn[t0 + 1] * fn[t1 + 1] + fn[t0 + 2] * fn[t1 + 2]))))
    const found: { a: number; i: number; j: number; k: number }[] = []
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * cols + i
        const corners = [a, a + 1, a + cols, a + cols + 1]
        if (!corners.every((k) => near[k]) || corners.some((k) => onLine[k])) continue
        const t = (j * nu + i) * 6
        const i1 = (i + 1) % nu
        const next = (j * nu + i1) * 6
        const f = [between(t, t + 3), between(tri[t + 2] === a + cols ? t + 3 : t, tri[next + 2] === j * cols + i1 + cols ? next : next + 3), j + 1 < nv ? between(t + 3, t + nu * 6) : NaN]
        f.forEach((x, k) => { if (Number.isFinite(x)) found.push({ a: x, i, j, k }) })
      }
    found.sort((x, y) => y.a - x.a)
    const L = model.lip
    const lp = (k: number) => lip[k].map((v) => v.toFixed(1)).join(' ')
    out.push(`${w} edges ${found.length} frontStart ${L.frontStart} [${lp(L.frontStart)}] lobe ${L.lobe} [${lp(L.lobe)}] end [${lp(lip.length - 1)}] corner [${lp(0)}]`)
    for (const e of found.slice(0, Number(process.env.TOP || 6))) {
      const a = e.j * cols + e.i
      out.push(`  ${e.a.toFixed(1)} deg kind ${e.k} cell i ${e.i} j ${e.j} at ${pos[a * 3].toFixed(1)} ${pos[a * 3 + 1].toFixed(1)} ${pos[a * 3 + 2].toFixed(1)} u ${((2 * mesh.uvs[a * 2] - 1) * 180).toFixed(1)} v ${mesh.uvs[a * 2 + 1].toFixed(4)} toLine ${dist[a].toFixed(1)}`)
    }
  }
  writeFileSync(process.env.OUT!, out.join('\n') + '\n')
})
