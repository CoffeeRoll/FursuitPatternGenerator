import { test } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildMouth } from '../src/model/mouth'
import { buildSplitHead, fineFrontEdge } from '../src/render/splitHead'

// Quality of the moving-jaw head mesh (render/splitHead.ts): how far the normals it is shaded with
// are from the normals of its own triangles, near the front pole, on the nose, and along the lip.
//   OUT=<file> WHO=toony:cat,toony:wolf [TOP=8] npx vitest run tests/_jawmesh.test.ts
test('jaw mesh', { timeout: 120000 }, () => {
  const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
  const lines: string[] = []
  const TOP = Number(process.env.TOP ?? 8)
  for (const w of (process.env.WHO ?? 'toony:cat').split(',')) {
    const [st, id] = w.split(':') as ['toony' | 'realistic', string]
    const design = structuredClone(sets[st].find((p) => p.id === id)!.design)
    design.features.movingJaw = true
    if (process.env.PARAMS) Object.assign(design.params, JSON.parse(process.env.PARAMS))
    const model = designHead(design) as any
    const regions = buildRegions(model, design)
    const mouth = buildMouth(model, regions)
    const t0 = performance.now()
    const split = buildSplitHead(model, regions, mouth)!
    const ms = performance.now() - t0
    const pole = model.evalUV(0, 0) as number[]
    const lipPts: number[][] = []
    for (const sp of model.lip.params as { z: number; theta: number }[]) {
      const p = model.point(sp.z, sp.theta)
      lipPts.push(p, [-p[0], p[1], p[2]])
    }
    const m = split.upper
    const P = (i: number) => [m.positions[3 * i], m.positions[3 * i + 1], m.positions[3 * i + 2]]
    const N = (i: number) => [m.normals[3 * i], m.normals[3 * i + 1], m.normals[3 * i + 2]]
    const UV = (i: number) => [m.uvs[2 * i] * 2 * Math.PI - Math.PI, m.uvs[2 * i + 1]]
    const zones: Record<string, { dev: number; area: number; info: string }[]> = { pole: [], nose: [], lip: [], rest: [] }
    let flipped = 0
    const noseEdges: number[] = []
    for (let t = 0; t < m.indices.length; t += 3) {
      const [a, b, c] = [m.indices[t], m.indices[t + 1], m.indices[t + 2]]
      const pa = P(a), pb = P(b), pc = P(c)
      const e1 = [pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]]
      const e2 = [pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]]
      const nf = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]
      const len = Math.hypot(nf[0], nf[1], nf[2])
      if (len < 1e-4) continue
      const cen = [(pa[0] + pb[0] + pc[0]) / 3, (pa[1] + pb[1] + pc[1]) / 3, (pa[2] + pb[2] + pc[2]) / 3]
      if (cen[2] < pole[2] - 70) continue
      let dev = 0
      const angs: number[] = []
      for (const i of [a, b, c]) {
        const n = N(i)
        const d = (n[0] * nf[0] + n[1] * nf[1] + n[2] * nf[2]) / len
        const ang = (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI
        angs.push(ang)
        dev = Math.max(dev, ang)
      }
      if (dev > 90) flipped++
      const dPole = Math.hypot(cen[0] - pole[0], cen[1] - pole[1], cen[2] - pole[2])
      let dLip = 1e9
      for (const q of lipPts) dLip = Math.min(dLip, Math.hypot(cen[0] - q[0], cen[1] - q[1], cen[2] - q[2]))
      const uv = [UV(a), UV(b), UV(c)]
      const vMid = (uv[0][1] + uv[1][1] + uv[2][1]) / 3
      const uMid = (uv[0][0] + uv[1][0] + uv[2][0]) / 3
      const inNose = pointInRing(regions.nose as any, uMid, vMid)
      const zone = dPole < 6 ? 'pole' : inNose ? 'nose' : dLip < 24 ? 'lip' : 'rest'
      if (inNose) noseEdges.push(Math.max(Math.hypot(e1[0], e1[1], e1[2]), Math.hypot(e2[0], e2[1], e2[2]), Math.hypot(pc[0] - pb[0], pc[1] - pb[1], pc[2] - pb[2])))
      zones[zone].push({
        dev,
        area: len / 2,
        info: `dev ${dev.toFixed(1)} (${angs.map((x) => x.toFixed(0)).join(',')}) area ${(len / 2).toFixed(2)} at ${cen.map((x) => x.toFixed(1)).join(',')} dPole ${dPole.toFixed(1)} dLip ${dLip.toFixed(1)} uv ${uv.map((q) => `${q[0].toFixed(2)}/${q[1].toFixed(4)}`).join(' ')}`,
      })
    }
    lines.push(`== ${w}: upper ${m.positions.length / 3} verts, ${m.indices.length / 3} tris, jaw ${split.jaw.positions.length / 3} verts, flipped ${flipped}, built in ${ms.toFixed(0)} ms`)
    const vF = fineFrontEdge(model, regions)
    const seam: number[][] = []
    for (let i = 0; i < m.positions.length / 3; i++) if (Math.abs(m.uvs[2 * i + 1] - vF) < 1e-6) seam.push(P(i))
    let gap = 0
    seam.forEach((a, i) => {
      let best = 1e9
      seam.forEach((b, j) => { if (i !== j) best = Math.min(best, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])) })
      gap = Math.max(gap, best)
    })
    noseEdges.sort((a, b) => a - b)
    const q = (arr: { dev: number }[], f: number) => { const s2 = arr.map((x) => x.dev).sort((a, b) => a - b); return s2.length ? s2[Math.min(s2.length - 1, Math.floor(s2.length * f))].toFixed(1) : '-' }
    if (process.env.COMPACT) {
      lines.pop()
      const fb = ((globalThis as any).__cdt ?? []) as string[]
      if (fb.length) lines.push(`   fallbacks: ${fb.join(' | ')}`)
      ;(globalThis as any).__cdt = []
      lines.push(`${w.padEnd(18)} verts ${m.positions.length / 3}+${split.jaw.positions.length / 3} ${ms.toFixed(0)} ms flipped ${flipped} | pole max ${q(zones.pole, 1)} | nose n ${zones.nose.length} p50 ${q(zones.nose, 0.5)} p90 ${q(zones.nose, 0.9)} max ${q(zones.nose, 1)} edge p50 ${noseEdges[Math.floor(noseEdges.length / 2)]?.toFixed(2)} p95 ${noseEdges[Math.floor(noseEdges.length * 0.95)]?.toFixed(2)} max ${noseEdges[noseEdges.length - 1]?.toFixed(2)} | lip p50 ${q(zones.lip, 0.5)} p90 ${q(zones.lip, 0.9)} | front ${(model.zFront - model.zOfV(vF)).toFixed(0)} mm seam ${seam.length} gap ${gap.toExponential(1)}`)
      continue
    }
    for (const z of Object.keys(zones)) {
      const arr = zones[z].sort((x, y) => y.dev - x.dev)
      if (!arr.length) { lines.push(`  ${z}: none`); continue }
      const at = (f: number) => arr[Math.min(arr.length - 1, Math.floor(arr.length * (1 - f)))].dev
      lines.push(`  ${z}: n ${arr.length} dev p50 ${at(0.5).toFixed(1)} p90 ${at(0.9).toFixed(1)} p99 ${at(0.99).toFixed(1)} max ${arr[0].dev.toFixed(1)} over20 ${arr.filter((x) => x.dev > 20).length} over35 ${arr.filter((x) => x.dev > 35).length}`)
      if (z !== 'rest') for (const x of arr.slice(0, TOP)) lines.push('     ' + x.info)
    }
  }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
})

function pointInRing(nose: [number, number][][][], u: number, v: number): boolean {
  let inside = false
  for (const poly of nose)
    for (const ring of poly) {
      let c = false
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const [xi, yi] = ring[i], [xj, yj] = ring[j]
        if (yi > v !== yj > v && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) c = !c
      }
      if (c) inside = !inside
    }
  return inside
}
