/**
 * Offline "clay" renderer and muzzle metrics for the head model (no browser, no WebGL).
 *
 * Renders orthographic, shaded views of the head surface straight from HeadModel, so the shape
 * (nose, lip pads, creases, wrinkles) can be judged without fur, paint or seams in the way.
 *
 * Run from <checkout>/client:
 *   OUT=/abs/dir [WHO=...] [VIEWS=...] [FRAME=...] [MESH=...] [SHADE=...] npx vitest run tests/_clay.test.ts
 *
 * env
 *   OUT     output directory (required). Writes <style>_<id>_<view>.png, manifest.json, metrics.json
 *   WHO     "all" | "toony" | "realistic" | comma list of style:id (e.g. toony:wolf,realistic:cat).
 *           default: toony:ferret,toony:wolf,toony:cat,toony:base,realistic:wolf,realistic:ferret
 *   VIEWS   comma list of: front, side, top, q34, nose (straight at the nose), under (from below-front), low34
 *           default: front,q34,side,top
 *   FRAME   muzzle (close-up, default) | head (whole head)
 *   MESH    app  = exactly the viewport mesh, buildHeadMesh(model): what the user sees (default)
 *           fine = dense grid over the front of the head: the true surface
 *   SHADE   clay (shaded, default) | curv (mean curvature: red = convex, blue = concave)
 *   LINES   1 (default) draws the lip line (red) and the nose outline (dark); 0 hides them
 *   SIZE    image size in px (default 520)
 *   PARAMS  JSON of head-parameter overrides applied to every design, e.g. '{"lipPuff":1,"noseShape":1}'
 *   HALF    half extent of the muzzle frame in mm (default 78)
 */
import { it } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { deflateSync } from 'node:zlib'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildHeadMesh } from '../src/render/headGeometry'
import { pointInPoly } from '../src/model/paramPath'
import { PARAM_DEFS } from '../src/model/params'
import type { HeadModel } from '../src/model/headModel'

type V3 = [number, number, number]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

// ---------------------------------------------------------------- PNG
const CRC = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
function png(w: number, h: number, rgb: Uint8Array): Buffer {
  const raw = Buffer.alloc((w * 3 + 1) * h)
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0
    Buffer.from(rgb.buffer, rgb.byteOffset + y * w * 3, w * 3).copy(raw, y * (w * 3 + 1) + 1)
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(crc32(td))
    return Buffer.concat([len, td, crc])
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))])
}

// ---------------------------------------------------------------- mesh
interface Mesh {
  pos: Float32Array
  nrm: Float32Array
  idx: Uint32Array
  /** (theta, v) per vertex */
  uv: Float32Array
  cols: number
  rows: number
}

function gridNormals(pos: Float32Array, idx: Uint32Array): Float32Array {
  const acc = new Float64Array(pos.length)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3
    const b = idx[t + 1] * 3
    const c = idx[t + 2] * 3
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2]
    const vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    for (const k of [a, b, c]) {
      acc[k] += nx
      acc[k + 1] += ny
      acc[k + 2] += nz
    }
  }
  const out = new Float32Array(pos.length)
  for (let i = 0; i < pos.length; i += 3) {
    const l = Math.hypot(acc[i], acc[i + 1], acc[i + 2]) || 1
    out[i] = acc[i] / l
    out[i + 1] = acc[i + 1] / l
    out[i + 2] = acc[i + 2] / l
  }
  return out
}

function appMesh(model: HeadModel): Mesh {
  const m = buildHeadMesh(model)
  const n = m.positions.length / 3
  const uv = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    uv[i * 2] = -Math.PI + 2 * Math.PI * m.uvs[i * 2]
    uv[i * 2 + 1] = m.uvs[i * 2 + 1]
  }
  // rows/cols are recovered from the uvs: the first row has v = 0 for every column
  let cols = 0
  while (cols < n && m.uvs[cols * 2 + 1] === m.uvs[1]) cols++
  return { pos: m.positions, nrm: m.normals, idx: m.indices, uv, cols, rows: n / cols }
}

function fineMesh(model: HeadModel, vMax: number, nu: number, nv: number): Mesh {
  const cols = nu + 1
  const rows = nv + 1
  const pos = new Float32Array(cols * rows * 3)
  const uv = new Float32Array(cols * rows * 2)
  for (let j = 0; j < rows; j++) {
    const v = (vMax * j) / nv
    const z = model.zOfV(v)
    for (let i = 0; i < cols; i++) {
      const th = -Math.PI + (2 * Math.PI * i) / nu
      const q = model.point(z, th)
      const o = (j * cols + i) * 3
      pos[o] = q[0]
      pos[o + 1] = q[1]
      pos[o + 2] = q[2]
      uv[(j * cols + i) * 2] = th
      uv[(j * cols + i) * 2 + 1] = v
    }
  }
  const idx = new Uint32Array(nu * nv * 6)
  let k = 0
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = j * cols + i
      const b = a + 1
      const c = a + cols
      const d = c + 1
      idx[k++] = a
      idx[k++] = b
      idx[k++] = d
      idx[k++] = a
      idx[k++] = d
      idx[k++] = c
    }
  return { pos, nrm: gridNormals(pos, idx), idx, uv, cols, rows }
}

/** Mean curvature per vertex from the grid neighbours (1/mm, + = convex). */
function meanCurvature(m: Mesh): Float32Array {
  const { pos, nrm, cols, rows } = m
  const out = new Float32Array(cols * rows)
  for (let j = 1; j < rows - 1; j++)
    for (let i = 0; i < cols; i++) {
      const a = j * cols + i
      let s = 0
      let n = 0
      for (const b of [a - cols, a + cols, j * cols + ((i + 1) % (cols - 1)), j * cols + ((i + cols - 2) % (cols - 1))]) {
        const dx = pos[b * 3] - pos[a * 3], dy = pos[b * 3 + 1] - pos[a * 3 + 1], dz = pos[b * 3 + 2] - pos[a * 3 + 2]
        const d2 = dx * dx + dy * dy + dz * dz
        if (d2 < 1e-10) continue
        s += (-2 * (dx * nrm[a * 3] + dy * nrm[a * 3 + 1] + dz * nrm[a * 3 + 2])) / d2
        n++
      }
      out[a] = n ? s / n : 0
    }
  return out
}

// ---------------------------------------------------------------- camera + raster
interface Cam {
  c: V3
  r: V3
  u: V3
  d: V3
  half: number
}
const VIEW_DIRS: Record<string, { d: V3; up: V3 }> = {
  front: { d: [0, 0, -1], up: [0, 1, 0] },
  side: { d: [-1, 0, 0], up: [0, 1, 0] },
  top: { d: [0, -1, 0], up: [0, 0, -1] },
  q34: { d: norm([-0.62, -0.3, -0.72]), up: [0, 1, 0] },
  low34: { d: norm([-0.55, 0.28, -0.79]), up: [0, 1, 0] },
  under: { d: norm([0, 0.55, -0.84]), up: [0, 1, 0] },
}
function makeCam(d: V3, up: V3, c: V3, half: number): Cam {
  const r = norm(cross(d, up))
  const u = norm(cross(r, d))
  return { c, r, u, d: norm(d), half }
}

