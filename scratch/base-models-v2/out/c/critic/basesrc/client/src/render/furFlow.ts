/**
 * The fur nap from the pattern, as a grid over the head's (u, v) texture
 * layout: each cell holds the unit 3D direction the fur of the piece covering
 * it points to, or zeros where no fur piece is (eyes, nose, neck).
 */
export interface FlowField {
  width: number
  height: number
  /** xyz per cell, row by row; v grows with the row. */
  data: Float32Array
}

export const FLOW_WIDTH = 384
export const FLOW_HEIGHT = 192

/**
 * Rasterises PatternResult.flow triangles (u0 v0 u1 v1 u2 v2 tx ty tz, with
 * u = head angle in [-pi, pi] and v in [0, 1]) into a grid. Gaps along piece
 * edges are filled from their neighbours.
 */
export function rasterizeFlow(tris: Float32Array, width = FLOW_WIDTH, height = FLOW_HEIGHT, dilate = 6): FlowField {
  const data = new Float32Array(width * height * 3)
  const set = new Uint8Array(width * height)
  const X = (u: number) => ((u + Math.PI) / (2 * Math.PI)) * width
  const Y = (v: number) => v * height
  for (let t = 0; t + 8 < tris.length; t += 9) {
    const x0 = X(tris[t])
    const y0 = Y(tris[t + 1])
    const x1 = X(tris[t + 2])
    const y1 = Y(tris[t + 3])
    const x2 = X(tris[t + 4])
    const y2 = Y(tris[t + 5])
    const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)
    if (Math.abs(det) < 1e-12) continue
    const minX = Math.floor(Math.min(x0, x1, x2))
    const maxX = Math.ceil(Math.max(x0, x1, x2))
    const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2)))
    const maxY = Math.min(height - 1, Math.ceil(Math.max(y0, y1, y2)))
    for (let cy = minY; cy <= maxY; cy++) {
      const py = cy + 0.5
      for (let cx = minX; cx <= maxX; cx++) {
        const px = cx + 0.5
        const a = ((x1 - px) * (y2 - py) - (x2 - px) * (y1 - py)) / det
        const b = ((x2 - px) * (y0 - py) - (x0 - px) * (y2 - py)) / det
        const c = 1 - a - b
        if (a < -1e-6 || b < -1e-6 || c < -1e-6) continue
        const wx = ((cx % width) + width) % width
        const cell = cy * width + wx
        data[3 * cell] = tris[t + 6]
        data[3 * cell + 1] = tris[t + 7]
        data[3 * cell + 2] = tris[t + 8]
        set[cell] = 1
      }
    }
  }
  // Fill thin gaps between pieces (cells narrower than a triangle) from neighbours.
  for (let it = 0; it < dilate; it++) {
    const add: [number, number, number, number][] = []
    for (let cy = 0; cy < height; cy++) {
      for (let cx = 0; cx < width; cx++) {
        const cell = cy * width + cx
        if (set[cell]) continue
        let sx = 0
        let sy = 0
        let sz = 0
        let n = 0
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          const ny = cy + dy
          if (ny < 0 || ny >= height) continue
          const nb = ny * width + ((cx + dx + width) % width)
          if (!set[nb]) continue
          sx += data[3 * nb]
          sy += data[3 * nb + 1]
          sz += data[3 * nb + 2]
          n++
        }
        if (!n) continue
        const l = Math.hypot(sx, sy, sz)
        if (l > 1e-6) add.push([cell, sx / l, sy / l, sz / l])
      }
    }
    if (!add.length) break
    for (const [cell, x, y, z] of add) {
      data[3 * cell] = x
      data[3 * cell + 1] = y
      data[3 * cell + 2] = z
      set[cell] = 1
    }
  }
  return { width, height, data }
}

/**
 * Per-vertex nap for a mesh in the head texture layout (uv = ((u + pi) / 2pi, v)).
 * Vertices outside every fur piece get zeros.
 */
export function sampleFlow(field: FlowField, uvs: ArrayLike<number>): Float32Array {
  const n = uvs.length / 2
  const out = new Float32Array(n * 3)
  const { width, height, data } = field
  for (let i = 0; i < n; i++) {
    const cx = ((Math.floor(uvs[2 * i] * width) % width) + width) % width
    const cy = Math.min(height - 1, Math.max(0, Math.floor(uvs[2 * i + 1] * height)))
    const cell = cy * width + cx
    out[3 * i] = data[3 * cell]
    out[3 * i + 1] = data[3 * cell + 1]
    out[3 * i + 2] = data[3 * cell + 2]
  }
  return out
}
