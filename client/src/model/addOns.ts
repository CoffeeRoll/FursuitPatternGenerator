import { detailField, hasDetails, type Details } from './details'
import type { HeadBase } from './headBase'

// Add-ons: the pieces of material that details added on top of the base (Details › Added on
// top) make. Each patch of added material is one add-on: its outline on the base (where it is
// glued), contour lines of its height (to cut it in layers or carve it), and whether it is one
// piece across the middle of the head or one of a mirrored pair.

type UV = [number, number]

/** The grid the added material's height is sampled on: round the head (wrapping) and along it. */
const NU = 360
const NV = 300
/** Material thinner than this (mm) is the feathered edge: an add-on's outline runs here. */
export const ADD_ON_EDGE = 0.5
/** Patches smaller than this many grid nodes (a few mm across) are dust, not add-ons. */
const MIN_NODES = 10

export interface AddOn {
  id: string
  name: string
  /** One of a mirrored pair (the left one is described), or a single piece across the middle of the head. */
  pair: boolean
  /**
   * Its outline on the base as closed (u, v) rings: the outer one first (counter-clockwise), then
   * any holes. A piece across the back centre line has u running past PI, so its rings stay whole.
   */
  outline: UV[][]
  /** Closed contour lines of its height, every `step` mm above the base. */
  contours: { height: number; lines: UV[][] }[]
  step: number
  /** Its greatest height (mm). */
  height: number
}

export interface AddOns {
  addOns: AddOn[]
  /** Patches that could not be made into an add-on, in words for the pattern's warnings. */
  warnings: string[]
}

/** The closed contour lines of a grid of values at a level, in grid coordinates (x along i, y along j). */
function contourLoops(val: (i: number, j: number) => number, i0: number, i1: number, j0: number, j1: number, level: number): UV[][] {
  const points = new Map<string, UV>()
  const segs: [string, string][] = []
  const cross = (a: number, b: number) => (level - a) / (b - a)
  for (let j = j0; j < j1; j++) {
    for (let i = i0; i < i1; i++) {
      const tl = val(i, j)
      const tr = val(i + 1, j)
      const br = val(i + 1, j + 1)
      const bl = val(i, j + 1)
      const code = (tl > level ? 8 : 0) | (tr > level ? 4 : 0) | (br > level ? 2 : 0) | (bl > level ? 1 : 0)
      if (code === 0 || code === 15) continue
      const top = () => {
        const k = `h${i},${j}`
        if (!points.has(k)) points.set(k, [i + cross(tl, tr), j])
        return k
      }
      const bottom = () => {
        const k = `h${i},${j + 1}`
        if (!points.has(k)) points.set(k, [i + cross(bl, br), j + 1])
        return k
      }
      const left = () => {
        const k = `v${i},${j}`
        if (!points.has(k)) points.set(k, [i, j + cross(tl, bl)])
        return k
      }
      const right = () => {
        const k = `v${i + 1},${j}`
        if (!points.has(k)) points.set(k, [i + 1, j + cross(tr, br)])
        return k
      }
      const mid = (tl + tr + br + bl) / 4 > level
      switch (code) {
        case 1:
        case 14:
          segs.push([left(), bottom()])
          break
        case 2:
        case 13:
          segs.push([bottom(), right()])
          break
        case 3:
        case 12:
          segs.push([left(), right()])
          break
        case 4:
        case 11:
          segs.push([top(), right()])
          break
        case 6:
        case 9:
          segs.push([top(), bottom()])
          break
        case 7:
        case 8:
          segs.push([top(), left()])
          break
        case 5:
          // Opposite corners inside: joined through the middle of the cell, or apart.
          if (mid) segs.push([top(), left()], [bottom(), right()])
          else segs.push([top(), right()], [left(), bottom()])
          break
        case 10:
          if (mid) segs.push([top(), right()], [left(), bottom()])
          else segs.push([top(), left()], [bottom(), right()])
          break
      }
    }
  }
  const at = new Map<string, number[]>()
  segs.forEach(([a, b], k) => {
    for (const key of [a, b]) {
      const list = at.get(key)
      if (list) list.push(k)
      else at.set(key, [k])
    }
  })
  const used = new Uint8Array(segs.length)
  const loops: UV[][] = []
  for (let s = 0; s < segs.length; s++) {
    if (used[s]) continue
    used[s] = 1
    const start = segs[s][0]
    let key = segs[s][1]
    const loop: UV[] = [points.get(start)!]
    let closed = false
    for (let guard = 0; guard < segs.length + 2; guard++) {
      if (key === start) {
        closed = true
        break
      }
      loop.push(points.get(key)!)
      const next = at.get(key)?.find((k) => !used[k])
      if (next === undefined) break
      used[next] = 1
      key = segs[next][0] === key ? segs[next][1] : segs[next][0]
    }
    if (closed && loop.length >= 4) loops.push(loop)
  }
  return loops
}

