/**
 * Where the lip zone of the viewport mesh is rough: the worst dihedral angles with their place.
 *   OUT=/abs/file.txt WHO=toony:cat PARAMS='{"lipPuff":1}' npx vitest run tests/_lipdbg.test.ts
 */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildHeadMesh } from '../src/render/headGeometry'
import { pointInPoly } from '../src/model/paramPath'

it('lipdbg', () => {
  const out: string[] = []
  const who = (process.env.WHO || 'toony:cat').split(',')
  const over = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : {}
  for (const w of who) {
    const [style, id] = w.split(':') as ['toony' | 'realistic', string]
    const pr = loadStyledPresets(style).find((p) => p.id === id)!
    const design = structuredClone(pr.design)
    Object.assign(design.params, over)
    const model = designHead(design)
    const anyM = model as unknown as Record<string, any>
    const regions = buildRegions(model, design)
    const m = buildHeadMesh(model)
    const pos = m.positions
    const n = pos.length / 3
    let cols = 0
    while (cols < n && m.uvs[cols * 2 + 1] === m.uvs[1]) cols++
    const rows = n / cols
    const lip = model.lip.params.map((q) => model.point(q.z, q.theta))
    const lipAll = [...lip, ...lip.map((p) => [-p[0], p[1], p[2]])]
    const isNose = new Uint8Array(n)
    for (let i = 0; i < n; i++) {
      const u = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, -Math.PI + 2 * Math.PI * m.uvs[i * 2]))
      const v = Math.max(m.uvs[i * 2 + 1], 1e-5)
      if (v <= 0.5 && regions.nose.some((poly) => pointInPoly(u, v, poly))) isNose[i] = 1
    }
    const dLip = new Float32Array(n).fill(1e9)
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]
      let d2 = 1e18
      for (const p of lipAll) d2 = Math.min(d2, (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2)
      dLip[i] = Math.sqrt(d2)
    }
    const fn = (a: number, b: number, c: number) => {
      const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2]
      const vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2]
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      const l = Math.hypot(nx, ny, nz) || 1
      return [nx / l, ny / l, nz / l, l / 2]
    }
    type Hit = { ang: number; j: number; i: number; kind: string; p: number[]; d: number; area: number }
    const hits: Hit[] = []
    const ang = (a: number[], b: number[]) => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI
    const idx = m.indices
    const qcols = cols - 1
    const quads = idx.length / 6
    const tn = (t: number) => fn(idx[t], idx[t + 1], idx[t + 2])
    for (let q = 0; q < quads; q++) {
      const t = q * 6
      const j = Math.floor(q / qcols), i = q % qcols
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1
      const vs = [a, b, c, d]
      if (!vs.every((v) => dLip[v] < 24 && !isNose[v])) continue
      if (vs.some((v) => dLip[v] < 3.5)) continue
      const t0 = tn(t), t1 = tn(t + 3)
      const mid = [(pos[a * 3] + pos[d * 3]) / 2, (pos[a * 3 + 1] + pos[d * 3 + 1]) / 2, (pos[a * 3 + 2] + pos[d * 3 + 2]) / 2]
      const dl = Math.min(dLip[a], dLip[b], dLip[c], dLip[d])
      const flipped = idx[t + 2] === c ? 'F' : 'S'
      hits.push({ ang: ang(t0, t1), j, i, kind: 'diag' + flipped, p: mid, d: dl, area: Math.min(t0[3], t1[3]) })
      if ((q + 1) % qcols !== 0) {
        const t2 = tn(t + 9)
        hits.push({ ang: ang(t0, t2), j, i, kind: 'col' + flipped, p: mid, d: dl, area: Math.min(t0[3], t2[3]) })
      }
      if (q + qcols < quads) {
        const t3 = tn(t + qcols * 6)
        hits.push({ ang: ang(t1, t3), j, i, kind: 'row' + flipped, p: mid, d: dl, area: Math.min(t1[3], t3[3]) })
      }
    }
    hits.sort((x, y) => y.ang - x.ang)
    const L = anyM.lipShape
    out.push(`== ${w} ${JSON.stringify(over)} rows ${rows} cols ${cols} zFront ${model.zFront.toFixed(1)} zNoseFront ${anyM.zNoseFront.toFixed(1)}`)
    out.push(`lipShape ${L ? JSON.stringify({ amp: +L.amp.toFixed(2), tuck: +L.tuck.toFixed(2), rSide: +L.rSide.toFixed(1), rFront: +L.rFront.toFixed(1), yJoin: +L.yJoin.toFixed(1), yCorner: +L.yCorner.toFixed(1), zCorner: +L.zCorner.toFixed(1), zEnd: +L.zEnd.toFixed(1), sLobe: +L.sLobe.toFixed(1), sJoin: +L.sJoin.toFixed(1), xPhil: +L.xPhil.toFixed(1), zPadA: +L.zPadA.toFixed(1), zPadB: +L.zPadB.toFixed(1), zFade: +L.zFade.toFixed(1), round: +L.round.toFixed(2) }) : 'none'}`)
    out.push(`nose ${JSON.stringify(Object.fromEntries(Object.entries(anyM.nose).map(([k, v]) => [k, +(v as number).toFixed(2)])))}`)
    out.push(`lip pts (x,y,z): ${lip.filter((_, k) => k % 6 === 0 || k === lip.length - 1).map((p) => p.map((c) => c.toFixed(1)).join(',')).join(' | ')}`)
    out.push(`frontStart ${model.lip.frontStart} lobe ${model.lip.lobe}`)
    {
      // where the pads come closest to the nose's tip (what holds their height back)
      const rows2: { r: number; t: string }[] = []
      for (let i = 0; i < 44; i++) {
        const zs = model.zFront - 0.4 - 0.0225 * i * i
        for (let j = 0; j <= 32; j++) {
          const ts = (0.3 + 0.7 * (j / 32)) * Math.PI
          const q = anyM.hull(zs, ts)
          const d = anyM.lipDisp(q)
          if (d < 1e-3) continue
          const nn = anyM.hullNormal(zs, ts, q)
          if (nn[2] > 0.05) rows2.push({ r: (anyM.zNoseFront - 2 - q[2]) / (nn[2] * d), t: `x ${q[0].toFixed(1)} y ${q[1].toFixed(1)} z ${q[2].toFixed(1)} d ${d.toFixed(2)} nz ${nn[2].toFixed(2)} level ${anyM.lipLevel(L, Math.abs(q[0]), q[1], q[2]).toFixed(1)}` })
        }
      }
      rows2.sort((a, b) => a.r - b.r)
      for (const r of rows2.slice(0, 4)) out.push(`room/pad ${r.r.toFixed(2)} at ${r.t}`)
    }
    for (const h of hits.slice(0, Number(process.env.NHITS || 6))) {
      const u = -Math.PI + 2 * Math.PI * m.uvs[(h.j * cols + h.i) * 2]
      const v = m.uvs[(h.j * cols + h.i) * 2 + 1]
      const z = model.zOfV(v)
      const b = anyM.hull(z, u)
      const lev = L ? anyM.lipLevel(L, Math.abs(b[0]), b[1], b[2]) : NaN
      const disp = anyM.lipDisp(b)
      const bump = anyM.bumpAt(b[0], b[1], b[2])
      out.push(`${h.ang.toFixed(1)} deg ${h.kind} row ${h.j} col ${h.i} theta ${(u * 180 / Math.PI).toFixed(1)} z ${z.toFixed(2)} pos ${h.p.map((c) => c.toFixed(1)).join(',')} dLip ${h.d.toFixed(1)} area ${h.area.toFixed(3)} level ${lev.toFixed(2)} lipDisp ${disp.toFixed(2)} bump ${bump.toFixed(2)}`)
    }
  }
  writeFileSync(process.env.OUT || '/tmp/lipdbg.txt', out.join('\n') + '\n')
})
