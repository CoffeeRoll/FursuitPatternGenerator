import type { HeadTables } from '../../model/headModel'

// The smooth surface of the cage and its slice tables. The cage is a closed quad mesh; a few
// Catmull-Clark steps and a push to the limit positions give a dense mesh on the smooth limit
// surface (curvature continuous away from the few cage vertices with 3 or 5+ neighbours). That
// mesh is cut by the table's constant-z planes and each cut is read along the table's rays.

/** A closed quad mesh: 3 numbers per vertex, 4 vertex indices per face. */
export interface QuadMesh {
  v: Float64Array
  f: Int32Array
}

/** One Catmull-Clark step (closed quad mesh in, closed quad mesh with 4x the faces out). */
export function ccStep(m: QuadMesh): QuadMesh {
  const V = m.v
  const F = m.f
  const nv = V.length / 3
  const nf = F.length / 4
  const edgeOf = new Map<number, number>()
  const eV: number[] = []
  const eF: number[] = []
  const fE = new Int32Array(nf * 4)
  for (let f = 0; f < nf; f++) {
    for (let k = 0; k < 4; k++) {
      const a = F[f * 4 + k]
      const b = F[f * 4 + ((k + 1) & 3)]
      const key = a < b ? a * nv + b : b * nv + a
      let e = edgeOf.get(key)
      if (e === undefined) {
        e = eV.length / 2
        edgeOf.set(key, e)
        eV.push(a, b)
        eF.push(f, f)
      } else eF[e * 2 + 1] = f
      fE[f * 4 + k] = e
    }
  }
  const ne = eV.length / 2
  const out = new Float64Array((nv + ne + nf) * 3)
  const fo = (nv + ne) * 3
  for (let f = 0; f < nf; f++) {
    for (let c = 0; c < 3; c++) {
      out[fo + f * 3 + c] = 0.25 * (V[F[f * 4] * 3 + c] + V[F[f * 4 + 1] * 3 + c] + V[F[f * 4 + 2] * 3 + c] + V[F[f * 4 + 3] * 3 + c])
    }
  }
  const eo = nv * 3
  for (let e = 0; e < ne; e++) {
    const a = eV[e * 2]
    const b = eV[e * 2 + 1]
    const f0 = eF[e * 2]
    const f1 = eF[e * 2 + 1]
    for (let c = 0; c < 3; c++) out[eo + e * 3 + c] = 0.25 * (V[a * 3 + c] + V[b * 3 + c] + out[fo + f0 * 3 + c] + out[fo + f1 * 3 + c])
  }
  // Vertex points: (Q + 2R + (n - 3) v) / n, Q = mean of the face points around v, R = mean of
  // the edge midpoints around v.
  const Q = new Float64Array(nv * 3)
  const R = new Float64Array(nv * 3)
  const nF = new Int32Array(nv)
  const nE = new Int32Array(nv)
  for (let f = 0; f < nf; f++) {
    for (let k = 0; k < 4; k++) {
      const v = F[f * 4 + k]
      nF[v]++
      for (let c = 0; c < 3; c++) Q[v * 3 + c] += out[fo + f * 3 + c]
    }
  }
  for (let e = 0; e < ne; e++) {
    const a = eV[e * 2]
    const b = eV[e * 2 + 1]
    nE[a]++
    nE[b]++
    for (let c = 0; c < 3; c++) {
      const mid = 0.5 * (V[a * 3 + c] + V[b * 3 + c])
      R[a * 3 + c] += mid
      R[b * 3 + c] += mid
    }
  }
  for (let v = 0; v < nv; v++) {
    const n = nE[v]
    for (let c = 0; c < 3; c++) out[v * 3 + c] = (Q[v * 3 + c] / nF[v] + (2 * R[v * 3 + c]) / n + (n - 3) * V[v * 3 + c]) / n
  }
  const nfo = new Int32Array(nf * 16)
  for (let f = 0; f < nf; f++) {
    const fp = nv + ne + f
    for (let k = 0; k < 4; k++) {
      const o = f * 16 + k * 4
      nfo[o] = F[f * 4 + k]
      nfo[o + 1] = nv + fE[f * 4 + k]
      nfo[o + 2] = fp
      nfo[o + 3] = nv + fE[f * 4 + ((k + 3) & 3)]
    }
  }
  return { v: out, f: nfo }
}

