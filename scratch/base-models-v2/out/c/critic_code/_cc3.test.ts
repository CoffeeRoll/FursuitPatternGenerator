/** Code-review probe 3 (scratch, never commit): lip angles on evenly spaced rows, row spacing at the eyes, philtrum and lip curve response. */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildHeadMesh, headRowV, type MeshArrays } from '../src/render/headGeometry'
import type { HeadModel } from '../src/model/headModel'
import type { Design } from '../src/model/design'

interface Built {
  design: Design
  model: HeadModel
  regions: ReturnType<typeof buildRegions>
}
type Priv = Record<string, unknown>
const priv = (m: HeadModel): Priv => m as unknown as Priv
const num = (v: unknown): number => (typeof v === 'number' ? v : NaN)
const r2 = (v: number): number => Math.round(v * 100) / 100
let MESH: (m: HeadModel) => MeshArrays = buildHeadMesh

/** The viewport mesh with its rows evenly spaced in v, as the starting code had them. */
function uniformMesh(m: HeadModel): MeshArrays {
  const mesh = buildHeadMesh(m)
  const nu = 200
  const nv = 170
  const cols = nu + 1
  const thetas = new Float64Array(cols)
  for (let i = 0; i < cols; i++) thetas[i] = -Math.PI + (2 * Math.PI * i) / nu
  for (let j = 0; j <= nv; j++) {
    const v = j / nv
    m.ring(m.zOfV(v), thetas, mesh.positions, j * cols * 3)
    for (let i = 0; i < cols; i++) mesh.uvs[(j * cols + i) * 2 + 1] = v
  }
  return mesh
}

function inRing(u: number, v: number, ring: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ui, vi] = ring[i]
    const [uj, vj] = ring[j]
    if (vi > v !== vj > v && u < ui + ((v - vi) / (vj - vi)) * (uj - ui)) inside = !inside
  }
  return inside
}
function viewportMesh(b: Built) {
  const mesh = MESH(b.model)
  const count = mesh.positions.length / 3
  const isNose = new Uint8Array(count)
  const ring = b.regions.nose[0][0] as [number, number][]
  for (let i = 0; i < count; i++) {
    const v = Math.max(mesh.uvs[i * 2 + 1], 1e-5)
    if (v > 0.5) continue
    const u = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, -Math.PI + 2 * Math.PI * mesh.uvs[i * 2]))
    if (inRing(u, v, ring)) isNose[i] = 1
  }
  return { mesh, isNose }
}
function lipAngles(b: Built): { p99: number; max: number } {
  const { mesh, isNose } = viewportMesh(b)
  const pos = mesh.positions
  const idx = mesh.indices
  const count = pos.length / 3
  let cols = 0
  while (cols < count && mesh.uvs[cols * 2 + 1] === mesh.uvs[1]) cols++
  const left = b.model.lip.params.map((q) => b.model.point(q.z, q.theta))
  const lip = [...left, ...left.map((p) => [-p[0], p[1], p[2]])]
  const faceN = new Float32Array(idx.length)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3
    const c = idx[t + 1] * 3
    const d = idx[t + 2] * 3
    const ux = pos[c] - pos[a]
    const uy = pos[c + 1] - pos[a + 1]
    const uz = pos[c + 2] - pos[a + 2]
    const vx = pos[d] - pos[a]
    const vy = pos[d + 1] - pos[a + 1]
    const vz = pos[d + 2] - pos[a + 2]
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    const l = Math.hypot(nx, ny, nz) || 1
    faceN[t] = nx / l
    faceN[t + 1] = ny / l
    faceN[t + 2] = nz / l
  }
  const near = new Uint8Array(count)
  const onLine = new Uint8Array(count)
  let x0 = Infinity
  let x1 = -Infinity
  let y0 = Infinity
  let y1 = -Infinity
  let z0 = Infinity
  for (const p of lip) {
    x0 = Math.min(x0, p[0])
    x1 = Math.max(x1, p[0])
    y0 = Math.min(y0, p[1])
    y1 = Math.max(y1, p[1])
    z0 = Math.min(z0, p[2])
  }
  for (let i = 0; i < count; i++) {
    const x = pos[i * 3]
    const y = pos[i * 3 + 1]
    const z = pos[i * 3 + 2]
    if (x < x0 - 26 || x > x1 + 26 || y < y0 - 26 || y > y1 + 26 || z < z0 - 26) continue
    let d2 = Infinity
    for (const p of lip) d2 = Math.min(d2, (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2)
    if (d2 < 24 * 24 && !isNose[i]) near[i] = 1
    if (d2 < 3.5 * 3.5) onLine[i] = 1
  }
  const angle = (t0: number, t1: number) => {
    const d = Math.max(-1, Math.min(1, faceN[t0] * faceN[t1] + faceN[t0 + 1] * faceN[t1 + 1] + faceN[t0 + 2] * faceN[t1 + 2]))
    return (Math.acos(d) * 180) / Math.PI
  }
  const off: number[] = []
  const quads = idx.length / 6
  const qcols = cols - 1
  for (let q = 0; q < quads; q++) {
    const t = q * 6
    const vs = [idx[t], idx[t + 1], idx[t + 2], idx[t + 5]]
    if (!vs.every((v) => near[v]) || vs.some((v) => onLine[v])) continue
    off.push(angle(t, t + 3))
    if ((q + 1) % qcols !== 0) off.push(angle(t, t + 6 + 3))
    if (q + qcols < quads) off.push(angle(t + 3, t + qcols * 6))
  }
  off.sort((a, c) => a - c)
  return { p99: off[Math.min(off.length - 1, Math.floor(0.99 * off.length))], max: off[off.length - 1] }
}