interface Frame {
  W: number
  depth: Float32Array
  nx: Float32Array
  ny: Float32Array
  nz: Float32Array
  /** 0 = background, 1 = clay, 2 = nose */
  mat: Uint8Array
  val: Float32Array
}

function raster(m: Mesh, cam: Cam, W: number, isNose: Uint8Array, val: Float32Array | null): Frame {
  const f: Frame = { W, depth: new Float32Array(W * W).fill(Infinity), nx: new Float32Array(W * W), ny: new Float32Array(W * W), nz: new Float32Array(W * W), mat: new Uint8Array(W * W), val: new Float32Array(W * W) }
  const n = m.pos.length / 3
  const sx = new Float32Array(n)
  const sy = new Float32Array(n)
  const sd = new Float32Array(n)
  const s = W / (2 * cam.half)
  for (let i = 0; i < n; i++) {
    const p: V3 = [m.pos[i * 3] - cam.c[0], m.pos[i * 3 + 1] - cam.c[1], m.pos[i * 3 + 2] - cam.c[2]]
    sx[i] = W / 2 + dot(p, cam.r) * s
    sy[i] = W / 2 - dot(p, cam.u) * s
    sd[i] = dot(p, cam.d)
  }
  const { idx, nrm } = m
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2]
    const x0 = sx[a], y0 = sy[a], x1 = sx[b], y1 = sy[b], x2 = sx[c], y2 = sy[c]
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
    // screen y is flipped, so outward-facing (CCW in world, seen from the camera) triangles have area < 0
    if (area >= -1e-9) continue
    const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2)))
    const maxX = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)))
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)))
    const maxY = Math.min(W - 1, Math.ceil(Math.max(y0, y1, y2)))
    if (minX > maxX || minY > maxY) continue
    const inv = 1 / area
    for (let py = minY; py <= maxY; py++)
      for (let px = minX; px <= maxX; px++) {
        const qx = px + 0.5, qy = py + 0.5
        const w0 = ((x1 - qx) * (y2 - qy) - (x2 - qx) * (y1 - qy)) * inv
        const w1 = ((x2 - qx) * (y0 - qy) - (x0 - qx) * (y2 - qy)) * inv
        const w2 = 1 - w0 - w1
        if (w0 < -1e-4 || w1 < -1e-4 || w2 < -1e-4) continue
        const dep = w0 * sd[a] + w1 * sd[b] + w2 * sd[c]
        const o = py * W + px
        if (dep >= f.depth[o]) continue
        f.depth[o] = dep
        f.nx[o] = w0 * nrm[a * 3] + w1 * nrm[b * 3] + w2 * nrm[c * 3]
        f.ny[o] = w0 * nrm[a * 3 + 1] + w1 * nrm[b * 3 + 1] + w2 * nrm[c * 3 + 1]
        f.nz[o] = w0 * nrm[a * 3 + 2] + w1 * nrm[b * 3 + 2] + w2 * nrm[c * 3 + 2]
        // nose when most of the triangle is nose
        f.mat[o] = isNose[a] + isNose[b] + isNose[c] >= 2 ? 2 : 1
        if (val) f.val[o] = w0 * val[a] + w1 * val[b] + w2 * val[c]
      }
  }
  return f
}

function shade(f: Frame, cam: Cam, mode: string): Uint8Array {
  const { W } = f
  const out = new Uint8Array(W * W * 3)
  const key = norm([-0.45 * cam.r[0] + 0.7 * cam.u[0] - 0.55 * cam.d[0], -0.45 * cam.r[1] + 0.7 * cam.u[1] - 0.55 * cam.d[1], -0.45 * cam.r[2] + 0.7 * cam.u[2] - 0.55 * cam.d[2]])
  const fill = norm([0.75 * cam.r[0] + 0.05 * cam.u[0] - 0.65 * cam.d[0], 0.75 * cam.r[1] + 0.05 * cam.u[1] - 0.65 * cam.d[1], 0.75 * cam.r[2] + 0.05 * cam.u[2] - 0.65 * cam.d[2]])
  for (let o = 0; o < W * W; o++) {
    let r = 244, g = 245, b = 247
    if (f.mat[o]) {
      const l = Math.hypot(f.nx[o], f.ny[o], f.nz[o]) || 1
      const n: V3 = [f.nx[o] / l, f.ny[o] / l, f.nz[o] / l]
      const k = Math.max(0, dot(n, key))
      const fl = Math.max(0, dot(n, fill))
      const facing = Math.max(0, -dot(n, cam.d))
      let I = 0.2 + 0.78 * k + 0.22 * fl
      I *= 0.82 + 0.18 * facing
      let cr = 0.84, cg = 0.82, cb = 0.8
      if (mode === 'curv') {
        const c = Math.max(-1, Math.min(1, f.val[o] * 9))
        cr = c > 0 ? 0.85 : 0.85 + 0.6 * c
        cg = 0.85 - 0.6 * Math.abs(c)
        cb = c < 0 ? 0.85 : 0.85 - 0.6 * c
        I = 0.55 + 0.45 * I
      } else if (f.mat[o] === 2) {
        cr = 0.62
        cg = 0.4
        cb = 0.44
        I += 0.25 * Math.pow(Math.max(0, dot(n, norm([key[0] - cam.d[0], key[1] - cam.d[1], key[2] - cam.d[2]]))), 24)
      }
      r = Math.min(255, 255 * cr * I)
      g = Math.min(255, 255 * cg * I)
      b = Math.min(255, 255 * cb * I)
    }
    out[o * 3] = r
    out[o * 3 + 1] = g
    out[o * 3 + 2] = b
  }
  return out
}

function drawLine(rgb: Uint8Array, f: Frame, cam: Cam, pts: V3[], col: [number, number, number], width = 1.3) {
  const { W } = f
  const s = W / (2 * cam.half)
  const proj = (p: V3) => {
    const q = sub(p, cam.c)
    return [W / 2 + dot(q, cam.r) * s, W / 2 - dot(q, cam.u) * s, dot(q, cam.d)]
  }
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = proj(pts[i])
    const b = proj(pts[i + 1])
    const len = Math.hypot(b[0] - a[0], b[1] - a[1])
    const n = Math.max(1, Math.ceil(len * 2))
    for (let k = 0; k <= n; k++) {
      const t = k / n
      const x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t, dep = a[2] + (b[2] - a[2]) * t
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const px = Math.round(x + dx * 0.5 * width), py = Math.round(y + dy * 0.5 * width)
          if (px < 0 || py < 0 || px >= W || py >= W) continue
          const o = py * W + px
          if (dep > f.depth[o] + 1.2) continue
          rgb[o * 3] = col[0]
          rgb[o * 3 + 1] = col[1]
          rgb[o * 3 + 2] = col[2]
        }
    }
  }
}