/** The limit positions of a closed quad mesh's vertices: (n² v + 4 Σ edge + Σ diagonal) / (n (n + 5)). */
export function limitPositions(m: QuadMesh): Float64Array {
  const V = m.v
  const F = m.f
  const nv = V.length / 3
  const E = new Float64Array(nv * 3)
  const D = new Float64Array(nv * 3)
  const n = new Int32Array(nv)
  for (let f = 0; f < F.length / 4; f++) {
    for (let k = 0; k < 4; k++) {
      const v = F[f * 4 + k]
      const a = F[f * 4 + ((k + 1) & 3)]
      const d = F[f * 4 + ((k + 2) & 3)]
      const b = F[f * 4 + ((k + 3) & 3)]
      n[v]++
      for (let c = 0; c < 3; c++) {
        E[v * 3 + c] += V[a * 3 + c] + V[b * 3 + c]
        D[v * 3 + c] += V[d * 3 + c]
      }
    }
  }
  const out = new Float64Array(nv * 3)
  for (let v = 0; v < nv; v++) {
    const k = n[v]
    // Each edge neighbour is seen from both faces beside the edge: 4 Σ edge = 2 E.
    for (let c = 0; c < 3; c++) out[v * 3 + c] = (k * k * V[v * 3 + c] + 2 * E[v * 3 + c] + D[v * 3 + c]) / (k * (k + 5))
  }
  return out
}

/** The cage's smooth surface as a dense mesh on the limit surface. */
export function smoothMesh(cage: QuadMesh, levels: number): QuadMesh {
  let m = cage
  for (let i = 0; i < levels; i++) m = ccStep(m)
  const v = limitPositions(m)
  // Points on the mirror plane: exactly on it (sums of mirrored pairs leave round-off).
  for (let i = 0; i < v.length; i += 3) if (Math.abs(v[i]) < 1e-7) v[i] = 0
  return { v, f: m.f }
}

/**
 * Slice tables (see `TableSurface`) of a mirror-symmetric closed mesh whose constant-z cuts are
 * star-shaped around their centres: NW slices from the front pole to the back pole (cosine
 * spacing, as the tables expect), NT rays over theta in [0, PI] on the right half (x >= 0).
 * Within `tipDepth` mm of a pole the cuts are too small for the mesh, so they follow the shape
 * of the cut at tipDepth, shrunk as a rounded tip shrinks (radius ~ sqrt(depth)).
 */