function maxMove(a: Float32Array, b: Float32Array): number {
  let d = 0
  for (let i = 0; i < a.length; i += 3) d = Math.max(d, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]))
  return r2(d)
}

it('mesh and mouth probes', () => {
  const res: Record<string, unknown> = {}
  const per: Record<string, unknown> = {}
  const all: { name: string; design: Design }[] = []
  for (const style of ['toony', 'realistic'] as const) for (const { id, design } of loadStyledPresets(style)) all.push({ name: `${style}:${id}`, design })
  for (const { name, design } of all) {
    const model = designHead(design)
    const b: Built = { design, model, regions: buildRegions(model, design) }
    MESH = buildHeadMesh
    const fine = lipAngles(b)
    MESH = uniformMesh
    const even = lipAngles(b)
    MESH = buildHeadMesh
    const vEye = model.vOfZ(model.eye.param.z)
    let j = 0
    while (j < 169 && headRowV(j + 1, 170) < vEye) j++
    per[name] = { fine: [r2(fine.p99), r2(fine.max)], even: [r2(even.p99), r2(even.max)], vEye: r2(vEye), eyeRow: r2((headRowV(j + 1, 170) - headRowV(j, 170)) * 170), vStop: r2(model.vOfZ(num(priv(model).zStop))) }
  }
  res.per = per
  const sweeps: Record<string, number[]> = { philtrumLength: [0, 2, 4, 6, 7, 8, 10, 14, 20, 30, 40], lipCurve: [0, 2, 4, 6, 8, 10, 14, 20, 30] }
  const sl: Record<string, unknown> = {}
  for (const name of ['realistic:base', 'realistic:wolf', 'toony:wolf', 'toony:ferret', 'realistic:dragon']) {
    const b = all.find((x) => x.name === name)
    if (!b) continue
    const rows: Record<string, unknown> = {}
    for (const [key, values] of Object.entries(sweeps)) {
      let prev: Float32Array | null = null
      const row: unknown[] = []
      for (const v of values) {
        const m = designHead({ ...b.design, params: { ...b.design.params, [key]: v } })
        const pos = buildHeadMesh(m).positions
        const L = priv(m).lipShape as Priv | null
        row.push({ v, move: prev ? maxMove(prev, pos) : 0, settle: r2(num(priv(m).lipSettle)), ySplit: L ? r2(num(L.ySplit)) : NaN, drop: L ? r2(num(L.drop)) : NaN, arm: L ? r2(num(L.arm)) : NaN })
        prev = pos
      }
      rows[key] = row
    }
    sl[name] = rows
  }
  res.sliders = sl
  writeFileSync(process.env.OUT || '/tmp/cc3.json', JSON.stringify(res))
}, 600000)
