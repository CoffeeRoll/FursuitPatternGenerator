import type { Vec3 } from '../geometry/vec'
import { clamp, lerp } from '../geometry/vec'
import type { MeshArrays } from '../render/headGeometry'

// A bird's beak: an upper and a lower mandible built along the mouth line (the tomium), seen from
// the side as a curve that starts at the head and droops, and may hook down at the tip.
//
// In the side view (z forward, y up) the mouth line starts at the mount and turns down by `angle`,
// then by `curve` over its length, then by up to about 110 degrees over the hook. The upper
// mandible stands above that line (its top edge is the culmen), the lower mandible hangs under it
// (its bottom edge is the gonys) and is shorter. Each is a closed cross-section at every point
// along the line: a rounded or keeled arch over a nearly flat underside. Behind the mount the beak
// carries straight on into the head for `BURY` mm, so it meets the head's surface cleanly
// wherever that surface is.

/** The beak's shape. Sizes in mm, angles in degrees, the rest 0..1 unless noted. */
export interface BeakShape {
  /** Along the mouth line from the head to the tip of the upper mandible. */
  length: number
  /** Height at the head, both mandibles together. */
  depth: number
  /** Width at the head. */
  width: number
  /** Share of the depth in the upper mandible (0.35..0.8). */
  upper: number
  /** How far the beak points down from level (deg). */
  angle: number
  /** How much it droops over its length (deg). */
  curve: number
  /** Hook at the tip: 0 none, 1 a parrot's. */
  hook: number
  /** 0 = tapers from the head (slender), 1 = stays deep until near the tip (blunt, bulbous). */
  taper: number
  /** Tip: 0 pointed, 1 rounded. */
  tip: number
  /** Top edge: 0 round, 1 a sharp keel. */
  ridge: number
  /** Lower mandible length, as a share of the upper (0.4..1). */
  lowerLength: number
  /** Lateral squeeze toward the tip: 0 as wide as deep throughout, 1 thin like a toucan's. */
  squeeze: number
}

/** The mouth line's start on the centre line (x = 0), in the head's (z, y). */
export interface BeakMount {
  z: number
  y: number
}

/** How far behind the mount the beak carries on into the head (mm). */
export const BURY = 30
/** Turn of the mouth line over the hook at hook = 1 (rad). */
const HOOK_TURN = (110 * Math.PI) / 180
/** Lower mandible width relative to the upper's (the upper's edges close over the lower). */
const LOWER_WIDTH = 0.93
/** Spine samples along the mouth line. */
const NS = 160

export type BeakPart = 'upper' | 'lower'

export class Beak {
  readonly shape: BeakShape
  readonly mount: BeakMount
  /** Mouth line samples: position (z, y) and downward turn phi at t = i / NS. */
  private readonly sz = new Float64Array(NS + 1)
  private readonly sy = new Float64Array(NS + 1)
  private readonly sphi = new Float64Array(NS + 1)
  /** How far behind the mount the beak carries on into the head (mm); the head may set it longer. */
  bury = BURY
  /** Upper and lower depth at the head. */
  readonly du: number
  readonly dl: number

  constructor(shape: BeakShape, mount: BeakMount) {
    this.shape = shape
    this.mount = mount
    this.du = shape.depth * clamp(shape.upper, 0.2, 0.9)
    this.dl = shape.depth - this.du
    const a0 = (shape.angle * Math.PI) / 180
    const c = (shape.curve * Math.PI) / 180
    const t0 = lerp(0.8, 0.42, clamp(shape.hook, 0, 1))
    const turn = (t: number) => a0 + c * t + shape.hook * HOOK_TURN * smooth5(t0, 1, t)
    const ds = shape.length / NS
    this.sz[0] = mount.z
    this.sy[0] = mount.y
    this.sphi[0] = turn(0)
    for (let i = 1; i <= NS; i++) {
      const pa = this.sphi[i - 1]
      const pb = turn(i / NS)
      const pm = turn((i - 0.5) / NS)
      // Simpson along the step: position integrates the unit tangent (cos phi, -sin phi).
      this.sz[i] = this.sz[i - 1] + (ds * (Math.cos(pa) + 4 * Math.cos(pm) + Math.cos(pb))) / 6
      this.sy[i] = this.sy[i - 1] - (ds * (Math.sin(pa) + 4 * Math.sin(pm) + Math.sin(pb))) / 6
      this.sphi[i] = pb
    }
  }

  /** Point (z, y) and turn on the mouth line at t (t < 0 runs straight back into the head). */
  spine(t: number): { z: number; y: number; phi: number } {
    if (t <= 0) {
      const phi = this.sphi[0]
      const s = t * this.shape.length
      return { z: this.sz[0] + s * Math.cos(phi), y: this.sy[0] - s * Math.sin(phi), phi }
    }
    const f = Math.min(t, 1) * NS
    const i = Math.min(NS - 1, Math.floor(f))
    const u = f - i
    return { z: lerp(this.sz[i], this.sz[i + 1], u), y: lerp(this.sy[i], this.sy[i + 1], u), phi: lerp(this.sphi[i], this.sphi[i + 1], u) }
  }