export function sliceTables(m: QuadMesh, NW: number, NT: number, tipDepth: number): HeadTables {
  const V = m.v
  const F = m.f
  const nv = V.length / 3
  let iF = 0
  let iB = 0
  for (let i = 1; i < nv; i++) {
    if (V[i * 3 + 2] > V[iF * 3 + 2]) iF = i
    if (V[i * 3 + 2] < V[iB * 3 + 2]) iB = i
  }
  const zFront = V[iF * 3 + 2]
  const zBack = V[iB * 3 + 2]
  const yFront = V[iF * 3 + 1]
  const yBack = V[iB * 3 + 1]
  const span = zFront - zBack
  const zs = new Float64Array(NW)
  for (let i = 0; i < NW; i++) zs[i] = zFront - span * 0.5 * (1 - Math.cos((Math.PI * i) / (NW - 1)))
  const sliceOf = (z: number) => (Math.acos(Math.max(-1, Math.min(1, 1 - (2 * (zFront - z)) / span))) / Math.PI) * (NW - 1)

  // Cut every triangle with the planes it spans; keep the parts at x >= 0.
  const segs: number[][] = []
  for (let i = 0; i < NW; i++) segs.push([])
  const tri = (a: number, b: number, c: number) => {
    const za = V[a * 3 + 2]
    const zb = V[b * 3 + 2]
    const zc = V[c * 3 + 2]
    const zmin = Math.min(za, zb, zc)
    const zmax = Math.max(za, zb, zc)
    const i0 = Math.max(1, Math.floor(sliceOf(zmax)))
    const i1 = Math.min(NW - 2, Math.ceil(sliceOf(zmin)))
    for (let i = i0; i <= i1; i++) {
      const z = zs[i]
      if (z < zmin || z > zmax) continue
      const pts: number[] = []
      const edge = (p: number, q: number, zp: number, zq: number) => {
        if (zp > z === zq > z) return
        const t = (zp - z) / (zp - zq)
        pts.push(V[p * 3] + t * (V[q * 3] - V[p * 3]), V[p * 3 + 1] + t * (V[q * 3 + 1] - V[p * 3 + 1]))
      }
      edge(a, b, za, zb)
      edge(b, c, zb, zc)
      edge(c, a, zc, za)
      if (pts.length !== 4) continue
      let [x0, y0, x1, y1] = pts
      if (x0 < 0 && x1 < 0) continue
      if (x0 < 0 || x1 < 0) {
        const t = x0 / (x0 - x1)
        const yc = y0 + t * (y1 - y0)
        if (x0 < 0) {
          x0 = 0
          y0 = yc
        } else {
          x1 = 0
          y1 = yc
        }
      }
      segs[i].push(x0, y0, x1, y1)
    }
  }
  for (let f = 0; f < F.length / 4; f++) {
    const a = F[f * 4]
    const b = F[f * 4 + 1]
    const c = F[f * 4 + 2]
    const d = F[f * 4 + 3]
    tri(a, b, c)
    tri(a, c, d)
  }

  const rT = new Float64Array(NW * NT)
  const cyT = new Float64Array(NW)
  const gwT = new Float64Array(NW)
  const ghT = new Float64Array(NW)
  const ok = new Uint8Array(NW)
  const r = new Float64Array(NT)
  for (let i = 1; i < NW - 1; i++) {
    const s = segs[i]
    // Top and bottom on the centre line (x = 0: the clipped ends), the centre between them.
    let top = -Infinity
    let bot = Infinity
    for (let k = 0; k < s.length; k += 4) {
      if (s[k] === 0) {
        top = Math.max(top, s[k + 1])
        bot = Math.min(bot, s[k + 1])
      }
      if (s[k + 2] === 0) {
        top = Math.max(top, s[k + 3])
        bot = Math.min(bot, s[k + 3])
      }
    }
    if (!(top > bot)) continue
    const cy = (top + bot) / 2
    const gh = Math.max(0.5, (top - bot) / 2)
    let gx = -Infinity
    for (let k = 0; k < s.length; k += 4) {
      const ya = s[k + 1] - cy
      const yb = s[k + 3] - cy
      if (ya >= 0 === yb >= 0) continue
      gx = Math.max(gx, s[k] + (ya / (ya - yb)) * (s[k + 2] - s[k]))
    }
    const gw = gx > 0.5 ? gx : gh
    r.fill(-1)
    r[0] = top - cy
    r[NT - 1] = cy - bot
    const step = Math.PI / (NT - 1)
    for (let k = 0; k < s.length; k += 4) {
      const ax = s[k]
      const ay = s[k + 1] - cy
      const bx = s[k + 2]
      const by = s[k + 3] - cy
      const pa = Math.atan2(Math.max(0, ax) / gw, ay / gh)
      const pb = Math.atan2(Math.max(0, bx) / gw, by / gh)
      const j0 = Math.max(1, Math.ceil(Math.min(pa, pb) / step))
      const j1 = Math.min(NT - 2, Math.floor(Math.max(pa, pb) / step))
      const ex = bx - ax
      const ey = by - ay
      for (let j = j0; j <= j1; j++) {
        const th = j * step
        let dx = gw * Math.sin(th)
        let dy = gh * Math.cos(th)
        const l = Math.hypot(dx, dy)
        dx /= l
        dy /= l
        const den = dx * ey - dy * ex
        if (Math.abs(den) < 1e-12) continue
        const t = (ax * ey - ay * ex) / den
        if (t > r[j]) r[j] = t
      }
    }
    // Rays without a crossing (none on a closed cut; guard) take their neighbours' radius.
    for (let j = 1; j < NT - 1; j++) {
      if (r[j] >= 0) continue
      const a = j - 1
      let b = j + 1
      while (b < NT - 1 && r[b] < 0) b++
      const t = (j - a) / (b - a)
      r[j] = Math.max(0, r[a] + t * (r[b] - r[a]))
    }
    rT.set(r, i * NT)
    cyT[i] = cy
    gwT[i] = gw
    ghT[i] = gh
    ok[i] = 1
  }
  // Slices without a centre line crossing (none expected) copy their neighbour.
  for (let i = 1; i < NW - 1; i++) {
    if (ok[i]) continue
    const n = ok[i - 1] ? i - 1 : i + 1
    cyT[i] = cyT[n]
    gwT[i] = gwT[n]
    ghT[i] = ghT[n]
    rT.copyWithin(i * NT, n * NT, n * NT + NT)
  }
  // Rounded tips at both poles.
  const tip = (from: number, dir: 1 | -1, zPole: number, yPole: number) => {
    let k = from
    while (k > 0 && k < NW - 1 && Math.abs(zPole - zs[k]) < tipDepth) k += dir
    const dk = Math.abs(zPole - zs[k])
    for (let i = from; i !== k; i += dir) {
      const s = Math.abs(zPole - zs[i]) / dk
      const q = Math.sqrt(s)
      for (let j = 0; j < NT; j++) rT[i * NT + j] = rT[k * NT + j] * q
      cyT[i] = yPole + (cyT[k] - yPole) * s
      gwT[i] = Math.max(0.1, gwT[k] * q)
      ghT[i] = Math.max(0.1, ghT[k] * q)
    }
  }
  tip(1, 1, zFront, yFront)
  tip(NW - 2, -1, zBack, yBack)
  for (const [i, n] of [
    [0, 1],
    [NW - 1, NW - 2],
  ]) {
    cyT[i] = cyT[n]
    gwT[i] = gwT[n]
    ghT[i] = ghT[n]
    for (let j = 0; j < NT; j++) rT[i * NT + j] = 0
  }
  return { zFront, zBack, rT, cyT, gwT, ghT }
}