// ---------------------------------------------------------------- metrics
function pct(a: number[], p: number): number {
  if (!a.length) return 0
  const s = a.slice().sort((x, y) => x - y)
  return s[Math.min(s.length - 1, Math.floor(p * s.length))]
}

function metrics(model: HeadModel, m: Mesh, isNose: Uint8Array, lipPts: V3[], noseRing: V3[]) {
  const { pos, idx } = m
  // Nose: area-weighted normal, centroid
  let nx = 0, ny = 0, nz = 0, area = 0, areaTop = 0
  const cen: V3 = [0, 0, 0]
  const faceN = new Float32Array(idx.length)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3
    const u: V3 = [pos[b] - pos[a], pos[b + 1] - pos[a + 1], pos[b + 2] - pos[a + 2]]
    const v: V3 = [pos[c] - pos[a], pos[c + 1] - pos[a + 1], pos[c + 2] - pos[a + 2]]
    const n = cross(u, v)
    const ar = Math.hypot(n[0], n[1], n[2]) / 2
    const l = 2 * ar || 1
    faceN[t] = n[0] / l
    faceN[t + 1] = n[1] / l
    faceN[t + 2] = n[2] / l
    if (isNose[idx[t]] + isNose[idx[t + 1]] + isNose[idx[t + 2]] < 2) continue
    nx += n[0] / 2
    ny += n[1] / 2
    nz += n[2] / 2
    area += ar
    if (n[1] / l > 0.5) areaTop += ar
    for (let k = 0; k < 3; k++) cen[k] += (ar * (pos[a + k] + pos[b + k] + pos[c + k])) / 3
  }
  const nbar = norm([0, ny, nz])
  for (let k = 0; k < 3; k++) cen[k] /= area || 1
  const tUp: V3 = [0, nbar[2], -nbar[1]]
  // Outline seen along the nose's mean normal: width at 25% and 75% of its height.
  const pl = noseRing.map((p) => [p[0], dot(sub(p, cen), tUp)] as [number, number])
  let y0 = Infinity, y1 = -Infinity, wMax = 0
  for (const q of pl) {
    y0 = Math.min(y0, q[1])
    y1 = Math.max(y1, q[1])
    wMax = Math.max(wMax, Math.abs(q[0]))
  }
  const widthAt = (y: number) => {
    let w = 0
    for (let i = 0; i + 1 < pl.length; i++) {
      const a = pl[i], b = pl[i + 1]
      if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue
      const x = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])
      w = Math.max(w, Math.abs(x))
    }
    return 2 * w
  }
  const wLow = widthAt(y0 + 0.25 * (y1 - y0))
  const wHigh = widthAt(y0 + 0.75 * (y1 - y0))
  // Where the frontmost point of the whole surface is, relative to the nose
  let zMax = -Infinity, iMax = 0
  for (let i = 0; i < pos.length / 3; i++) if (pos[i * 3 + 2] > zMax) { zMax = pos[i * 3 + 2]; iMax = i }
  // the pole row is one point with many (u, v): it is nose if any vertex at that spot is
  let frontNose = false
  let zNose = -Infinity, zOther = -Infinity
  for (let i = 0; i < pos.length / 3; i++) {
    const z = pos[i * 3 + 2]
    if (isNose[i]) zNose = Math.max(zNose, z)
    if (isNose[i] && z > zMax - 0.05) frontNose = true
  }
  // how far the nose leads everything that is clearly not nose (vertices with no nose neighbour within the pole row)
  for (let i = 0; i < pos.length / 3; i++) {
    if (isNose[i]) continue
    const z = pos[i * 3 + 2]
    if (z > zMax - 0.05 && frontNose) continue
    zOther = Math.max(zOther, z)
  }
  // Lip zone smoothness on this mesh: dihedral angles between neighbouring triangles (degrees)
  const near = new Uint8Array(pos.length / 3)
  const onLine = new Uint8Array(pos.length / 3)
  if (lipPts.length) {
    let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity, bz0 = Infinity
    for (const p of lipPts) {
      bx0 = Math.min(bx0, p[0]); bx1 = Math.max(bx1, p[0]); by0 = Math.min(by0, p[1]); by1 = Math.max(by1, p[1]); bz0 = Math.min(bz0, p[2])
    }
    for (let i = 0; i < pos.length / 3; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2]
      if (x < bx0 - 26 || x > bx1 + 26 || y < by0 - 26 || y > by1 + 26 || z < bz0 - 26) continue
      let d2 = Infinity
      for (const p of lipPts) d2 = Math.min(d2, (p[0] - x) ** 2 + (p[1] - y) ** 2 + (p[2] - z) ** 2)
      if (d2 < 24 * 24 && !isNose[i]) near[i] = 1
      if (d2 < 3.5 * 3.5) onLine[i] = 1
    }
  }
  const all: number[] = []
  const off: number[] = []
  // grid: triangles 2q and 2q+1 share the quad diagonal; neighbours across grid edges
  const quads = idx.length / 6
  const qcols = m.cols - 1
  const ang = (t0: number, t1: number) => {
    const d = Math.max(-1, Math.min(1, faceN[t0] * faceN[t1] + faceN[t0 + 1] * faceN[t1 + 1] + faceN[t0 + 2] * faceN[t1 + 2]))
    return (Math.acos(d) * 180) / Math.PI
  }
  for (let q = 0; q < quads; q++) {
    const t = q * 6
    const vs = [idx[t], idx[t + 1], idx[t + 2], idx[t + 5]]
    if (!vs.every((v) => near[v])) continue
    const line = vs.some((v) => onLine[v])
    const push = (a: number) => {
      all.push(a)
      if (!line) off.push(a)
    }
    push(ang(t, t + 3))
    if ((q + 1) % qcols !== 0) push(ang(t, t + 6 + 3))
    if (q + qcols < quads) push(ang(t + 3, t + qcols * 6))
  }
  return {
    noseTiltDeg: +((Math.atan2(nbar[1], nbar[2]) * 180) / Math.PI).toFixed(1),
    noseTopAreaFrac: +(areaTop / (area || 1)).toFixed(2),
    noseTriangularity: +(1 - wLow / (wHigh || 1)).toFixed(2),
    noseWidthSeen: +(2 * wMax).toFixed(1),
    noseHeightSeen: +(y1 - y0).toFixed(1),
    noseAreaMm2: +area.toFixed(0),
    noseCenter: cen.map((v) => +v.toFixed(1)),
    frontmostIsNose: frontNose,
    noseLeadMm: +(zNose - zOther).toFixed(1),
    frontmost: [pos[iMax * 3], pos[iMax * 3 + 1], pos[iMax * 3 + 2]].map((v) => +v.toFixed(1)),
    lipDihedralDeg: { p50: +pct(all, 0.5).toFixed(2), p90: +pct(all, 0.9).toFixed(2), p99: +pct(all, 0.99).toFixed(2), max: +Math.max(0, ...all).toFixed(2) },
    lipDihedralOffLineDeg: { p90: +pct(off, 0.9).toFixed(2), p99: +pct(off, 0.99).toFixed(2), max: +Math.max(0, ...off).toFixed(2) },
  }
}

