// Leg 4 probe (git-ignored): calibrates the lip smoothness test and the mouth slider extremes.
// OUT=/abs/file npx vitest run tests/_leg4.test.ts --testTimeout=600000
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { HeadModel } from '../src/model/headModel'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildHeadMesh } from '../src/render/headGeometry'
import { pointInPoly } from '../src/model/paramPath'
import type { Design } from '../src/model/design'
import type { HeadParams } from '../src/model/params'
import { loadStyledPresets } from './presetLoader'

type Style = 'toony' | 'realistic'
const presets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const find = (style: Style, id: string): Design => presets[style].find((p) => p.id === id)!.design

const deg = (rad: number) => (rad * 180) / Math.PI
function pct(a: number[], p: number): number {
  if (!a.length) return 0
  const s = a.slice().sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]
}

function lipZone(model: HeadModel, design: Design): { angles: number[]; tool: number[]; lead: number } {
  const mesh = buildHeadMesh(model)
  const pos = mesh.positions
  const tri = mesh.indices
  const n = pos.length / 3
  let cols = 0
  while (cols < n && mesh.uvs[cols * 2 + 1] === mesh.uvs[1]) cols++
  const nu = cols - 1
  const nv = n / cols - 1
  const nose = buildRegions(model, design).nose
  const lip = model.lip.params.map((q) => model.point(q.z, q.theta))
  const near = new Uint8Array(n)
  const onLine = new Uint8Array(n)
  const isNose = new Uint8Array(n)
  let zMax = -Infinity
  for (let i = 0; i < n; i++) {
    zMax = Math.max(zMax, pos[i * 3 + 2])
    const u = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, -Math.PI + 2 * Math.PI * mesh.uvs[i * 2]))
    const v = Math.max(mesh.uvs[i * 2 + 1], 1e-5)
    if (v <= 0.5 && nose.some((poly) => pointInPoly(u, v, poly))) isNose[i] = 1
  }
  let zNose = -Infinity, zOther = -Infinity
  for (let i = 0; i < n; i++) {
    const x = Math.abs(pos[i * 3]), y = pos[i * 3 + 1], z = pos[i * 3 + 2]
    if (isNose[i]) zNose = Math.max(zNose, z)
    else if (z < zMax - 0.05) zOther = Math.max(zOther, z)
    let d2 = Infinity
    for (const p of lip) d2 = Math.min(d2, (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2)
    if (d2 < 24 * 24 && !isNose[i]) near[i] = 1
    if (d2 < 3.5 * 3.5) onLine[i] = 1
  }
  const fn = new Float64Array(tri.length)
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2]
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz)
    fn[t] = l > 1e-9 ? nx / l : NaN
    fn[t + 1] = ny / l
    fn[t + 2] = nz / l
  }
  const ang = (t0: number, t1: number) => deg(Math.acos(Math.max(-1, Math.min(1, fn[t0] * fn[t1] + fn[t0 + 1] * fn[t1 + 1] + fn[t0 + 2] * fn[t1 + 2]))))
  const angles: number[] = []
  const tool: number[] = []
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * cols + i, b = a + 1, c = a + cols, d = c + 1
      const t = (j * nu + i) * 6
      // the tool's own measure
      const vs = [tri[t], tri[t + 1], tri[t + 2], tri[t + 5]]
      if (vs.every((v) => near[v]) && !vs.some((v) => onLine[v])) {
        const q = j * nu + i
        const push = (x: number) => { if (Number.isFinite(x)) tool.push(x) }
        push(ang(t, t + 3))
        if ((q + 1) % nu !== 0) push(ang(t, t + 9))
        if (q + nu < nu * nv) push(ang(t + 3, t + nu * 6))
      }
      if (!(near[a] && near[b] && near[c] && near[d])) continue
      if (onLine[a] || onLine[b] || onLine[c] || onLine[d]) continue
      const push = (x: number) => { if (Number.isFinite(x)) angles.push(x) }
      // across the cell's own diagonal
      push(ang(t, t + 3))
      // across the edge shared with the next cell of the row (the row closes on itself under the chin)
      const i1 = (i + 1) % nu
      const tr = (j * nu + i1) * 6
      push(ang(tri[t + 2] === c ? t + 3 : t, tri[tr + 2] === j * cols + i1 + cols ? tr : tr + 3))
      // across the edge shared with the cell of the next row
      if (j + 1 < nv) push(ang(t + 3, t + nu * 6))
    }
  return { angles, tool, lead: zNose - zOther }
}

