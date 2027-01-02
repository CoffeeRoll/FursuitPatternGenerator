import type { Vec3 } from '../geometry/vec'
import { DETAIL_MAX, DETAIL_MIN, SCULPT_NU, SCULPT_NV, type DetailLayer, type PlainSurface, type SculptMap } from './details'

// The sculpting brushes: each stamp changes the heights of a sculpt map's nodes near a point of
// the head, the same on both sides of it.

export type BrushTool = 'raise' | 'carve' | 'smooth' | 'erase'

export interface Brush {
  tool: BrushTool
  /** Radius (mm). */
  size: number
  /** Height (mm) a stamp adds or takes at its middle. */
  strength: number
}

/** Where a sculpt map's nodes are on the plain head (x, y, z per node, row by row along v). */
export function sculptNodes(surface: PlainSurface): Float32Array {
  const out = new Float32Array(SCULPT_NU * SCULPT_NV * 3)
  for (let j = 0; j < SCULPT_NV; j++) {
    const v = j / (SCULPT_NV - 1)
    for (let i = 0; i < SCULPT_NU; i++) {
      const p = surface.at(-Math.PI + (2 * Math.PI * i) / SCULPT_NU, v)
      out.set(p, (j * SCULPT_NU + i) * 3)
    }
  }
  return out
}

/** The limits (tenths of a millimetre) of a layer's heights: added material only raises. */
export function layerLimits(layer: DetailLayer): [number, number] {
  return [(layer === 'added' ? 0 : DETAIL_MIN) * 10, DETAIL_MAX * 10]
}

/**
 * One stamp of a brush at a point of the plain head (and at its mirror image): a new map. Raise
 * and carve move the heights by the brush's strength at the middle, easing to nothing at its
 * edge; smooth evens each node out with its neighbours; erase takes the heights back towards the
 * plain head.
 */
export function stamp(map: SculptMap | undefined, nodes: Float32Array, at: Vec3, brush: Brush, layer: DetailLayer): SculptMap {
  const n = SCULPT_NU * SCULPT_NV
  const src = map && map.length === n ? map : new Array<number>(n).fill(0)
  const out = src.slice()
  const [lo, hi] = layerLimits(layer)
  const r2 = brush.size * brush.size
  for (let k = 0; k < n; k++) {
    const dy = nodes[k * 3 + 1] - at[1]
    const dz = nodes[k * 3 + 2] - at[2]
    const yz = dy * dy + dz * dz
    if (yz >= r2) continue
    // The nearer of the point and its mirror image, so a stamp on the middle line counts once.
    const dx = Math.min(Math.abs(nodes[k * 3] - at[0]), Math.abs(nodes[k * 3] + at[0]))
    const d2 = yz + dx * dx
    if (d2 >= r2) continue
    const w = (1 - d2 / r2) ** 2
    let h = src[k]
    if (brush.tool === 'raise') h += brush.strength * 10 * w
    else if (brush.tool === 'carve') h -= brush.strength * 10 * w
    else if (brush.tool === 'erase') h *= 1 - 0.6 * w
    else {
      const i = k % SCULPT_NU
      const j = (k - i) / SCULPT_NU
      const row = j * SCULPT_NU
      const left = src[row + ((i + SCULPT_NU - 1) % SCULPT_NU)]
      const right = src[row + ((i + 1) % SCULPT_NU)]
      const up = j > 0 ? src[k - SCULPT_NU] : h
      const down = j < SCULPT_NV - 1 ? src[k + SCULPT_NU] : h
      h += 0.7 * w * ((left + right + up + down) / 4 - h)
    }
    out[k] = Math.round(Math.min(hi, Math.max(lo, h)))
  }
  // The nodes of the first and last rows are one point each (the two poles): one height.
  for (const row of [0, (SCULPT_NV - 1) * SCULPT_NU]) {
    let sum = 0
    for (let i = 0; i < SCULPT_NU; i++) sum += out[row + i]
    const mean = Math.round(sum / SCULPT_NU)
    for (let i = 0; i < SCULPT_NU; i++) out[row + i] = mean
  }
  return out
}