// ---------------------------------------------------------------- main
it.skip('clay', () => {
  const OUT = process.env.OUT
  if (!OUT) throw new Error('set OUT=/abs/output/dir')
  mkdirSync(OUT, { recursive: true })
  const who = process.env.WHO || 'toony:ferret,toony:wolf,toony:cat,toony:base,realistic:wolf,realistic:ferret'
  const views = (process.env.VIEWS || 'front,q34,side,top').split(',')
  const frame = process.env.FRAME || 'muzzle'
  const meshKind = process.env.MESH || 'app'
  const mode = process.env.SHADE || 'clay'
  const lines = process.env.LINES !== '0'
  const W = +(process.env.SIZE || 520)
  const half0 = +(process.env.HALF || 78)
  const overrides = process.env.PARAMS ? JSON.parse(process.env.PARAMS) : null
  const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
  const list: { style: 'toony' | 'realistic'; id: string }[] = []
  if (who === 'all' || who === 'toony' || who === 'realistic') {
    for (const st of ['toony', 'realistic'] as const) if (who === 'all' || who === st) for (const p of sets[st]) list.push({ style: st, id: p.id })
  } else for (const w of who.split(',')) list.push({ style: w.split(':')[0] as 'toony' | 'realistic', id: w.split(':')[1] })

  const manifest: { style: string; id: string; view: string; file: string }[] = []
  const allMetrics: Record<string, unknown> = {}
  for (const { style, id } of list) {
    const pr = sets[style].find((p) => p.id === id)
    if (!pr) throw new Error(`no preset ${style}:${id}`)
    const design = structuredClone(pr.design)
    if (overrides) Object.assign(design.params, overrides)
    const t0 = performance.now()
    const model = designHead(design)
    const ms = performance.now() - t0
    const regions = buildRegions(model, design)
    const zF = model.zFront
    const depth = frame === 'muzzle' ? Math.min(zF - model.zBack, 2.4 * half0) : zF - model.zBack
    const mesh = meshKind === 'fine' ? fineMesh(model, frame === 'muzzle' ? model.vOfZ(zF - depth) : 1, frame === 'muzzle' ? 420 : 360, frame === 'muzzle' ? 380 : 420) : appMesh(model)
    const nV = mesh.pos.length / 3
    const isNose = new Uint8Array(nV)
    for (let i = 0; i < nV; i++) {
      const u = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, mesh.uv[i * 2])), v = Math.max(mesh.uv[i * 2 + 1], 1e-5)
      if (v > 0.5) continue
      if (regions.nose.some((poly) => pointInPoly(u, v, poly))) isNose[i] = 1
    }
    // lines
    const lipL: V3[] = model.lip.params.map((q) => model.point(q.z, q.theta) as V3)
    const lipR: V3[] = lipL.map((p) => [-p[0], p[1], p[2]])
    const noseRings: V3[][] = []
    for (const poly of regions.nose)
      for (const ring of poly) {
        const pts: V3[] = []
        for (const [u, v] of ring) if (v > 1e-9) pts.push(model.evalUV(u, v) as V3)
        if (pts.length > 2) noseRings.push([...pts, pts[0]])
      }
    // metrics are always measured on the app mesh (what the viewport shows)
    const tm0 = performance.now()
    const am = meshKind === 'app' ? appMesh(model) : appMesh(model)
    const meshMs = performance.now() - tm0
    let amNose = isNose
    if (meshKind !== 'app') {
      amNose = new Uint8Array(am.pos.length / 3)
      for (let i = 0; i < amNose.length; i++) {
        const u = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, am.uv[i * 2])), v = Math.max(am.uv[i * 2 + 1], 1e-5)
        if (v <= 0.5 && regions.nose.some((poly) => pointInPoly(u, v, poly))) amNose[i] = 1
      }
    }
    const met = metrics(model, am, amNose, [...lipL, ...lipR], noseRings[0] ?? [])
    allMetrics[`${style}:${id}`] = { buildMs: +ms.toFixed(0), meshMs: +meshMs.toFixed(0), ...met }

    // frame
    const val = mode === 'curv' ? meanCurvature(mesh) : null
    const noseN = norm([0, Math.sin((met.noseTiltDeg * Math.PI) / 180), Math.cos((met.noseTiltDeg * Math.PI) / 180)])
    let cMuz: V3 = [0, model.noseY - 0.55 * half0 + 0.35 * half0, zF - 0.55 * half0]
    // centre the close-up between the nose and the lip
    const lipLow = Math.min(...lipL.map((p) => p[1]))
    cMuz = [0, (met.noseCenter[1] + lipLow) / 2 + 4, zF - 0.5 * half0]
    let bb0: V3 = [Infinity, Infinity, Infinity], bb1: V3 = [-Infinity, -Infinity, -Infinity]
    if (frame === 'head') {
      const a = am.pos
      for (let i = 0; i < a.length; i += 3) for (let k = 0; k < 3; k++) {
        bb0[k] = Math.min(bb0[k], a[i + k])
        bb1[k] = Math.max(bb1[k], a[i + k])
      }
    }
    for (const view of views) {
      const vd = view === 'nose' ? { d: [-noseN[0], -noseN[1], -noseN[2]] as V3, up: [0, noseN[2], -noseN[1]] as V3 } : VIEW_DIRS[view]
      if (!vd) throw new Error(`unknown view ${view}`)
      const cam = frame === 'head' ? makeCam(vd.d, vd.up, [(bb0[0] + bb1[0]) / 2, (bb0[1] + bb1[1]) / 2, (bb0[2] + bb1[2]) / 2], 0.56 * Math.max(bb1[0] - bb0[0], bb1[1] - bb0[1], bb1[2] - bb0[2])) : makeCam(vd.d, vd.up, cMuz, half0)
      const fr = raster(mesh, cam, W, isNose, val)
      const rgb = shade(fr, cam, mode)
      if (lines) {
        drawLine(rgb, fr, cam, lipL, [200, 30, 40])
        drawLine(rgb, fr, cam, lipR, [200, 30, 40])
        for (const r of noseRings) drawLine(rgb, fr, cam, r, [40, 30, 35], 1)
      }
      const file = `${style}_${id}_${view}.png`
      writeFileSync(`${OUT}/${file}`, png(W, W, rgb))
      manifest.push({ style, id, view, file })
    }
  }
  writeFileSync(`${OUT}/manifest.json`, JSON.stringify({ views, frame, mesh: meshKind, mode, items: manifest }, null, 1))
  writeFileSync(`${OUT}/metrics.json`, JSON.stringify(allMetrics, null, 1))
}, 1_800_000)


