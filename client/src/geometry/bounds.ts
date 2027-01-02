type V3 = [number, number, number]

/** The smallest box around some meshes' vertices (mm), or null when there are none. */
export function meshBounds(meshes: { positions: ArrayLike<number> }[]): { lo: V3; hi: V3 } | null {
  const lo: V3 = [Infinity, Infinity, Infinity]
  const hi: V3 = [-Infinity, -Infinity, -Infinity]
  for (const m of meshes) {
    const p = m.positions
    for (let i = 0; i + 2 < p.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = p[i + k]
        if (v < lo[k]) lo[k] = v
        if (v > hi[k]) hi[k] = v
      }
    }
  }
  return lo[0] <= hi[0] ? { lo, hi } : null
}
