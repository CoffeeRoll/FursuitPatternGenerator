/** Code-review probe 6 (scratch, never commit): angles between neighbouring mesh triangles over the face (eyes, brows, cheeks), attempt's rows against even rows. */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildHeadMesh, type MeshArrays } from '../src/render/headGeometry'
import type { HeadModel } from '../src/model/headModel'

const r2 = (v: number): number => Math.round(v * 100) / 100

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

/** Angles between neighbouring triangles whose quads lie in v0..v1 (degrees): [p90, p99, max, count]. */
function angles(mesh: MeshArrays, v0: number, v1: number): number[] {
  const pos = mesh.positions
  const idx = mesh.indices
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
  const angle = (t0: number, t1: number) => (Math.acos(Math.max(-1, Math.min(1, faceN[t0] * faceN[t1] + faceN[t0 + 1] * faceN[t1 + 1] + faceN[t0 + 2] * faceN[t1 + 2]))) * 180) / Math.PI
  const inZone = (i: number) => {
    const v = mesh.uvs[i * 2 + 1]
    return v >= v0 && v <= v1
  }
  const quads = idx.length / 6
  const qcols = 200
  const out: number[] = []
  for (let q = 0; q < quads; q++) {
    const t = q * 6
    const vs = [idx[t], idx[t + 1], idx[t + 2], idx[t + 5]]
    if (!vs.every(inZone)) continue
    out.push(angle(t, t + 3))
    if ((q + 1) % qcols !== 0) out.push(angle(t, t + 6 + 3))
    if (q + qcols < quads) out.push(angle(t + 3, t + qcols * 6))
  }
  out.sort((a, b) => a - b)
  const at = (f: number) => r2(out[Math.min(out.length - 1, Math.floor(f * out.length))])
  return [at(0.9), at(0.99), r2(out[out.length - 1]), out.length]
}

it('face angles', () => {
  const res: Record<string, unknown> = {}
  for (const style of ['toony', 'realistic'] as const) {
    for (const { id, design } of loadStyledPresets(style)) {
      const m = designHead(design)
      const a = buildHeadMesh(m)
      const u = uniformMesh(m)
      res[`${style}:${id}`] = { face: [angles(a, 0.3, 0.6), angles(u, 0.3, 0.6)], back: [angles(a, 0.6, 0.95), angles(u, 0.6, 0.95)] }
    }
  }
  writeFileSync(process.env.OUT || '/tmp/cc6.json', JSON.stringify(res))
}, 600000)