// ---------------------------------------------------------------- slider sweep
/**
 * SWEEP=1 OUT=/abs/dir [WHO=...] [GROUPS=muzzle,nose,mouth] [KEYS=a,b] npx vitest run tests/_clay.test.ts
 *
 * Robustness: every slider of the given groups is put at its minimum and its maximum, one at a
 * time, on each base, and the head, the regions and the viewport mesh are rebuilt. Writes
 * sweep.json (every row) and sweep.txt (failures, warnings and the worst value of each metric).
 *   FAIL  the build throws; a mesh position is not finite; the frontmost point of the head is
 *         not on the nose; the nose region's area does not fit its outline (the outline no
 *         longer goes round the front pole); the lip line crosses itself
 *   WARN  the nose leads the rest of the head by < 0.5 mm; off-line lip dihedral max > 35 deg;
 *         the head takes > 1.6x the time of the unchanged base
 */
function segCross(a: [number, number], b: [number, number], c: [number, number], d: [number, number]): boolean {
  const o = (p: [number, number], q: [number, number], r: [number, number]) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  const o1 = o(a, b, c), o2 = o(a, b, d), o3 = o(c, d, a), o4 = o(c, d, b)
  return o1 * o2 < -1e-9 && o3 * o4 < -1e-9
}

it.skip('sweep', () => {
  const OUT = process.env.OUT
  if (!OUT) throw new Error('set OUT=/abs/output/dir')
  mkdirSync(OUT, { recursive: true })
  const who = process.env.WHO || 'toony:ferret,toony:wolf,toony:cat,toony:base,toony:dragon,realistic:wolf,realistic:rabbit,realistic:bear'
  const groups = (process.env.GROUPS || 'muzzle,nose,mouth').split(',')
  const only = process.env.KEYS ? process.env.KEYS.split(',') : null
  const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
  const list: { style: 'toony' | 'realistic'; id: string }[] = []
  if (who === 'all' || who === 'toony' || who === 'realistic') {
    for (const st of ['toony', 'realistic'] as const) if (who === 'all' || who === st) for (const p of sets[st]) list.push({ style: st, id: p.id })
  } else for (const w of who.split(',')) list.push({ style: w.split(':')[0] as 'toony' | 'realistic', id: w.split(':')[1] })
  const defs = PARAM_DEFS.filter((d) => (only ? only.includes(d.key) : groups.includes(d.group)))

  type Row = { base: string; change: string; status: 'ok' | 'WARN' | 'FAIL'; notes: string[]; m?: Record<string, unknown> }
  const rows: Row[] = []
  const run = (base: string, change: string, design: (typeof sets.toony)[number]['design'], ms0: number | null): number => {
    const row: Row = { base, change, status: 'ok', notes: [] }
    rows.push(row)
    const fail = (n: string) => { row.status = 'FAIL'; row.notes.push(n) }
    const warn = (n: string) => { if (row.status === 'ok') row.status = 'WARN'; row.notes.push(n) }
    let ms = 0
    try {
      const t0 = performance.now()
      const model = designHead(design)
      ms = performance.now() - t0
      const regions = buildRegions(model, design)
      const am = appMesh(model)
      for (let i = 0; i < am.pos.length; i++) if (!Number.isFinite(am.pos[i])) { fail('mesh position not finite'); break }
      const nV = am.pos.length / 3
      const isNose = new Uint8Array(nV)
      for (let i = 0; i < nV; i++) {
        const u = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, am.uv[i * 2])), v = Math.max(am.uv[i * 2 + 1], 1e-5)
        if (v <= 0.5 && regions.nose.some((poly) => pointInPoly(u, v, poly))) isNose[i] = 1
      }
      const lipL: V3[] = model.lip.params.map((q) => model.point(q.z, q.theta) as V3)
      const lipR: V3[] = lipL.map((p) => [-p[0], p[1], p[2]])
      const ring: V3[] = []
      for (const poly of regions.nose) for (const r of poly) if (!ring.length) { for (const [u, v] of r) if (v > 1e-9) ring.push(model.evalUV(u, v) as V3); if (ring.length) ring.push(ring[0]) }
      const met = metrics(model, am, isNose, [...lipL, ...lipR], ring)
      row.m = { ms: +ms.toFixed(0), tilt: met.noseTiltDeg, tri: met.noseTriangularity, w: met.noseWidthSeen, h: met.noseHeightSeen, area: met.noseAreaMm2, lead: met.noseLeadMm, top: met.noseTopAreaFrac, offMax: met.lipDihedralOffLineDeg.max, offP99: met.lipDihedralOffLineDeg.p99 }
      if (!met.frontmostIsNose) fail('the frontmost point of the head is not on the nose')
      const ratio = met.noseAreaMm2 / Math.max(1, met.noseWidthSeen * met.noseHeightSeen)
      if (!(ratio > 0.35 && ratio < 1.4)) fail(`nose area ${met.noseAreaMm2} mm2 does not fit its outline ${met.noseWidthSeen} x ${met.noseHeightSeen} (ratio ${ratio.toFixed(2)})`)
      if (lipL.some((p) => p.some((c) => !Number.isFinite(c)))) fail('lip line not finite')
      else {
        // self-crossing: front part in the front view, side part in the side view
        const fs = model.lip.frontStart
        const a2: [number, number][] = lipL.map((p, i) => (i >= fs ? [p[0], p[1]] : [p[2], p[1]]))
        let crossed = false
        for (let i = 0; i + 1 < a2.length && !crossed; i++) for (let j = i + 2; j + 1 < a2.length; j++) {
          if ((i < fs) !== (j < fs) || (i + 1 < fs) !== (j + 1 < fs)) continue
          if (segCross(a2[i], a2[i + 1], a2[j], a2[j + 1])) { crossed = true; break }
        }
        if (crossed) fail('the lip line crosses itself')
      }
      if (met.noseLeadMm < 0.5) warn(`nose leads by only ${met.noseLeadMm} mm`)
      if (met.lipDihedralOffLineDeg.max > 35) warn(`lip off-line dihedral max ${met.lipDihedralOffLineDeg.max} deg`)
      if (ms0 !== null && ms > 1.6 * ms0 + 30) warn(`head build ${ms.toFixed(0)} ms vs ${ms0.toFixed(0)} ms`)
    } catch (e) {
      fail(`threw: ${(e as Error).message}`)
    }
    return ms
  }
  for (const { style, id } of list) {
    const pr = sets[style].find((p) => p.id === id)
    if (!pr) throw new Error(`no preset ${style}:${id}`)
    const base = `${style}:${id}`
    run(base, '(warm-up)', structuredClone(pr.design), null)
    rows.pop()
    const ms0 = run(base, '(unchanged)', structuredClone(pr.design), null)
    for (const d of defs)
      for (const val of [d.min, d.max]) {
        const design = structuredClone(pr.design)
        if ((design.params as unknown as Record<string, number>)[d.key] === val) continue
        ;(design.params as unknown as Record<string, number>)[d.key] = val
        run(base, `${d.key}=${val}`, design, ms0)
      }
  }
  writeFileSync(`${OUT}/sweep.json`, JSON.stringify(rows, null, 1))
  const txt: string[] = []
  const bad = rows.filter((r) => r.status === 'FAIL')
  const wrn = rows.filter((r) => r.status === 'WARN')
  txt.push(`${rows.length} builds: ${bad.length} FAIL, ${wrn.length} WARN`)
  for (const r of bad) txt.push(`FAIL ${r.base} ${r.change}: ${r.notes.join('; ')}`)
  for (const r of wrn) txt.push(`WARN ${r.base} ${r.change}: ${r.notes.join('; ')}`)
  const worst = (k: string, dir: 1 | -1) => {
    let best: Row | null = null
    for (const r of rows) if (r.m && typeof r.m[k] === 'number' && (!best || dir * ((r.m[k] as number) - (best.m![k] as number)) > 0)) best = r
    return best ? `${k} ${dir > 0 ? 'max' : 'min'} = ${best.m![k]} (${best.base} ${best.change})` : ''
  }
  txt.push('', worst('ms', 1), worst('lead', -1), worst('offMax', 1), worst('offP99', 1), worst('tri', -1), worst('tri', 1), worst('tilt', -1), worst('tilt', 1))
  writeFileSync(`${OUT}/sweep.txt`, txt.join('\n'))
}, 3600000)

