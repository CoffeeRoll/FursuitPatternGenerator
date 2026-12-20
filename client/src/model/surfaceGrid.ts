import { clamp, cross, normalize, type Vec3 } from '../geometry/vec'
import type { HeadModel } from './headModel'

/** Nodes along the head, spaced as the head's own slices are (closer near the back and the front, where the slices
 * close: about 1.4 mm apart over the middle of a head and much closer at its ends), and the spacing round a slice in
 * radians (about 1.2 mm on the scalp). */
const NZ = 440
const HT = 0.015
/** Nodes per tile along z and round the slice; a tile is sampled the first time a query needs it. */
const TZ = 8
const TT = 16

/**
 * The head's final surface (`HeadModel.point`, features and eye beds included) sampled on a grid in (z, theta) and read
 * back by bicubic (Catmull-Rom) interpolation together with its derivatives. A lock solve asks for the head under a
 * point thousands of times and a global hair slider (Messiness, Length, Lift) re-solves every lock, so the surface is
 * sampled once per head (a tile at a time, where a query first needs it) instead of eight times per query. The result
 * depends on the head alone, never on which queries came first, and stays within a few thousandths of a millimetre of
 * the surface.
 */
export class SurfaceGrid {
  private readonly nz = NZ
  private readonly nt: number
  private readonly ht: number
  private readonly zBack: number
  private readonly zFront: number
  private readonly tilesT: number
  private readonly p: Float32Array
  private readonly filled: Uint8Array
  private readonly model: HeadModel

  constructor(model: HeadModel) {
    this.model = model
    this.zBack = model.zBack
    this.zFront = model.zFront
    this.nt = Math.round((2 * Math.PI) / HT)
    this.ht = (2 * Math.PI) / this.nt
    this.tilesT = Math.ceil(this.nt / TT)
    this.p = new Float32Array(this.nz * this.nt * 3)
    this.filled = new Uint8Array(Math.ceil(this.nz / TZ) * this.tilesT)
  }

  private fill(tile: number): void {
    const i0 = Math.floor(tile / this.tilesT) * TZ
    const j0 = (tile % this.tilesT) * TT
    for (let i = i0; i < Math.min(i0 + TZ, this.nz); i++) {
      const z = this.zOf(i / (this.nz - 1))
      for (let j = j0; j < Math.min(j0 + TT, this.nt); j++) {
        const q = this.model.point(z, j * this.ht)
        const o = (i * this.nt + j) * 3
        this.p[o] = q[0]
        this.p[o + 1] = q[1]
        this.p[o + 2] = q[2]
      }
    }
    this.filled[tile] = 1
  }

  /** The head's slice spacing: w runs from 0 at the front to 1 at the back (as `HeadModel` lays out its slices). */
  private zOf(w: number): number {
    return this.zFront - (this.zFront - this.zBack) * 0.5 * (1 - Math.cos(Math.PI * w))
  }

  /** Offset of node (i, j) in the samples (i held to the grid, j round the slice), sampling its tile if needed. */
  private node(i: number, j: number): number {
    i = i < 0 ? 0 : i >= this.nz ? this.nz - 1 : i
    j %= this.nt
    if (j < 0) j += this.nt
    const tile = Math.floor(i / TZ) * this.tilesT + Math.floor(j / TT)
    if (!this.filled[tile]) this.fill(tile)
    return (i * this.nt + j) * 3
  }

  /** The surface point at (z, theta) and its derivatives along z (per mm) and theta (per radian), into `out`: nine
   * numbers, point then d/dz then d/dtheta. */
  eval(z: number, theta: number, out: Float64Array): void {
    const span = this.zFront - this.zBack
    const c = clamp(1 - (2 * (this.zFront - z)) / span, -1, 1)
    const fz = (Math.acos(c) / Math.PI) * (this.nz - 1)
    // dw/dz, held finite at the very ends (where the slices close and the surface turns square to the axis)
    const dwdz = (-2 * (this.nz - 1)) / (span * Math.PI * Math.max(Math.sqrt(1 - c * c), 0.02))
    const ft = theta / this.ht
    const i1 = Math.floor(fz)
    const j1 = Math.floor(ft)
    const wz = weights(fz - i1, WZ)
    const wt = weights(ft - j1, WT)
    out.fill(0)
    const P = this.p
    for (let a = 0; a < 4; a++) {
      const za = wz[a]
      const dza = wz[a + 4] * dwdz
      for (let b = 0; b < 4; b++) {
        const o = this.node(i1 - 1 + a, j1 - 1 + b)
        const w = za * wt[b]
        const wdz = dza * wt[b]
        const wdt = (za * wt[b + 4]) / this.ht
        for (let c = 0; c < 3; c++) {
          const v = P[o + c]
          out[c] += w * v
          out[3 + c] += wdz * v
          out[6 + c] += wdt * v
        }
      }
    }
  }
}

const WZ = new Float64Array(8)
const WT = new Float64Array(8)

/** Catmull-Rom weights of the four nodes round t (0..1 between the middle two), then their derivatives, into `w`. */
function weights(t: number, w: Float64Array): Float64Array {
  const t2 = t * t
  const t3 = t2 * t
  w[0] = (-t3 + 2 * t2 - t) / 2
  w[1] = (3 * t3 - 5 * t2 + 2) / 2
  w[2] = (-3 * t3 + 4 * t2 + t) / 2
  w[3] = (t3 - t2) / 2
  w[4] = (-3 * t2 + 4 * t - 1) / 2
  w[5] = (9 * t2 - 10 * t) / 2
  w[6] = (-9 * t2 + 8 * t + 1) / 2
  w[7] = (3 * t2 - 2 * t) / 2
  return w
}

/** The outward normal from an `eval` result, as `HeadModel.normal` gives it (straight along z where the slice closes). */
export function gridNormal(ev: Float64Array, z: number): Vec3 {
  const fz: Vec3 = [ev[3], ev[4], ev[5]]
  const ft: Vec3 = [ev[6], ev[7], ev[8]]
  const axis: Vec3 = z > 0 ? [0, 0, 1] : [0, 0, -1]
  if (Math.hypot(ft[0], ft[1], ft[2]) < 1e-5) return axis
  return normalize(cross(fz, ft), axis)
}

const grids = new WeakMap<HeadModel, SurfaceGrid>()

/** The head's surface grid, kept with the head. */
export function surfaceGrid(model: HeadModel): SurfaceGrid {
  let g = grids.get(model)
  if (!g) {
    g = new SurfaceGrid(model)
    grids.set(model, g)
  }
  return g
}