  /** Depth profile: 1 at the head, 0 at the tip, rounded off by `tip`. */
  private profile(t: number, k: number): number {
    if (t <= 0) return 1
    if (t >= 1) return 0
    const e = lerp(1, 0.45, clamp(this.shape.tip, 0, 1))
    return Math.pow(1 - Math.pow(t, k), e)
  }

  private get k(): number {
    return lerp(1.05, 3.6, clamp(this.shape.taper, 0, 1))
  }

  /** Height of the upper mandible above the mouth line at t. */
  upperDepth(t: number): number {
    return this.du * this.profile(t, this.k)
  }

  /** Depth of the lower mandible under the mouth line at t (0 past its tip). */
  lowerDepth(t: number): number {
    const L = clamp(this.shape.lowerLength, 0.3, 1)
    return t >= L ? 0 : this.dl * this.profile(t / L, this.k)
  }

  /** Half width of the upper mandible at t. */
  halfWidth(t: number): number {
    // Width follows the depth, squeezed toward the tip (a toucan's thin, deep bill).
    const k = this.k * lerp(1, 0.6, clamp(this.shape.squeeze, 0, 1))
    return (this.shape.width / 2) * this.profile(t, k)
  }

  private lowerHalfWidth(t: number): number {
    const L = clamp(this.shape.lowerLength, 0.3, 1)
    if (t >= L) return 0
    // The lower mandible narrows to its own tip, within the upper's width.
    const k = this.k * lerp(1, 0.6, clamp(this.shape.squeeze, 0, 1))
    return LOWER_WIDTH * (this.shape.width / 2) * Math.min(this.profile(t, k), this.profile(t / L, k))
  }

  /**
   * A point of a mandible's cross-section at t: psi in [0, pi] runs over the outer arch (culmen
   * for the upper, gonys for the lower) from the left edge (x > 0) to the right, psi in (pi, 2 pi)
   * back along the inside (palate or the floor of the mouth).
   */
  section(part: BeakPart, t: number, psi: number): Vec3 {
    const sp = this.spine(t)
    const ridge = clamp(this.shape.ridge, 0, 1)
    const cs = Math.cos(psi)
    const sn = Math.sin(psi)
    let x: number
    let n: number
    if (part === 'upper') {
      const w = this.halfWidth(t)
      const h = this.upperDepth(t)
      if (psi <= Math.PI) {
        // A superellipse arch: boxy-round (m 2.6) to keeled (m 1.45).
        const m = lerp(2.6, 1.45, ridge)
        x = w * Math.sign(cs) * Math.pow(Math.abs(cs), 2 / m)
        n = h * Math.pow(Math.abs(sn), 2 / m)
      } else {
        // The palate arches a little up into the mandible.
        x = w * cs
        n = 0.1 * h * Math.abs(sn)
      }
    } else {
      const w = this.lowerHalfWidth(t)
      const h = this.lowerDepth(t)
      if (psi <= Math.PI) {
        // Under the mouth line (psi 0..pi maps to the outside, below).
        const m = lerp(2.4, 1.6, ridge)
        x = w * Math.sign(cs) * Math.pow(Math.abs(cs), 2 / m)
        n = -h * Math.pow(Math.abs(sn), 2 / m)
      } else {
        x = w * cs
        n = 0.02 * h * Math.abs(sn)
      }
    }
    // The mouth line's upward normal is (sin phi, cos phi) in (z, y).
    return [x, sp.y + n * Math.cos(sp.phi), sp.z + n * Math.sin(sp.phi)]
  }

  /** Unit tangent (z, y) of the mouth line at its start (pointing out of the head). */
  get axis(): { z: number; y: number } {
    const phi = this.sphi[0]
    return { z: Math.cos(phi), y: -Math.sin(phi) }
  }

  /** The hinge of a moving beak: on the mouth line, a little behind the mount (z, y). */
  get hinge(): { z: number; y: number } {
    const s = this.spine(-12 / this.shape.length)
    return { z: s.z, y: s.y }
  }
}

/** C2 step from 0 at e0 to 1 at e1. */
function smooth5(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * t * (t * (6 * t - 15) + 10)
}

/** A built mandible: the mesh and, per vertex, its position along the beak (t). */
export interface BeakMesh {
  mesh: MeshArrays
  /** t per vertex (negative behind the mount). */
  along: Float32Array
}

/** Where a mandible ends along the beak (t): the upper at the tip, the lower at its own length. */
export function mandibleEnd(beak: Beak, part: BeakPart): number {
  return part === 'upper' ? 1 : clamp(beak.shape.lowerLength, 0.3, 1)
}

/**
 * The mesh of one mandible, opened by `open` degrees about the hinge (the lower mandible only).
 * Rings from inside the head (t = -BURY / length) to the tip; the inner end is capped. `cuts` adds
 * rings at those t (a colour band's edge falls on a ring).
 */