// ================================================================ critic scratch (review only)
it('critic', () => {
  const OUT = process.env.OUT as string
  mkdirSync(OUT, { recursive: true })
  const parts = (process.env.PARTS || 'defaults,puff,combos,mouth,step').split(',')
  const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
  const allBases: string[] = []
  for (const st of ['toony', 'realistic'] as const) for (const p of sets[st]) allBases.push(`${st}:${p.id}`)
  const get = (b: string): any => {
    const [st, id] = b.split(':')
    return structuredClone(sets[st as 'toony' | 'realistic'].find((p) => p.id === id)!.design)
  }
  const dd = (k: string) => PARAM_DEFS.find((d) => d.key === k)!
  const log: string[] = []
  const say = (s: string) => {
    log.push(s)
    writeFileSync(`${OUT}/critic.txt`, log.join('\n') + '\n')
  }
  const n1 = (x: unknown): string => (typeof x === 'number' && Number.isFinite(x) ? (Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) < 2 ? x.toFixed(2) : x.toFixed(1)) : String(x))
  const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

  const measure = (design: any) => {
    const t0 = performance.now()
    const model = designHead(design)
    const ms = performance.now() - t0
    const regions = buildRegions(model, design)
    const am = appMesh(model)
    let finite = true
    for (let i = 0; i < am.pos.length; i++) if (!Number.isFinite(am.pos[i])) { finite = false; break }
    const nV = am.pos.length / 3
    const isNose = new Uint8Array(nV)
    for (let i = 0; i < nV; i++) {
      const u = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, am.uv[i * 2])), v = Math.max(am.uv[i * 2 + 1], 1e-5)
      if (v <= 0.5 && regions.nose.some((poly) => pointInPoly(u, v, poly))) isNose[i] = 1
    }
    const lipL: V3[] = model.lip.params.map((q) => model.point(q.z, q.theta) as V3)
    const lipR: V3[] = lipL.map((p) => [-p[0], p[1], p[2]])
    const ring: V3[] = []
    let rings = 0
    for (const poly of regions.nose) for (const r of poly) {
      rings++
      if (!ring.length) {
        for (const [u, v] of r) if (v > 1e-9) ring.push(model.evalUV(u, v) as V3)
        if (ring.length) ring.push(ring[0])
      }
    }
    const met = metrics(model, am, isNose, [...lipL, ...lipR], ring)
    const fs = model.lip.frontStart
    const a2: [number, number][] = lipL.map((p, i) => (i >= fs ? [p[0], p[1]] : [p[2], p[1]]))
    let crossed = false
    for (let i = 0; i + 1 < a2.length && !crossed; i++) for (let j = i + 2; j + 1 < a2.length; j++) {
      if ((i < fs) !== (j < fs) || (i + 1 < fs) !== (j + 1 < fs)) continue
      if (segCross(a2[i], a2[i + 1], a2[j], a2[j + 1])) { crossed = true; break }
    }
    const ratio = met.noseAreaMm2 / Math.max(1, met.noseWidthSeen * met.noseHeightSeen)
    const flags = (finite ? '' : 'N') + (met.frontmostIsNose ? '' : 'F') + (ratio > 0.35 && ratio < 1.4 ? '' : 'A') + (crossed ? 'X' : '') + (rings === 1 ? '' : `R${rings}`)
    return { model, am, lipL, met, ms, ratio, flags }
  }

  // the lip line from the mouth corner (K) to the centre under the nose (C)
  const lipGeom = (lipL: V3[]) => {
    const pts = Math.abs(lipL[0][0]) < Math.abs(lipL[lipL.length - 1][0]) ? [...lipL].reverse() : lipL
    const s: number[] = [0]
    for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + dist(pts[i], pts[i - 1]))
    const yK = pts[0][1], yC = pts[pts.length - 1][1]
    let iMin = 0
    for (let i = 0; i < pts.length; i++) if (pts[i][1] < pts[iMin][1]) iMin = i
    const yAt = (sq: number) => {
      for (let i = 1; i < pts.length; i++) if (s[i] >= sq) {
        const t = (sq - s[i - 1]) / Math.max(1e-9, s[i] - s[i - 1])
        return pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1])
      }
      return yC
    }
    let yPeak = -Infinity
    for (let i = 0; i <= iMin; i++) yPeak = Math.max(yPeak, pts[i][1])
    let turn = 0, turnS = 0, turnF = 0, turnFS = 0
    for (let i = 1; i + 1 < pts.length; i++) {
      const a = sub(pts[i], pts[i - 1]), b = sub(pts[i + 1], pts[i])
      const la = Math.hypot(a[0], a[1], a[2]), lb = Math.hypot(b[0], b[1], b[2])
      if (la > 1e-6 && lb > 1e-6) {
        const t = (Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (la * lb)))) * 180) / Math.PI
        if (t > turn) { turn = t; turnS = s[i] }
      }
      const fa = Math.hypot(a[0], a[1]), fb = Math.hypot(b[0], b[1])
      if (fa > 0.4 && fb > 0.4) {
        const t = (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (fa * fb)))) * 180) / Math.PI
        if (t > turnF) { turnF = t; turnFS = s[i] }
      }
    }
    return { len: s[s.length - 1], yK, yC, yLobe: pts[iMin][1], xLobe: Math.abs(pts[iMin][0]), sLobe: s[iMin], dyEnd: yK - yAt(12), dyEnd25: yK - yAt(25), fall: yPeak - yK, turn, turnS, turnF, turnFS, xK: Math.abs(pts[0][0]) }
  }

  // the nose pad along one meridian: its thickness over the snout under it (underNose) and where the painted outline lies on it
  const padProfile = (m: any, th: number) => {
    const zE = m.noseEdgeZ(th)
    const N = 400
    let prev: V3 | null = null, arc = 0
    let thick = 0, arcE = NaN, hEdge = NaN, a05 = 0, a15 = 0, hOut = 0
    const z1 = zE - 6
    for (let i = 1; i <= N; i++) {
      const z = m.zFront - ((m.zFront - z1) * i) / N
      const pt = m.point(z, th) as V3
      if (prev) arc += dist(pt, prev)
      prev = pt
      const un = m.underNose(z, th)
      const h = un ? dist(pt, un.point as V3) : 0
      if (h > thick) thick = h
      if (Number.isNaN(arcE) && z <= zE) { arcE = arc; hEdge = h }
      if (h >= 0.5) a05 = arc
      if (h >= 1.5) a15 = arc
      if (!Number.isNaN(arcE) && arc > arcE + 1 && h > hOut) hOut = h
    }
    return { zE, arcE, thick, hEdge, over05: arcE - a05, over15: arcE - a15, hOut }
  }
  const thickOf = (m: any) => { try { return Math.max(...[0, Math.PI / 2, Math.PI].map((th) => padProfile(m, th).thick)) } catch { return NaN } }

  if (parts.includes('defaults')) {
    say('== defaults (24 bases)')
    say('base | sliders W x H prot shape tilt puff | built W x H (built/slider) | pad on the top / side / bottom meridian: thickest, height at the outline, paint past the 0.5 mm line, paint past the 1.5 mm line, bulge beyond the outline | flags')
    const lipRows: string[] = []
    for (const b of allBases) {
      try {
        const design = get(b)
        const p = design.params
        const r = measure(design)
        let pads = 'n/a'
        try { pads = [0, Math.PI / 2, Math.PI].map((th) => { const q = padProfile(r.model, th); return `${n1(q.thick)} ${n1(q.hEdge)} ${n1(q.over05)} ${n1(q.over15)} ${n1(q.hOut)}` }).join(' / ') } catch (e) { pads = 'padProfile failed: ' + (e as Error).message.slice(0, 60) }
        say(`${b} | ${p.noseWidth} x ${p.noseHeight} ${p.noseProtrusion} ${p.noseShape} ${p.noseTilt} ${p.lipPuff} | ${r.met.noseWidthSeen} x ${r.met.noseHeightSeen} (${(r.met.noseWidthSeen / p.noseWidth).toFixed(2)} ${(r.met.noseHeightSeen / p.noseHeight).toFixed(2)}) | ${pads} | ${r.flags || 'ok'}`)
        const g = lipGeom(r.lipL)
        lipRows.push(`${b} | ${n1(g.len)} | ${n1(g.yC - g.yLobe)} ${n1(g.yK - g.yLobe)} ${n1(g.xLobe)} ${n1(g.xK)} | ${n1(g.dyEnd)} ${n1(g.dyEnd25)} ${n1(g.fall)} | ${n1(g.turn)}@${n1(g.turnS)} ${n1(g.turnF)}@${n1(g.turnFS)}`)
      } catch (e) { say(`${b} failed: ` + (e as Error).message.slice(0, 100)) }
    }
    say('== lip line at the defaults: base | length | centre above lobe bottom, corner above lobe bottom, lobe bottom |x|, corner |x| | corner y minus y 12 mm (25 mm) before it (negative = hooks down into the corner), fall from the highest point between lobe and corner into the corner | sharpest turn deg @ mm from the corner: 3D, front view')
    for (const l of lipRows) say(l)
  }

  if (parts.includes('puff')) {
    say('== lip puff 0, 0.1 .. 1 | moved = largest movement of a viewport-mesh vertex against puff 0 (mm) | lead | offP99 | offMax | flags')
    for (const b of ['toony:ferret', 'toony:wolf', 'toony:cat', 'realistic:rabbit', 'realistic:bear', 'realistic:wolf']) {
      try {
        let base: Float32Array | null = null
        const mv: string[] = [], ld: string[] = [], p99: string[] = [], mx: string[] = [], fl: string[] = []
        for (let k = 0; k <= 10; k++) {
          const design = get(b)
          design.params.lipPuff = k / 10
          const r = measure(design)
          const pos = r.am.pos as Float32Array
          if (!base) base = Float32Array.from(pos)
          let dmax = 0
          if (pos.length === base.length) for (let i = 0; i < pos.length; i += 3) dmax = Math.max(dmax, Math.hypot(pos[i] - base[i], pos[i + 1] - base[i + 1], pos[i + 2] - base[i + 2]))
          else dmax = NaN
          mv.push(n1(dmax)); ld.push(n1(r.met.noseLeadMm)); p99.push(n1(r.met.lipDihedralOffLineDeg.p99)); mx.push(n1(r.met.lipDihedralOffLineDeg.max)); fl.push(r.flags || '-')
        }
        say(`${b} (default ${get(b).params.lipPuff}) | moved ${mv.join(' ')} | lead ${ld.join(' ')} | offP99 ${p99.join(' ')} | offMax ${mx.join(' ')} | ${fl.join('')}`)
      } catch (e) { say(`${b} puff failed: ` + (e as Error).message.slice(0, 100)) }
    }
  }

  if (parts.includes('combos')) {
    const key = ['toony:ferret', 'toony:wolf', 'toony:cat', 'toony:base', 'toony:dragon', 'realistic:wolf', 'realistic:rabbit', 'realistic:bear']
    const mn = (k: string) => dd(k).min, mx = (k: string) => dd(k).max
    const combos: [string, Record<string, number>][] = [
      ['hugeNose+tinySnout', { noseWidth: mx('noseWidth'), noseHeight: mx('noseHeight'), muzzleWidth: mn('muzzleWidth'), muzzleHeight: mn('muzzleHeight') }],
      ['hugeNose', { noseWidth: mx('noseWidth'), noseHeight: mx('noseHeight') }],
      ['hugeNose+len0', { noseWidth: mx('noseWidth'), noseHeight: mx('noseHeight'), muzzleLength: mn('muzzleLength') }],
      ['tilt0+prot0', { noseTilt: 0, noseProtrusion: 0 }],
      ['tilt0+prot35', { noseTilt: 0, noseProtrusion: 35 }],
      ['tilt60+prot0', { noseTilt: 60, noseProtrusion: 0 }],
      ['tilt60+prot35', { noseTilt: 60, noseProtrusion: 35 }],
      ['puff1+curve30+width1.6', { lipPuff: 1, lipCurve: 30, lipWidth: 1.6 }],
      ['puff1+curve0+width0.5', { lipPuff: 1, lipCurve: 0, lipWidth: 0.5 }],
      ['puff1+philtrum40', { lipPuff: 1, philtrumLength: 40 }],
      ['len0', { muzzleLength: 0 }],
      ['len0+puff1', { muzzleLength: 0, lipPuff: 1 }],
      ['tinyNose+prot35', { noseWidth: 20, noseHeight: 15, noseProtrusion: 35 }],
      ['wideFlatNose', { noseWidth: 120, noseHeight: 15 }],
      ['narrowTallNose', { noseWidth: 20, noseHeight: 90 }],
      ['shape1+wide120', { noseShape: 1, noseWidth: 120 }],
      ['shape0+tilt60', { noseShape: 0, noseTilt: 60 }],
    ]
    say('== sliders combined; per base: flags (F frontmost not on the nose, A nose area does not fit its outline, X lip line crosses itself, R rings, N not finite, ERR threw) lead/offMax ; second line: built W x H, tilt, tri')
    say('bases: ' + key.join(' | '))
    for (const [name, ov] of combos) {
      const a: string[] = [], c: string[] = []
      for (const b of key) {
        const design = get(b)
        Object.assign(design.params, ov)
        try {
          const r = measure(design)
          a.push(`${r.flags || 'ok'} ${n1(r.met.noseLeadMm)}/${n1(r.met.lipDihedralOffLineDeg.max)}`)
          c.push(`${n1(r.met.noseWidthSeen)}x${n1(r.met.noseHeightSeen)} ${n1(r.met.noseTiltDeg)} ${r.met.noseTriangularity}`)
        } catch (e) { a.push('ERR ' + (e as Error).message.slice(0, 50)); c.push('-') }
      }
      say(`${name} ${JSON.stringify(ov)}`)
      say('   ' + a.join(' | '))
      say('   ' + c.join(' | '))
    }
  }

  if (parts.includes('mouth')) {
    say('== mouth sliders across their range (7 values) | offP99 | offMax | lead | corner hook dy12 | sharpest front-view turn | flags')
    for (const b of ['toony:ferret', 'realistic:wolf', 'toony:cat']) for (const k of ['philtrumLength', 'lipCurve', 'lipWidth']) {
      const d = dd(k)
      const xs: string[] = [], p99: string[] = [], mx: string[] = [], ld: string[] = [], hk: string[] = [], tn: string[] = [], fl: string[] = []
      for (let i = 0; i <= 6; i++) {
        const val = d.min + ((d.max - d.min) * i) / 6
        const design = get(b)
        design.params[k] = val
        xs.push(n1(val))
        try {
          const r = measure(design)
          const g = lipGeom(r.lipL)
          p99.push(n1(r.met.lipDihedralOffLineDeg.p99)); mx.push(n1(r.met.lipDihedralOffLineDeg.max)); ld.push(n1(r.met.noseLeadMm)); hk.push(n1(g.dyEnd)); tn.push(n1(g.turnF)); fl.push(r.flags || '-')
        } catch { fl.push('ERR') }
      }
      say(`${b} ${k} (default ${get(b).params[k]}) ${xs.join(' ')} | ${p99.join(' ')} | ${mx.join(' ')} | ${ld.join(' ')} | ${hk.join(' ')} | ${tn.join(' ')} | ${fl.join(' ')}`)
    }
  }

  if (parts.includes('step')) {
    say('== nose sliders stepped across their whole range (11 evenly spaced samples shown; every step is in steps.csv)')
    const csv: string[] = ['base,key,value,w,h,tri,tilt,lead,area,top,thick,offMax,flags']
    const plan: [string, number][] = [['toony:ferret', 1], ['realistic:wolf', 1], ['toony:cat', 2]]
    const sl: [string, number, string][] = [['noseWidth', 1, 'w'], ['noseHeight', 1, 'h'], ['noseProtrusion', 1, 'thick'], ['noseShape', 0.05, 'tri'], ['noseTilt', 2, 'tilt']]
    for (const [b, mult] of plan) for (const [k, st0, prim] of sl) {
      const d = dd(k)
      const st = k === 'noseShape' || k === 'noseTilt' ? st0 : st0 * mult
      const xs: number[] = []
      const rows: Record<string, number>[] = []
      const flg: Record<string, number[]> = {}
      for (let val = d.min; val <= d.max + 1e-9; val += st) {
        const x = +val.toFixed(4)
        const design = get(b)
        design.params[k] = x
        try {
          const r = measure(design)
          const thick = thickOf(r.model)
          const row = { w: r.met.noseWidthSeen, h: r.met.noseHeightSeen, tri: r.met.noseTriangularity, tilt: r.met.noseTiltDeg, lead: r.met.noseLeadMm, area: r.met.noseAreaMm2, top: r.met.noseTopAreaFrac, thick, offMax: r.met.lipDihedralOffLineDeg.max }
          xs.push(x); rows.push(row)
          if (r.flags) (flg[r.flags] ||= []).push(x)
          csv.push([b, k, x, row.w, row.h, row.tri, row.tilt, row.lead, row.area, row.top, thick.toFixed(2), row.offMax, r.flags].join(','))
        } catch (e) { (flg['ERR ' + (e as Error).message.slice(0, 40)] ||= []).push(x) }
      }
      writeFileSync(`${OUT}/steps.csv`, csv.join('\n') + '\n')
      const n = xs.length - 1
      const fl = Object.entries(flg).map(([f, v]) => `${f} at ${n1(v[0])}..${n1(v[v.length - 1])} (${v.length})`).join('; ') || 'none'
      if (n < 10) { say(`${b} ${k}: only ${xs.length} builds worked | flags: ${fl}`); continue }
      const ys = rows.map((r) => r[prim])
      const total = ys[n] - ys[0], mean = total / n
      const thr = 0.2 * Math.abs(5 * mean)
      const dead: string[] = []
      let i = 0
      while (i + 5 <= n) {
        if (Math.abs(ys[i + 5] - ys[i]) < thr) {
          let j = i + 5
          while (j + 1 <= n && Math.abs(ys[j + 1] - ys[j - 4]) < thr) j++
          dead.push(`${n1(xs[i])}..${n1(xs[j])} (${n1(ys[i])}->${n1(ys[j])})`)
          i = j
        } else i++
      }
      let jmp = 0, jAt = 0, back = 0
      for (let q = 0; q < n; q++) {
        const dy = ys[q + 1] - ys[q]
        if (Math.abs(dy) > Math.abs(jmp)) { jmp = dy; jAt = xs[q] }
        if (dy * total < 0 && Math.abs(dy) > 0.5 * Math.abs(mean) + 0.02) back++
      }
      const pick = (f: string) => { const out: string[] = []; for (let q = 0; q <= 10; q++) out.push(n1(rows[Math.round((n * q) / 10)][f])); return out.join(' ') }
      const rng = (f: string) => { const v = rows.map((r) => r[f]); return `${n1(Math.min(...v))}..${n1(Math.max(...v))}` }
      say(`${b} ${k} (default ${get(b).params[k]}, range ${n1(d.min)}..${n1(d.max)}, step ${st}) -> ${prim}: ${pick(prim)}`)
      say(`   total ${n1(total)}, mean step ${mean.toFixed(3)}, biggest step ${jmp.toFixed(2)} at ${n1(jAt)}, backward steps ${back}, dead stretches: ${dead.join('; ') || 'none'}`)
      say(`   others: ${['w', 'h', 'tri', 'tilt', 'lead', 'thick', 'offMax'].filter((f) => f !== prim).map((f) => `${f} ${rng(f)}`).join(', ')} | flags: ${fl}`)
    }
  }
  say('== end')
}, 3600000)
