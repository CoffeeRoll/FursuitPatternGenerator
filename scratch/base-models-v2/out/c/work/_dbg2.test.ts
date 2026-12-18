import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildHeadMesh } from '../src/render/headGeometry'
import { pointInPoly } from '../src/model/paramPath'

it('dbg2', () => {
  const out: string[] = []
  for (const w of (process.env.WHO ?? 'toony:ferret').split(',')) {
    const [style, key] = w.split(':')
    const pr = ((loadStyledPresets as any)(style) as any[]).find((q) => q.id === key)
    const model: any = designHead(pr.design)
    const regions: any = (buildRegions as any)(model, pr.design)
    const nu = 200, nv = 170, cols = nu + 1
    const m = buildHeadMesh(model, nu, nv)
    const P = m.positions
    const pt = (i: number, j: number) => { const k = (j * cols + ((i + nu) % nu)) * 3; return [P[k], P[k + 1], P[k + 2]] }
    const isNose = (i: number, j: number) => { const u = -Math.PI + (2 * Math.PI * ((i + nu) % nu)) / nu; const v = m.uvs[(Math.max(0, j) * cols) * 2 + 1]; return v <= 0.5 && regions.nose.some((poly: any) => pointInPoly(u, v, poly)) }
    const lip = model.lip.params.map((q: any) => model.point(q.z, q.theta))
    const dLip = (a: number[]) => { let d = 1e9; for (const q of lip) d = Math.min(d, Math.hypot(Math.abs(a[0]) - q[0], a[1] - q[1], a[2] - q[2])); return d }
    const sub = (a: number[], b: number[]) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
    const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
    const nrm = (a: number[]) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l] }
    const qn = (i: number, j: number) => nrm(cross(sub(pt(i + 1, j + 1), pt(i, j)), sub(pt(i, j + 1), pt(i + 1, j))))
    const ang = (a: number[], b: number[]) => (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * 180) / Math.PI
    const rows: any[] = []
    for (let j = 1; j < 110; j++) {
      for (let i = 100; i < 200; i++) {
        const a = pt(i, j)
        if (dLip(a) > 24) continue
        if (isNose(i, j) || isNose(i + 1, j) || isNose(i, j + 1) || isNose(i + 1, j + 1)) continue
        const n0 = qn(i, j)
        const aj = ang(n0, qn(i, j + 1))
        const ai = ang(n0, qn(i + 1, j))
        const noseNear = isNose(i, j - 1) || isNose(i - 1, j) || isNose(i + 2, j) || isNose(i, j + 2) || isNose(i, j - 2) || isNose(i - 2, j) || isNose(i + 3, j) || isNose(i - 3, j)
        rows.push({ j, i, a, aj, ai, d: dLip(a), noseNear, len: Math.hypot(...sub(pt(i, j + 1), a)), wid: Math.hypot(...sub(pt(i + 1, j), a)) })
      }
    }
    const all = rows.flatMap((r) => [r.aj, r.ai]).sort((x, y) => x - y)
    out.push(`${w}: quads ${rows.length} p90 ${all[Math.floor(all.length * 0.9)].toFixed(1)} p99 ${all[Math.floor(all.length * 0.99)].toFixed(1)} max ${all[all.length - 1].toFixed(1)}; lip amp ${model.lipShape?.amp.toFixed(2)} rFront ${model.lipShape?.rFront.toFixed(1)} xLobe ${model.lipShape?.xLobe.toFixed(1)} xJoin ${model.lipShape?.xJoin.toFixed(1)} drop ${model.lipShape?.drop.toFixed(1)}`)
    rows.sort((x, y) => Math.max(y.aj, y.ai) - Math.max(x.aj, x.ai))
    const off = rows.filter((r) => r.d >= 3.5)
    const offAll = off.flatMap((r) => [r.aj, r.ai]).sort((x, y) => x - y)
    out.push(`  off-line: quads ${off.length} p99 ${offAll[Math.floor(offAll.length * 0.99)].toFixed(1)} max ${offAll[offAll.length - 1].toFixed(1)}`)
    for (const r of off.slice(0, +(process.env.TOP ?? 10))) out.push(`  j=${r.j} i=${r.i} pos=${r.a.map((v: number) => v.toFixed(1))} acrossRows=${r.aj.toFixed(0)} acrossCols=${r.ai.toFixed(0)} dLip=${r.d.toFixed(1)} noseNear=${r.noseNear} rowStep=${r.len.toFixed(1)} colStep=${r.wid.toFixed(1)}`)
    // how the big ones split
    const big = rows.filter((r) => Math.max(r.aj, r.ai) > 20)
    out.push(`  >20deg: ${big.length}; near nose ${big.filter((r) => r.noseNear).length}; within 3.5 of line ${big.filter((r) => r.d < 3.5).length}; across rows ${big.filter((r) => r.aj > r.ai).length}; mean rowStep ${(big.reduce((s, r) => s + r.len, 0) / Math.max(1, big.length)).toFixed(1)}`)
  }
  writeFileSync(process.env.OUT ?? '/tmp/dbg2.txt', out.join('\n'))
})