export function buildBeakMesh(beak: Beak, part: BeakPart, open = 0, nRing = 64, nAround = 56, cuts: number[] = []): BeakMesh {
  const L = beak.shape.length
  const tEnd = mandibleEnd(beak, part)
  const t0 = -beak.bury / L
  // Rings denser toward the tip (the rounding happens there) and at the mount.
  const ts: number[] = [t0, t0 / 2]
  for (let i = 0; i <= nRing; i++) {
    const u = i / nRing
    ts.push(tEnd * (1 - Math.pow(1 - u, 1.6)))
  }
  for (const c of cuts) {
    if (c <= 0.01 || c >= tEnd - 0.005) continue
    // Move the nearest ring onto the cut, unless that would leave a gap; else add one.
    const k = ts.findIndex((t) => t > c)
    if (k > 2 && Math.abs(ts[k - 1] - c) < 0.25 * (ts[k] - ts[k - 1])) ts[k - 1] = c
    else if (k > 0 && Math.abs(ts[k] - c) < 0.25 * (ts[k] - ts[k - 1]) && k < ts.length - 1) ts[k] = c
    else ts.splice(k, 0, c)
  }
  const rows = ts.length
  const cols = nAround
  const nv = rows * cols + 1
  const positions = new Float32Array(nv * 3)
  const uvs = new Float32Array(nv * 2)
  const along = new Float32Array(nv)
  const a = (open * Math.PI) / 180
  const hinge = beak.hinge
  const ca = Math.cos(a)
  const sa = Math.sin(a)
  const put = (k: number, q: Vec3, t: number, u: number) => {
    let y = q[1]
    let z = q[2]
    if (part === 'lower' && a !== 0) {
      // Rotate about the hinge's x axis: positive opens the beak (the tip goes down).
      const dz = z - hinge.z
      const dy = y - hinge.y
      z = hinge.z + dz * ca + dy * sa
      y = hinge.y - dz * sa + dy * ca
    }
    positions[3 * k] = q[0]
    positions[3 * k + 1] = y
    positions[3 * k + 2] = z
    uvs[2 * k] = u
    uvs[2 * k + 1] = clamp((t - t0) / (tEnd - t0), 0, 1)
    along[k] = t
  }
  for (let r = 0; r < rows; r++) {
    const t = ts[r]
    for (let c = 0; c < cols; c++) {
      // Half the ring on the outer arch, half on the inside, so the arch is well sampled.
      const half = cols / 2
      const psi = c < half ? (Math.PI * c) / half : Math.PI + (Math.PI * (c - half)) / half
      put(r * cols + c, beak.section(part, t, psi), t, c / cols)
    }
  }
  // Cap at the inner end (inside the head): a fan around the ring's middle.
  const capK = rows * cols
  let cx = 0
  let cy = 0
  let cz = 0
  for (let c = 0; c < cols; c++) {
    cx += positions[3 * c]
    cy += positions[3 * c + 1]
    cz += positions[3 * c + 2]
  }
  positions[3 * capK] = cx / cols
  positions[3 * capK + 1] = cy / cols
  positions[3 * capK + 2] = cz / cols
  along[capK] = t0
  const idx: number[] = []
  // Winding: the outward side of the arch (psi 0..pi goes from x > 0 over the top to x < 0) with
  // t increasing gives outward normals for the upper as (r, c), (r, c + 1), (r + 1, c).
  const flip = part === 'lower'
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols; c++) {
      const c1 = (c + 1) % cols
      const i00 = r * cols + c
      const i01 = r * cols + c1
      const i10 = (r + 1) * cols + c
      const i11 = (r + 1) * cols + c1
      if (flip) idx.push(i00, i10, i01, i01, i10, i11)
      else idx.push(i00, i01, i10, i01, i11, i10)
    }
  }
  for (let c = 0; c < cols; c++) {
    const c1 = (c + 1) % cols
    if (flip) idx.push(capK, c, c1)
    else idx.push(capK, c1, c)
  }
  const indices = new Uint32Array(idx)
  return { mesh: { positions, normals: vertexNormals(positions, indices), uvs, indices }, along }
}

/** Area-weighted vertex normals. */
export function vertexNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length)
  for (let i = 0; i < indices.length; i += 3) {
    const a = 3 * indices[i]
    const b = 3 * indices[i + 1]
    const c = 3 * indices[i + 2]
    const ux = positions[b] - positions[a]
    const uy = positions[b + 1] - positions[a + 1]
    const uz = positions[b + 2] - positions[a + 2]
    const vx = positions[c] - positions[a]
    const vy = positions[c + 1] - positions[a + 1]
    const vz = positions[c + 2] - positions[a + 2]
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    for (const k of [a, b, c]) {
      normals[k] += nx
      normals[k + 1] += ny
      normals[k + 2] += nz
    }
  }
  for (let i = 0; i < normals.length; i += 3) {
    const l = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1
    normals[i] /= l
    normals[i + 1] /= l
    normals[i + 2] /= l
  }
  return normals
}