function segCross(a: number[], b: number[], c: number[], d: number[]): boolean {
  const o = (p: number[], q: number[], r: number[]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  return o(a, b, c) * o(a, b, d) < -1e-9 && o(c, d, a) * o(c, d, b) < -1e-9
}

function lipLine(m: HeadModel) {
  const { params, frontStart } = m.lip
  const pts = params.map((q) => m.point(q.z, q.theta))
  const finite = pts.every((p) => p.every((c) => Number.isFinite(c)))
  let sharpest = 0, back = 0, outward = 0
  for (let i = 2; i < pts.length; i++) {
    const d0 = [pts[i - 1][0] - pts[i - 2][0], pts[i - 1][1] - pts[i - 2][1], pts[i - 1][2] - pts[i - 2][2]]
    const d1 = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]]
    const l = Math.hypot(d0[0], d0[1], d0[2]) * Math.hypot(d1[0], d1[1], d1[2])
    if (l > 1e-9) sharpest = Math.max(sharpest, deg(Math.acos(Math.max(-1, Math.min(1, (d0[0] * d1[0] + d0[1] * d1[1] + d0[2] * d1[2]) / l)))))
  }
  for (let i = 1; i <= frontStart; i++) back = Math.max(back, pts[i - 1][2] - pts[i][2])
  for (let i = frontStart + 1; i < pts.length; i++) outward = Math.max(outward, pts[i][0] - pts[i - 1][0])
  const flat = pts.map((p, i) => (i >= frontStart ? [p[0], p[1]] : [p[2], p[1]]))
  let crossed = false
  for (let i = 0; i + 1 < flat.length && !crossed; i++)
    for (let j = i + 2; j + 1 < flat.length; j++) {
      if (i < frontStart !== j < frontStart || i + 1 < frontStart !== j + 1 < frontStart) continue
      if (segCross(flat[i], flat[i + 1], flat[j], flat[j + 1])) { crossed = true; break }
    }
  const end = pts[pts.length - 1]
  const low = m.noseOutline[m.noseOutline.length - 1]
  return { finite, sharpest, back, outward, crossed, endX: end[0], endTheta: params[params.length - 1].theta, belowNose: m.point(low.z, low.theta)[1] - end[1], n: pts.length, frontStart }
}

it.runIf(!process.env.CMP)('leg4 probe', () => {
  const OUT = process.env.OUT!
  const lines: string[] = []
  const f = (x: number) => x.toFixed(1)
  const row = (label: string, d: Design) => {
    const m = designHead(d)
    const z = lipZone(m, d)
    const l = lipLine(m)
    lines.push(`${label.padEnd(44)} true p99 ${f(pct(z.angles, 0.99))} max ${f(Math.max(0, ...z.angles))} n ${z.angles.length} | tool p99 ${f(pct(z.tool, 0.99))} max ${f(Math.max(0, ...z.tool))} | lead ${f(z.lead)} | line fin ${l.finite} turn ${f(l.sharpest)} back ${l.back.toFixed(2)} outw ${l.outward.toFixed(2)} cross ${l.crossed} endX ${l.endX.toFixed(3)} th ${l.endTheta === Math.PI} below ${f(l.belowNose)}`)
  }
  lines.push('== defaults')
  for (const style of ['toony', 'realistic'] as const) for (const p of presets[style]) row(`${style} ${p.id}`, p.design)
  lines.push('== lipPuff 1, all bases')
  for (const style of ['toony', 'realistic'] as const)
    for (const p of presets[style]) {
      const d = structuredClone(p.design)
      d.params.lipPuff = 1
      row(`${style} ${p.id} lipPuff 1`, d)
    }
  lines.push('== mouth extremes')
  const extremes: Partial<HeadParams>[] = [{ lipPuff: 0 }, { philtrumLength: 0 }, { philtrumLength: 40 }, { lipCurve: 0 }, { lipCurve: 30 }, { lipWidth: 0.5 }, { lipWidth: 1.6 }, { mouthCornerOffset: -60 }, { mouthCornerOffset: 40 }]
  for (const [style, id] of [['toony', 'wolf'], ['toony', 'cat'], ['toony', 'rabbit'], ['toony', 'ferret'], ['toony', 'otter'], ['toony', 'bear'], ['realistic', 'wolf'], ['realistic', 'ferret'], ['realistic', 'dragon']] as const)
    for (const over of extremes) {
      const d = structuredClone(find(style, id))
      Object.assign(d.params, over)
      row(`${style} ${id} ${JSON.stringify(over)}`, d)
    }
  writeFileSync(OUT, lines.join('\n') + '\n')
}, 900_000)

it.runIf(!!process.env.CMP)('with and without the flat eye bed', () => {
  const lines: string[] = []
  for (const who of (process.env.WHO || 'toony:cat').split(',')) {
    const [style, id] = who.split(':')
    const d = find(style as Style, id)
    for (const [label, m] of [['designHead', designHead(d)], ['no options', new HeadModel(d.params)]] as const) {
      const z = lipZone(m, d)
      const l = lipLine(m)
      lines.push(`${who} ${label} eyeStyle ${d.features.eyeStyle}: p99 ${pct(z.angles, 0.99).toFixed(1)} max ${Math.max(0, ...z.angles).toFixed(1)} lead ${z.lead.toFixed(1)} turn ${l.sharpest.toFixed(1)}`)
    }
  }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 900_000)
