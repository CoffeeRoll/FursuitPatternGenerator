import type { MeshArrays } from './headGeometry'
import type { Vec3 } from '../geometry/vec'

/**
 * The open edges of a mesh (edges of one triangle only, with vertices at the same place, within
 * `weld` mm, taken as one), chained into polylines; each point is lifted `lift` mm along its normal.
 * For a part that is its own piece of fur (an ear zone, the hair puff, a cheek fluff patch) this is
 * its outline: where it is sewn to the pieces around it.
 */
export function meshOutline(mesh: MeshArrays, lift = 0, weld = 0.01): Vec3[][] {
  const P = mesh.positions
  const N = mesh.normals
  const n = P.length / 3
  const ids = new Int32Array(n)
  const byPlace = new Map<string, number>()
  const first: number[] = []
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P[3 * i] / weld)},${Math.round(P[3 * i + 1] / weld)},${Math.round(P[3 * i + 2] / weld)}`
    let id = byPlace.get(k)
    if (id === undefined) {
      id = first.length
      byPlace.set(k, id)
      first.push(i)
    }
    ids[i] = id
  }
  const M = first.length
  const ek = (x: number, y: number) => (x < y ? x * M + y : y * M + x)
  const count = new Map<number, number>()
  const I = mesh.indices
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = ids[I[t]]
    const b = ids[I[t + 1]]
    const c = ids[I[t + 2]]
    if (a === b || b === c || a === c) continue
    for (const [x, y] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      const k = ek(x, y)
      count.set(k, (count.get(k) ?? 0) + 1)
    }
  }
  const adj = new Map<number, number[]>()
  const link = (x: number, y: number) => {
    const l = adj.get(x)
    if (l) l.push(y)
    else adj.set(x, [y])
  }
  for (const [k, c] of count) {
    if (c !== 1) continue
    const x = Math.floor(k / M)
    const y = k % M
    link(x, y)
    link(y, x)
  }
  const used = new Set<number>()
  const chains: number[][] = []
  const walk = (start: number) => {
    for (const nb of adj.get(start)!) {
      if (used.has(ek(start, nb))) continue
      used.add(ek(start, nb))
      const chain = [start, nb]
      let cur = nb
      for (;;) {
        const next = adj.get(cur)!.find((z) => !used.has(ek(cur, z)))
        if (next === undefined) break
        used.add(ek(cur, next))
        chain.push(next)
        cur = next
      }
      chains.push(chain)
    }
  }
  // Open chains from their ends first, then the closed loops.
  for (const [v, nb] of adj) if (nb.length !== 2) walk(v)
  for (const v of adj.keys()) walk(v)
  return chains.map((chain) =>
    chain.map((id) => {
      const i = first[id]
      return [P[3 * i] + N[3 * i] * lift, P[3 * i + 1] + N[3 * i + 1] * lift, P[3 * i + 2] + N[3 * i + 2] * lift] as Vec3
    }),
  )
}