const ringArea = (r: UV[]) => {
  let a = 0
  for (let k = 0; k < r.length; k++) {
    const [x1, y1] = r[k]
    const [x2, y2] = r[(k + 1) % r.length]
    a += x1 * y2 - x2 * y1
  }
  return a / 2
}

/** The add-ons of a design's details on a head (a base with `plainAt`): one per patch of added material. */
/** Points of a contour closer together than this (in grid cells) count as one. */
const NEAR = 0.35

export function buildAddOns(model: HeadBase, details: Details | undefined): AddOns {
  const out: AddOns = { addOns: [], warnings: [] }
  if (!model.plainAt || !hasDetails(details, 'added')) return out
  const plain = { at: (u: number, v: number) => model.plainAt!(u, v) }
  const field = detailField(plain, details, 'added')
  if (!field) return out
  const uOf = (i: number) => -Math.PI + (2 * Math.PI * i) / NU
  const H = new Float32Array(NU * (NV + 1))
  for (let j = 0; j <= NV; j++) {
    const v = j / NV
    for (let i = 0; i < NU; i++) {
      const u = uOf(i)
      H[j * NU + i] = field(plain.at(u, v), u, v)
    }
  }
  // Patches: connected nodes above the edge height, round the head.
  const label = new Int32Array(H.length).fill(-1)
  const patches: { nodes: number[]; sumI: number }[] = []
  for (let n = 0; n < H.length; n++) {
    if (H[n] <= ADD_ON_EDGE || label[n] >= 0) continue
    const id = patches.length
    const nodes: number[] = []
    const stack = [n]
    label[n] = id
    let sumI = 0
    while (stack.length) {
      const k = stack.pop()!
      nodes.push(k)
      const i = k % NU
      const j = (k - i) / NU
      sumI += i
      const near = [j * NU + ((i + 1) % NU), j * NU + ((i + NU - 1) % NU)]
      if (j > 0) near.push(k - NU)
      if (j < NV) near.push(k + NU)
      for (const m of near) {
        if (H[m] > ADD_ON_EDGE && label[m] < 0) {
          label[m] = id
          stack.push(m)
        }
      }
    }
    patches.push({ nodes, sumI })
  }
  // The shapes each patch comes from, for its name.
  const named = new Map<number, string[]>()
  for (const s of details!.shapes) {
    if (s.layer !== 'added' || s.height <= ADD_ON_EDGE) continue
    const j = Math.round(Math.min(1, Math.max(0, s.v)) * NV)
    for (const u of [s.u, -s.u]) {
      const i = ((Math.round(((u + Math.PI) / (2 * Math.PI)) * NU) % NU) + NU) % NU
      const id = label[j * NU + i]
      if (id < 0) continue
      const list = named.get(id) ?? []
      if (!list.includes(s.name)) list.push(s.name)
      named.set(id, list)
    }
  }
  let count = 0
  patches.forEach((patch, id) => {
    if (patch.nodes.length < MIN_NODES) return
    const cols = new Uint8Array(NU)
    let jmin = NV
    let jmax = 0
    let height = 0
    for (const k of patch.nodes) {
      const i = k % NU
      const j = (k - i) / NU
      cols[i] = 1
      if (j < jmin) jmin = j
      if (j > jmax) jmax = j
      if (H[k] > height) height = H[k]
    }
    // The top centre line is column NU / 2 (u = 0) and the back and bottom one column 0 (u = ±PI).
    const acrossTop = cols[NU / 2] === 1
    const acrossBack = cols[0] === 1
    const pair = !acrossTop && !acrossBack
    // A mirrored pair is described by its left piece (u > 0).
    if (pair && patch.sumI / patch.nodes.length < NU / 2) return
    const names = named.get(id)
    const name = names?.length === 1 ? names[0] : names?.length === 2 ? `${names[0]} + ${names[1]}` : `Add-on ${count + 1}`
    if (jmin <= 1 || jmax >= NV - 1) {
      out.warnings.push(`${name} covers the tip of the nose or the back of the head: it has no cutting template or printable part (shape it by hand)`)
      return
    }
    // A piece across the back centre line is unrolled from an empty column, so its outline stays whole.
    let from = 0
    if (acrossBack) {
      from = -1
      for (let d = 0; d < NU / 2 && from < 0; d++) {
        if (!cols[NU / 2 + d]) from = NU / 2 + d
        else if (!cols[NU / 2 - d]) from = NU / 2 - d
      }
      if (from < 0) {
        out.warnings.push(`${name} runs all the way round the head: it has no cutting template or printable part (build it in sections)`)
        return
      }
    }
    // Unrolled columns: from `from` upwards, past NU for a piece across the back.
    const unrolled = (i: number) => (i >= from ? i : i + NU)
    let imin = Infinity
    let imax = -Infinity
    for (let i = 0; i < NU; i++) {
      if (!cols[i]) continue
      imin = Math.min(imin, unrolled(i))
      imax = Math.max(imax, unrolled(i))
    }
    const val = (i: number, j: number) => {
      if (j < 0 || j > NV) return 0
      const n = j * NU + (((i % NU) + NU) % NU)
      // The patch's own nodes, and the thin material round it (in no patch) at its real height, so
      // that the outline is found between the two; another patch's nodes count as bare.
      return label[n] === id || label[n] < 0 ? H[n] : 0
    }
    // A loop that passes close by a node has two points almost on top of each other there: one
    // of them goes (they make slivers when the outline is meshed).
    const tidy = (loop: UV[]) => {
      const kept: UV[] = []
      for (const p of loop) {
        const q = kept[kept.length - 1]
        if (!q || Math.abs(p[0] - q[0]) + Math.abs(p[1] - q[1]) > NEAR) kept.push(p)
      }
      while (kept.length > 3 && Math.abs(kept[0][0] - kept[kept.length - 1][0]) + Math.abs(kept[0][1] - kept[kept.length - 1][1]) <= NEAR) kept.pop()
      return kept
    }
    const toUV = (loops: UV[][]) =>
      loops
        .map(tidy)
        .filter((loop) => loop.length >= 4)
        .map((loop) => loop.map(([x, y]) => [uOf(x), y / NV] as UV))
    const loopsAt = (level: number) => toUV(contourLoops(val, imin - 1, imax + 1, jmin - 1, jmax + 1, level))
    const rings = loopsAt(ADD_ON_EDGE).sort((a, b) => Math.abs(ringArea(b)) - Math.abs(ringArea(a)))
    if (!rings.length) return
    // The outer ring counter-clockwise, the holes clockwise, each closed.
    const outline = rings.map((r, k) => {
      const ccw = ringArea(r) > 0
      const ring = ccw === (k === 0) ? r : r.slice().reverse()
      return [...ring, ring[0]]
    })
    const step = height <= 12 ? 2 : height <= 30 ? 5 : 10
    const contours: AddOn['contours'] = []
    for (let h = step; h < height - 0.3; h += step) {
      const lines = loopsAt(h).map((r) => [...r, r[0]])
      if (lines.length) contours.push({ height: h, lines })
    }
    count++
    out.addOns.push({ id: `addon${count}`, name, pair, outline, contours, step, height: Math.round(height * 10) / 10 })
  })
  return out
}
