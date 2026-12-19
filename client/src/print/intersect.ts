/**
 * Self-intersection checks for printed shells: how many pairs of triangles that share no vertex
 * cross each other, and how many triangles face against a field of outward directions. Used to
 * check that a smoothed shell is no worse than the same shell built without smoothing.
 */

/**
 * Pairs of triangles (sharing no vertex) that cross each other; `onPair` is called with each pair's
 * triangle numbers. Coplanar overlaps are not counted.
 */
export function selfIntersections(positions: ArrayLike<number>, indices: ArrayLike<number>, onPair?: (s: number, t: number) => void): number {
  const nt = Math.floor(indices.length / 3)
  if (nt < 2) return 0
  const P = positions
  const box = new Float64Array(6 * nt)
  const pl = new Float64Array(4 * nt)
  let lo0 = Infinity,
    lo1 = Infinity,
    lo2 = Infinity,
    hi0 = -Infinity,
    hi1 = -Infinity,
    hi2 = -Infinity
  let edgeSum = 0
  for (let t = 0; t < nt; t++) {
    const a = 3 * indices[3 * t],
      b = 3 * indices[3 * t + 1],
      c = 3 * indices[3 * t + 2]
    for (let k = 0; k < 3; k++) {
      const x = P[a + k],
        y = P[b + k],
        z = P[c + k]
      box[6 * t + k] = Math.min(x, y, z)
      box[6 * t + 3 + k] = Math.max(x, y, z)
    }
    const ux = P[b] - P[a],
      uy = P[b + 1] - P[a + 1],
      uz = P[b + 2] - P[a + 2]
    const vx = P[c] - P[a],
      vy = P[c + 1] - P[a + 1],
      vz = P[c + 2] - P[a + 2]
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx
    pl[4 * t] = nx
    pl[4 * t + 1] = ny
    pl[4 * t + 2] = nz
    pl[4 * t + 3] = nx * P[a] + ny * P[a + 1] + nz * P[a + 2]
    edgeSum += Math.hypot(ux, uy, uz) + Math.hypot(vx, vy, vz)
    lo0 = Math.min(lo0, box[6 * t])
    lo1 = Math.min(lo1, box[6 * t + 1])
    lo2 = Math.min(lo2, box[6 * t + 2])
    hi0 = Math.max(hi0, box[6 * t + 3])
    hi1 = Math.max(hi1, box[6 * t + 4])
    hi2 = Math.max(hi2, box[6 * t + 5])
  }
  if (!(hi0 >= lo0 && hi1 >= lo1 && hi2 >= lo2)) return 0
  // a uniform grid with cells about 1.5 mean edge lengths wide (at most 256 cells a side)
  const span = Math.max(hi0 - lo0, hi1 - lo1, hi2 - lo2, 1e-9)
  const h = Math.max((1.5 * edgeSum) / (2 * nt), span / 256, 1e-9)
  const gx = Math.floor((hi0 - lo0) / h) + 1,
    gy = Math.floor((hi1 - lo1) / h) + 1
  const cellOf = (x: number, o: number) => Math.floor((x - o) / h)
  const keyOf = (ix: number, iy: number, iz: number) => ix + gx * (iy + gy * iz)
  // open-addressing table: cell key -> bucket
  let entries = 0
  for (let t = 0; t < nt; t++) {
    const b = 6 * t
    entries +=
      (cellOf(box[b + 3], lo0) - cellOf(box[b], lo0) + 1) *
      (cellOf(box[b + 4], lo1) - cellOf(box[b + 1], lo1) + 1) *
      (cellOf(box[b + 5], lo2) - cellOf(box[b + 2], lo2) + 1)
  }
  let size = 1024
  while (size < 2 * entries) size *= 2
  const slotKey = new Float64Array(size).fill(-1)
  const slotBucket = new Int32Array(size)
  const bucketKey: number[] = []
  const count: number[] = []
  const bucketFor = (key: number, insert: boolean): number => {
    let s = Math.imul(key | 0, 0x9e3779b1) >>> 0
    s &= size - 1
    for (;;) {
      if (slotKey[s] === key) return slotBucket[s]
      if (slotKey[s] === -1) {
        if (!insert) return -1
        slotKey[s] = key
        slotBucket[s] = bucketKey.length
        bucketKey.push(key)
        count.push(0)
        return slotBucket[s]
      }
      s = (s + 1) & (size - 1)
    }
  }
  const forCells = (t: number, f: (bucket: number) => void, insert: boolean) => {
    const b = 6 * t
    const x0 = cellOf(box[b], lo0),
      x1 = cellOf(box[b + 3], lo0)
    const y0 = cellOf(box[b + 1], lo1),
      y1 = cellOf(box[b + 4], lo1)
    const z0 = cellOf(box[b + 2], lo2),
      z1 = cellOf(box[b + 5], lo2)
    for (let iz = z0; iz <= z1; iz++) for (let iy = y0; iy <= y1; iy++) for (let ix = x0; ix <= x1; ix++) f(bucketFor(keyOf(ix, iy, iz), insert))
  }
  for (let t = 0; t < nt; t++) forCells(t, (bk) => count[bk]++, true)
  const nb = bucketKey.length
  const start = new Int32Array(nb + 1)
  for (let i = 0; i < nb; i++) start[i + 1] = start[i] + count[i]
  const fill = start.slice(0, nb)
  const items = new Int32Array(start[nb])
  for (let t = 0; t < nt; t++) forCells(t, (bk) => (items[fill[bk]++] = t), false)

  // segment p-q against triangle t: does it cross the triangle's interior?
  const segTri = (p: number, q: number, t: number): boolean => {
    const nx = pl[4 * t],
      ny = pl[4 * t + 1],
      nz = pl[4 * t + 2],
      d = pl[4 * t + 3]
    const sp = nx * P[p] + ny * P[p + 1] + nz * P[p + 2] - d
    const sq = nx * P[q] + ny * P[q + 1] + nz * P[q + 2] - d
    if ((sp > 0 && sq > 0) || (sp < 0 && sq < 0) || (sp === 0 && sq === 0)) return false
    const dx = P[q] - P[p],
      dy = P[q + 1] - P[p + 1],
      dz = P[q + 2] - P[p + 2]
    let pos = 0,
      neg = 0
    for (let e = 0; e < 3; e++) {
      const a = 3 * indices[3 * t + e],
        b = 3 * indices[3 * t + ((e + 1) % 3)]
      const ax = P[a] - P[p],
        ay = P[a + 1] - P[p + 1],
        az = P[a + 2] - P[p + 2]
      const bx = P[b] - P[p],
        by = P[b + 1] - P[p + 1],
        bz = P[b + 2] - P[p + 2]
      const s = dx * (ay * bz - az * by) + dy * (az * bx - ax * bz) + dz * (ax * by - ay * bx)
      if (s > 0) pos++
      else if (s < 0) neg++
    }
    return pos === 0 || neg === 0 ? pos + neg > 0 : false
  }
  const side = (t: number, u: number): boolean => {
    // are all of u's corners strictly on one side of t's plane?
    const nx = pl[4 * t],
      ny = pl[4 * t + 1],
      nz = pl[4 * t + 2],
      d = pl[4 * t + 3]
    let pos = 0,
      neg = 0
    for (let k = 0; k < 3; k++) {
      const v = 3 * indices[3 * u + k]
      const s = nx * P[v] + ny * P[v + 1] + nz * P[v + 2] - d
      if (s > 0) pos++
      else if (s < 0) neg++
    }
    return pos === 3 || neg === 3
  }
  const crosses = (s: number, t: number): boolean => {
    if (side(s, t) || side(t, s)) return false
    for (let e = 0; e < 3; e++) {
      if (segTri(3 * indices[3 * s + e], 3 * indices[3 * s + ((e + 1) % 3)], t)) return true
      if (segTri(3 * indices[3 * t + e], 3 * indices[3 * t + ((e + 1) % 3)], s)) return true
    }
    return false
  }

  let pairs = 0
  for (let bk = 0; bk < nb; bk++) {
    const key = bucketKey[bk]
    for (let i = start[bk]; i < start[bk + 1]; i++) {
      const s = items[i]
      const bs = 6 * s
      const s0 = indices[3 * s],
        s1 = indices[3 * s + 1],
        s2 = indices[3 * s + 2]
      for (let j = i + 1; j < start[bk + 1]; j++) {
        const t = items[j]
        const bt = 6 * t
        if (box[bs] > box[bt + 3] || box[bt] > box[bs + 3]) continue
        if (box[bs + 1] > box[bt + 4] || box[bt + 1] > box[bs + 4]) continue
        if (box[bs + 2] > box[bt + 5] || box[bt + 2] > box[bs + 5]) continue
        const t0 = indices[3 * t],
          t1 = indices[3 * t + 1],
          t2 = indices[3 * t + 2]
        if (s0 === t0 || s0 === t1 || s0 === t2 || s1 === t0 || s1 === t1 || s1 === t2 || s2 === t0 || s2 === t1 || s2 === t2) continue
        // count each pair once: in the cell holding the low corner of the two boxes' overlap
        const k = keyOf(
          cellOf(Math.max(box[bs], box[bt]), lo0),
          cellOf(Math.max(box[bs + 1], box[bt + 1]), lo1),
          cellOf(Math.max(box[bs + 2], box[bt + 2]), lo2),
        )
        if (k !== key) continue
        if (crosses(s, t)) {
          pairs++
          onPair?.(s, t)
        }
      }
    }
  }
  return pairs
}

/**
 * Triangles whose normal points against the outward directions given per vertex (the sum over the
 * triangle's corners), i.e. triangles turned inside out.
 */
export function inwardFacing(positions: ArrayLike<number>, indices: ArrayLike<number>, outward: ArrayLike<number>): number {
  let n = 0
  for (let t = 0; t < indices.length; t += 3) {
    const a = 3 * indices[t],
      b = 3 * indices[t + 1],
      c = 3 * indices[t + 2]
    const ux = positions[b] - positions[a],
      uy = positions[b + 1] - positions[a + 1],
      uz = positions[b + 2] - positions[a + 2]
    const vx = positions[c] - positions[a],
      vy = positions[c + 1] - positions[a + 1],
      vz = positions[c + 2] - positions[a + 2]
    const nx = uy * vz - uz * vy,
      ny = uz * vx - ux * vz,
      nz = ux * vy - uy * vx
    const ox = outward[a] + outward[b] + outward[c],
      oy = outward[a + 1] + outward[b + 1] + outward[c + 1],
      oz = outward[a + 2] + outward[b + 2] + outward[c + 2]
    if (nx * ox + ny * oy + nz * oz < 0) n++
  }
  return n
}
