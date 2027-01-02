import { detailField, hasDetails, type DetailField, type Details } from './details'
import type { HeadParams } from './params'
import type { BaseId, HeadBase } from './headBase'
import { EyeOutline } from './eyeShape'
import {
  type EarAnchor,
  type EyeFrame,
  type HeadOptions,
  type HeadTables,
  type LipLine,
  type SurfaceParam,
  THETA_MOUTH,
  WEARER_PADDING,
} from './headModel'
import { TEMPLATE_RADII, headSdf } from './mannequin'
import { type Vec3, DEG, add, clamp, cross, dot, lerp, normalize, scale, smoothstep, sub } from '../geometry/vec'

/**
 * A head surface held in slice tables, the way the classic head (`HeadModel`) holds its own:
 * for every level along z a slice centre and guide ellipse, and the ray radius by angle around
 * it. Everything that only needs those tables lives here: arc length and the (u, v) parameters,
 * normals, `paramOf`, `project`, the locators, the flat eye bed, the stop, the dimensions and the
 * wearer's head. It is copied from `HeadModel` with the same arithmetic (a test feeds the classic
 * tables through it and gets the same numbers). Classic itself does not use this class.
 *
 * A base extends it and supplies the shape:
 * - the tables: ray-marched from its own volume (override `field`, then `marchTables`), or
 *   written directly (`useTables`, same layout as `HeadTables`);
 * - optionally a displacement along the surface normal (`displace`);
 * - its landmarks: `zFace`, `A`/`B`/`C` (half width, height, length: the layout scale), the cheek
 *   point, the nose outline and the lip line. Generic defaults place the eyes, the ear anchor,
 *   the stop, the mouth corner and a simple lip line (`placeEyes`, `placeEar`, `placeMouth`,
 *   `traceLip`, `noseOutlineAround`, `placeCheek`).
 *
 * The eye, nose and lip defaults find their points with `frontLocate`, which takes the first
 * surface hit seen from the front. Where a part stands in front of the snout or the eye line
 * (chubby cheeks seen from the front), they land on that part: pass them a `field` holding only
 * the part to search (for example the snout and nose), keep that part behind, or write your own.
 *
 * Construction order inside a subclass constructor (see `bases/stub/stubHead.ts`):
 *   super(params, opts); shape constants, A/B/C, zFace; tables (useTables or marchTables);
 *   buildArcLength(); switch on any displacement that depends on landmarks; placeCheek;
 *   placeEyes; placeEar; placeMouth; lip = traceLip(...).
 * The arc-length table is of the surface as it is when `buildArcLength` runs: classic builds it
 * before its lip pads and flat eye bed exist.
 */
/** The flattened bed around the left eye (the right one mirrors it). */
interface EyeBed {
  /** Plane frame: the eye frame moved onto the fitted plane. */
  c: Vec3
  n: Vec3
  e1: Vec3
  e2: Vec3
  /** Opening outline radius by angle around the centre (in the plane), EYE_BED_BINS samples. */
  rOut: Float64Array
  /** Fully flat this far outside the opening (mm). */
  margin: number
  /** Then blends back into the head over this distance (mm), by angle like rOut: wider where the head falls away steeply. */
  fall: Float64Array
  fallMax: number
  /** Fades out toward the middle of the face over this distance from it (mm). */
  midFade: number
  /** Surface further than this from the plane (along its normal) is left alone. */
  depth: number
  /** Quick reject: world box around the bed (left side). */
  lo: Vec3
  hi: Vec3
}

const EYE_BED_BINS = 256
/** Directions the blend width is set for, and its limits (mm). */
const EYE_BED_FALL_BINS = 48
const EYE_BED_FALL_MIN = 16
const EYE_BED_FALL_MAX = 45
/** The bed fades out over this much further from its plane (mm). */
const EYE_BED_DEPTH_FADE = 12

/** Solves the 3x3 system m x = b (row-major); null when singular. */
function solve3(m: number[], b: number[]): [number, number, number] | null {
  const det = (a: number[]) => a[0] * (a[4] * a[8] - a[5] * a[7]) - a[1] * (a[3] * a[8] - a[5] * a[6]) + a[2] * (a[3] * a[7] - a[4] * a[6])
  const d = det(m)
  if (Math.abs(d) < 1e-12) return null
  const col = (j: number) => m.map((v, i) => (i % 3 === j ? b[Math.floor(i / 3)] : v))
  return [det(col(0)) / d, det(col(1)) / d, det(col(2)) / d]
}

function lipCurveY(x: number, ySplit: number, drop: number, xLobe: number, xJoin: number): number {
  return x <= xLobe
    ? ySplit - drop * Math.pow(Math.sin((Math.PI / 2) * (x / xLobe)), 0.6)
    : ySplit - drop + 0.7 * drop * (1 - Math.cos((Math.PI / 2) * ((x - xLobe) / Math.max(1e-6, xJoin - xLobe))))
}

/** How far (mm) the wearer may settle from straight under the top / in front of the back. */
const WEARER_SETTLE = 40

const h2 = (a: number, b: number) => Math.sqrt(a * a + b * b)
const h3 = (a: number, b: number, c: number) => Math.sqrt(a * a + b * b + c * c)

/** Catmull-Rom interpolation. */
const cr = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)))

/** Table resolution: levels along the head (w) and ray angles over one half (theta 0..PI). */
const NW = 220
const NT = 121

/** A signed distance function (negative inside), as `field` and the locators use it. */
export type Field = (x: number, y: number, z: number) => number

export abstract class TableSurface implements HeadBase {
  abstract readonly base: BaseId
  readonly p: HeadParams
  protected readonly opts: HeadOptions
  A!: number
  B!: number
  C!: number
  zFace!: number
  zFront!: number
  zBack!: number
  meridianLength!: number
  eyeOutline!: EyeOutline
  eye!: EyeFrame
  ear!: EarAnchor
  /** The cheek's surface point (see `HeadBase.cheekCenter`; set by `placeCheek`). */
  cheekCenter!: Vec3
  cheekParam!: SurfaceParam
  zStop!: number
  zMouthCorner!: number
  zSeamCorner!: number
  lip!: LipLine
  layout?: Partial<{ thetaMouth: number; thetaMuzzleTop: number }>

  protected rT!: Float64Array
  protected cyT!: Float64Array
  protected gwT!: Float64Array
  protected ghT!: Float64Array
  protected zTable!: Float64Array
  protected vTable!: Float64Array
  protected bed: EyeBed | null = null

  constructor(params: HeadParams, opts: HeadOptions = {}) {
    this.p = params
    this.opts = opts
  }

  // --------------------------------------------------------- shape hooks
  /**
   * Signed distance (approximate) to the volume the tables are marched from: negative inside.
   * `frontLocate` marches it too. The default reads the tables, for a base that writes them
   * directly; a base that ray-marches its tables overrides it.
   */
  field(x: number, y: number, z: number): number {
    return Math.max(this.radialOffset([x, y, z]), z - this.zFront, this.zBack - z)
  }

  /** The solid that `exitDistance` and `entryDistance` march (the 3D print's shell): the field. */
  protected volume(x: number, y: number, z: number): number {
    return this.field(x, y, z)
  }

  /** Displacement (mm) along the table surface's normal at hull point b; none when absent. */
  protected displace?(b: Vec3): number

  /** The design's sculpted details: a height along the normal over the plain surface (see details.ts). */
  private detail: DetailField | null = null

  /** The head without its details at (u, v): what the details are placed and sculpted on. */
  /**
   * Puts a design's details on the head: the base layer alone (the base's own surface) or every
   * layer (the surface under the fur). The landmarks stay where the plain head has them, and the
   * wearer sits as in the base: material added on top of it does not move them.
   */
  plainAt(u: number, v: number): Vec3 {
    return this.hull(this.zOfV(v), u)
  }

  setDetails(details: Details | undefined, which: 'base' | 'all'): void {
    const plain = { at: (u: number, v: number) => this.plainAt(u, v) }
    this.detail = detailField(plain, details, 'base')
    if (which === 'base') return
    const all = detailField(plain, details, 'all')
    if (all && hasDetails(details, 'added')) this.wearerHead()
    this.detail = all
  }

  /** The nose opening's edge on the left half: (theta, v), theta strictly increasing 0..pi. */
  abstract noseOutline(): [number, number][]

  /** Size of the cheek marking. */
  get cheekRadius(): number {
    return this.p.cheekSpread
  }

  // ------------------------------------------------------------- tables
  /** The tables, to rebuild this surface elsewhere without ray-marching (see `useTables`). */
  get tables(): HeadTables {
    return { zFront: this.zFront, zBack: this.zBack, rT: this.rT, cyT: this.cyT, gwT: this.gwT, ghT: this.ghT }
  }

  /** Take tables built elsewhere (a worker) or written directly by the base. */
  protected useTables(tables: HeadTables): void {
    if (tables.rT.length !== NW * NT || tables.cyT.length !== NW) throw new Error('Head tables do not match this build')
    this.zFront = tables.zFront
    this.zBack = tables.zBack
    this.rT = tables.rT
    this.cyT = tables.cyT
    this.gwT = tables.gwT
    this.ghT = tables.ghT
  }

  /**
   * Ray-march `field` into the tables. The front pole is searched from zFrontStart backwards
   * around height yFront, the back from zBackStart forwards; ySpan bounds the search in y.
   */
  protected marchTables(zFrontStart: number, zBackStart: number, yFront: number, ySpan: number): void {
    const field: Field = (x, y, z) => this.field(x, y, z)
    this.zFront = this.extremeZ(field, zFrontStart, -1, yFront, ySpan)
    this.zBack = this.extremeZ(field, zBackStart, 1, 0, ySpan)
    this.rT = new Float64Array(NW * NT)
    this.cyT = new Float64Array(NW)
    this.gwT = new Float64Array(NW)
    this.ghT = new Float64Array(NW)
    this.buildTable(field)
  }

  /** The arc-length table behind v (call once the tables exist). */
  protected buildArcLength(): void {
    const N = 900
    this.zTable = new Float64Array(N + 1)
    this.vTable = new Float64Array(N + 1)
    const thetas: number[] = []
    for (let k = 0; k <= 24; k++) thetas.push(-Math.PI + (2 * Math.PI * k) / 24)
    let prev = thetas.map((t) => this.point(this.zFront, t))
    let acc = 0
    this.zTable[0] = this.zFront
    for (let i = 1; i <= N; i++) {
      const s = i / N
      const w = 0.5 - 0.5 * Math.cos(Math.PI * s)
      const z = lerp(this.zFront, this.zBack, lerp(s, w, 0.6))
      const cur = thetas.map((t) => this.point(z, t))
      let dmax = 0
      for (let k = 0; k < cur.length; k++) {
        const a = cur[k]
        const b = prev[k]
        const dd = h3(a[0] - b[0], a[1] - b[1], a[2] - b[2])
        if (dd > dmax) dmax = dd
      }
      acc += dmax
      this.zTable[i] = z
      this.vTable[i] = acc
      prev = cur
    }
    this.meridianLength = acc
    for (let i = 0; i <= N; i++) this.vTable[i] /= acc
  }

  // ------------------------------------------------------ default landmarks
  /** Cheek point at depth z and height y on the side of the head. */
  protected placeCheek(z: number, y: number): void {
    const q = this.point(z, this.sideLocate(z, y))
    this.cheekCenter = q
    this.cheekParam = this.paramOf(q)
  }

  /**
   * Eye frames from the eye sliders, on a flat bed when the options ask for flat eyes. The eye
   * centre is found by `frontLocate`, on `field` when given (see there).
   */
  protected placeEyes(field?: Field): void {
    const p = this.p
    this.eyeOutline = new EyeOutline(p)
    this.eye = this.computeEyeFrame(this.frontLocate(p.eyeSpacing / 2, p.eyeHeight, field))
    if (this.opts.flatEyes) this.eye = this.makeEyeBed(this.eye)
  }

  /** Ear anchor from the ear position and spread sliders. */
  protected placeEar(): void {
    const p = this.p
    const zEar = clamp(p.earPosition * 0.6 * this.C, this.zBack + 20, this.zFront - 20)
    const earTheta = this.topLocate(p.earSpread, zEar)
    const earPoint = this.point(zEar, earTheta)
    this.ear = { point: earPoint, normal: this.normal(zEar, earTheta), param: { z: zEar, theta: earTheta } }
  }

  /**
   * The stop, then the mouth corner: walking forward from just in front of the eye along the
   * mouth line until the side of the muzzle comes in past the eye, no further than zHigh; the
   * mouth corner offset slider moves it.
   */
  protected placeMouth(zHigh: number): void {
    const p = this.p
    const thetaMouth = this.layout?.thetaMouth ?? THETA_MOUTH
    this.zStop = this.findStop()
    const zLow = this.zBack + 0.35 * (this.zFront - this.zBack)
    zHigh = Math.max(zLow, zHigh)
    const zSeam = clamp(this.eye.param.z + 0.04 * this.C, zLow, this.zStop - 12)
    const eyeX = Math.abs(this.eye.center[0])
    let zm = zSeam
    while (zm < zHigh && Math.abs(this.point(zm, thetaMouth)[0]) > eyeX) zm += 1
    this.zMouthCorner = clamp(zm + p.mouthCornerOffset, zLow, zHigh)
    this.zSeamCorner = Math.min(clamp(zSeam + p.mouthCornerOffset, zLow, this.zStop - 12), this.zMouthCorner)
  }

  /**
   * A simple lip line. Seen from the front, one curve of the :3 from the split (on the centre
   * line at height ySplit) down by `drop` to its lowest point at xLobe and up again to xJoin;
   * from there straight back (in z and theta) along the side of the muzzle to the mouth corner.
   * The front curve is found by `frontLocate`, on `field` when given (for example the snout
   * alone, so that a cheek in front of the snout does not catch the lip).
   */
  protected traceLip(ySplit: number, drop: number, xLobe: number, xJoin: number, field?: Field): LipLine {
    const thetaMouth = this.layout?.thetaMouth ?? THETA_MOUTH
    const n = 24
    const front: SurfaceParam[] = []
    for (let i = n; i >= 0; i--) {
      const x = (xJoin * i) / n
      const loc = this.frontLocate(Math.max(0.01, x), lipCurveY(x, ySplit, drop, xLobe, xJoin), field)
      front.push({ z: loc.z, theta: i === 0 ? Math.PI : Math.abs(loc.theta) })
    }
    const join = front[0]
    const side: SurfaceParam[] = []
    const m = Math.max(2, Math.ceil(Math.abs(join.z - this.zMouthCorner) / 4))
    for (let k = 0; k < m; k++) {
      const t = k / m
      side.push({ z: lerp(this.zMouthCorner, join.z, t), theta: lerp(thetaMouth, join.theta, t) })
    }
    return { params: [...side, ...front], frontStart: side.length, lobe: side.length + n - Math.round((n * xLobe) / xJoin) }
  }

  /**
   * A nose outline (left half, theta strictly increasing 0..pi) around height noseY, W wide and
   * H high (half sizes), rounded-triangle by s (the Nose shape slider), as classic draws it.
   * Its points are found by `frontLocate`, on `field` when given (for example the snout and
   * nose alone, so that the outline cannot land on a cheek in front of them).
   */
  protected noseOutlineAround(noseY: number, W: number, H: number, s: number, field?: Field): [number, number][] {
    const pts: [number, number][] = []
    const n = 48
    for (let i = 0; i <= n; i++) {
      const phi = (Math.PI * i) / n
      const x = W * Math.sin(phi) * (1 + 0.32 * s * Math.cos(phi))
      const y = noseY + H * Math.cos(phi) - H * 0.08 * s
      const loc = i === 0 ? { theta: 0, z: this.frontLocate(0.01, y, field).z } : i === n ? { theta: Math.PI, z: this.frontLocate(0.01, y, field).z } : this.frontLocate(x, y, field)
      const theta = i === 0 ? 0 : i === n ? Math.PI : Math.abs(loc.theta)
      pts.push([theta, this.vOfZ(loc.z)])
    }
    pts.sort((a, b) => a[0] - b[0])
    // Make theta strictly increasing.
    const clean: [number, number][] = []
    for (const q of pts) {
      if (clean.length && q[0] - clean[clean.length - 1][0] < 1e-6) continue
      clean.push(q)
    }
    return clean
  }

  // ------------------------------------------------------------ surface
  /** Final surface point: the sculpted volume plus the small features along its normal. */
  point(z: number, theta: number): Vec3 {
    const q = this.featured(z, theta)
    return this.bed ? this.flatten(q, this.bed) : q
  }

  /** The table surface plus the displacement along its normal. */
  protected featured(z: number, theta: number): Vec3 {
    const b = this.hull(z, theta)
    const disp = (this.displace ? this.displace(b) : 0) + (this.detail ? this.detail(b, theta, this.vOfZ(z)) : 0)
    if (disp === 0) return b
    const dz = z - this.zBack > 1 ? -0.4 : 0.4
    const pz = this.hull(z + dz, theta)
    // With details the slope round the head is taken evenly on both sides, so that the two halves
    // of the head stay exact mirror images under a tall detail.
    const pt = this.hull(z, theta + 0.01)
    const Fz = scale(sub(pz, b), 1 / dz)
    const Ft = scale(sub(pt, this.detail ? this.hull(z, theta - 0.01) : b), this.detail ? 50 : 100)
    if (h3(Ft[0], Ft[1], Ft[2]) < 1e-6) return b
    const n = normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
    return [b[0] + n[0] * disp, b[1] + n[1] * disp, b[2] + n[2] * disp]
  }

  // ------------------------------------------------------------ marching
  /** Sphere-trace from (x0, y0, z0) along unit (dx, dy, dz); distance to the first crossing or null. */
  protected march(f: Field, x0: number, y0: number, z0: number, dx: number, dy: number, dz: number, tMax: number): number | null {
    let t = 0
    let fo = f(x0, y0, z0)
    if (fo <= 0) return 0
    let to = 0
    for (let i = 0; i < 200 && t < tMax; i++) {
      const step = fo > 2 ? fo * 0.75 : Math.max(fo * 1.6, 0.25)
      const tn = t + step
      const fn = f(x0 + dx * tn, y0 + dy * tn, z0 + dz * tn)
      if (fn <= 0) return this.refine(f, x0, y0, z0, dx, dy, dz, to, fo, tn, fn)
      t = tn
      to = tn
      fo = fn
    }
    return null
  }

  /** Root between t0 (f0 > 0) and t1 (f1 <= 0) by the Illinois method. */
  protected refine(f: Field, x0: number, y0: number, z0: number, dx: number, dy: number, dz: number, t0: number, f0: number, t1: number, f1: number, tol = 1e-3): number {
    let side = 0
    for (let k = 0; k < 12 && Math.abs(t1 - t0) > tol; k++) {
      const t = (t0 * f1 - t1 * f0) / (f1 - f0)
      const ft = f(x0 + dx * t, y0 + dy * t, z0 + dz * t)
      if (ft > 0) {
        t0 = t
        f0 = ft
        if (side === 1) f1 /= 2
        side = 1
      } else {
        t1 = t
        f1 = ft
        if (side === -1) f0 /= 2
        side = -1
      }
    }
    return (t0 * f1 - t1 * f0) / (f1 - f0)
  }

  /**
   * Along the unit ray from `o`, inside the head, the distance to where it leaves the
   * surface set `inset` mm in from the outside (the foam's inside for the foam thickness).
   * Uses the volume without the small features (brow, sockets). Null if it never leaves.
   */
  exitDistance(o: Vec3, d: Vec3, inset = 0, tMax = 1500): number | null {
    return this.march((x, y, z) => -(this.volume(x, y, z) + inset), o[0], o[1], o[2], d[0], d[1], d[2], tMax)
  }

  /** Along the unit ray from `o`, outside the head, the distance to where it first enters it; null if it misses. */
  entryDistance(o: Vec3, d: Vec3, tMax = 1500): number | null {
    return this.march((x, y, z) => this.volume(x, y, z), o[0], o[1], o[2], d[0], d[1], d[2], tMax)
  }

  /** Surface z on the line (x, y) marching from zStart in direction dir (+1/-1). */
  protected marchZ(f: Field, x: number, y: number, zStart: number, dir: 1 | -1): number | null {
    const t = this.march(f, x, y, zStart, 0, 0, dir, 3 * (this.C + 300))
    return t === null ? null : zStart + dir * t
  }

  /** Surface x (left side) on the line (y, z), marching in from the side. */
  protected marchX(f: Field, y: number, z: number): number | null {
    const x0 = this.A * 1.6 + 200
    const t = this.march(f, x0, y, z, -1, 0, 0, x0)
    return t === null ? null : x0 - t
  }

  protected gradient(f: Field, q: Vec3): Vec3 {
    const h = 0.5
    const gx = f(q[0] + h, q[1], q[2]) - f(q[0] - h, q[1], q[2])
    const gy = f(q[0], q[1] + h, q[2]) - f(q[0], q[1] - h, q[2])
    const gz = f(q[0], q[1], q[2] + h) - f(q[0], q[1], q[2] - h)
    return normalize([gx, gy, gz], [1, 0, 0])
  }

  /** Front-most (dir = -1, marching backward from zStart) or back-most z of the centre plane. */
  protected extremeZ(f: Field, zStart: number, dir: 1 | -1, yGuess: number, ySpan: number): number {
    let best = -Infinity
    let bestY = yGuess
    const n = 160
    const hit = (y: number) => {
      const z = this.marchZ(f, 0, y, zStart, dir)
      return z === null ? -Infinity : -dir * z
    }
    const ys: number[] = []
    for (let i = 0; i <= n; i++) ys.push(lerp(-ySpan, ySpan, i / n))
    for (let k = -8; k <= 8; k++) ys.push(yGuess + k * 2)
    for (const y of ys) {
      const s = hit(y)
      if (s > best) {
        best = s
        bestY = y
      }
    }
    let step = (2 * ySpan) / n
    for (let k = 0; k < 14; k++) {
      step /= 2
      for (const y of [bestY - step, bestY + step]) {
        const s = hit(y)
        if (s > best) {
          best = s
          bestY = y
        }
      }
    }
    return -dir * best
  }

  // ------------------------------------------------------------ ray table
  protected zOfW(w: number): number {
    return this.zFront - (this.zFront - this.zBack) * 0.5 * (1 - Math.cos(Math.PI * w))
  }

  protected wOfZ(z: number): number {
    const c = clamp(1 - (2 * (this.zFront - z)) / (this.zFront - this.zBack), -1, 1)
    return Math.acos(c) / Math.PI
  }

  protected buildTable(f: Field) {
    const yHi = this.B + 260
    const yLo = -(this.B + Math.max(0, this.p.jawDrop) + 260)
    const xHi = this.A * 1.6 + 200
    const r = this.rT
    let lastOk = -1
    let lastOk2 = -1
    let lastOk3 = -1
    for (let i = 1; i < NW - 1; i++) {
      const z = this.zOfW(i / (NW - 1))
      const tTop = this.march(f, 0, yHi, z, 0, -1, 0, yHi - yLo)
      const tBot = this.march(f, 0, yLo, z, 0, 1, 0, yHi - yLo)
      if (tTop === null || tBot === null) {
        // Too close to a pole to resolve: copy the neighbour, shrunk.
        if (lastOk >= 0) {
          this.cyT[i] = this.cyT[lastOk]
          this.gwT[i] = this.gwT[lastOk]
          this.ghT[i] = this.ghT[lastOk]
        } else {
          this.gwT[i] = this.ghT[i] = 1
        }
        continue
      }
      const top = yHi - tTop
      const bot = yLo + tBot
      let cy = (top + bot) / 2
      if (f(0, cy, z) > 0) {
        // The centre line leaves the head (e.g. a gap under a brow overhang): use the deepest point.
        let bestF = Infinity
        for (let k = 1; k < 40; k++) {
          const y = lerp(bot, top, k / 40)
          const fy = f(0, y, z)
          if (fy < bestF) {
            bestF = fy
            cy = y
          }
        }
      }
      const gh = Math.max(0.5, (top - bot) / 2)
      const tx = this.march(f, xHi, cy, z, -1, 0, 0, xHi)
      const gw = tx === null ? gh : Math.max(0.5, xHi - tx)
      this.cyT[i] = cy
      this.gwT[i] = gw
      this.ghT[i] = gh
      lastOk3 = lastOk2 >= 0 && lastOk2 === i - 1 ? lastOk2 : -1
      lastOk2 = i
      lastOk = i
      // Rays over theta in [0, PI] (the other half mirrors).
      const prev1 = lastOk2
      const prev2 = lastOk3
      let rPrev = top - cy
      const row = i * NT
      for (let j = 0; j < NT; j++) {
        const th = (Math.PI * j) / (NT - 1)
        let dx = gw * Math.sin(th)
        let dy = gh * Math.cos(th)
        const l = h2(dx, dy)
        dx /= l
        dy /= l
        if (j === 0) {
          r[row] = top - cy
          continue
        }
        if (j === NT - 1) {
          r[row + j] = cy - bot
          continue
        }
        // Predict from the two previous slices (smooth along the head), else from the previous ray.
        const guess = prev2 >= 0 ? Math.max(0, 2 * r[prev1 * NT + j] - r[prev2 * NT + j]) : rPrev
        r[row + j] = this.rayRadius(f, cy, z, dx, dy, guess, prev2 >= 0)
        rPrev = r[row + j]
      }
    }
    // Poles: zero radius; centre and guides from the neighbours.
    for (const [i, n] of [
      [0, 1],
      [NW - 1, NW - 2],
    ]) {
      this.cyT[i] = this.cyT[n]
      this.gwT[i] = this.gwT[n]
      this.ghT[i] = this.ghT[n]
      for (let j = 0; j < NT; j++) r[i * NT + j] = 0
    }
  }

  /** Outermost surface crossing along a ray in the slice plane, warm-started near rGuess. */
  protected rayRadius(f: Field, cy: number, z: number, dx: number, dy: number, rGuess: number, close = false): number {
    const at = (t: number) => f(dx * t, cy + dy * t, z)
    let r = close ? rGuess + 1.5 : rGuess * 1.12 + 4
    let fr = at(r)
    for (let k = 0; k < 60 && fr <= 0; k++) {
      // Inside: |f| is about the distance to the surface, so step just past it.
      const rIn = r
      const fIn = fr
      r = r + Math.max(1, -fr * 1.3 + 1)
      fr = at(r)
      if (fr > 0) return this.refine(f, 0, cy, z, dx, dy, 0, r, fr, rIn, fIn, 0.02)
    }
    // Sphere-trace inward from outside.
    for (let k = 0; k < 120; k++) {
      const step = fr > 2 ? fr * 0.75 : Math.max(fr * 1.6, 0.25)
      const rn = r - step
      if (rn <= 0) return 0
      const fn = at(rn)
      if (fn <= 0) {
        return this.refine(f, 0, cy, z, dx, dy, 0, r, fr, rn, fn, 0.02)
      }
      r = rn
      fr = fn
    }
    return r
  }

  // ------------------------------------------------------------ surface
  protected guides(w: number): { cy: number; gw: number; gh: number } {
    const fi = w * (NW - 1)
    const i1 = clamp(Math.floor(fi), 0, NW - 2)
    const t = fi - i1
    const i0 = Math.max(0, i1 - 1)
    const i2 = i1 + 1
    const i3 = Math.min(NW - 1, i1 + 2)
    const g = (T: Float64Array) => cr(T[i0], T[i1], T[i2], T[i3], t)
    return { cy: g(this.cyT), gw: Math.max(0.1, g(this.gwT)), gh: Math.max(0.1, g(this.ghT)) }
  }

  /**
   * Where q sits relative to an eye bed: its height above the bed plane (h), how strongly the
   * bed pulls at its spot on the plane (W, 0..1, before the fade with height) and the side (s).
   * Null when the bed cannot reach q.
   */
  protected bedAt(q: Vec3, bd: EyeBed): { s: number; h: number; W: number } | null {
    const s = q[0] < 0 ? -1 : 1
    const x0 = q[0] * s
    if (x0 < bd.lo[0] || x0 > bd.hi[0] || q[1] < bd.lo[1] || q[1] > bd.hi[1] || q[2] < bd.lo[2] || q[2] > bd.hi[2]) return null
    const dx = x0 - bd.c[0]
    const dy = q[1] - bd.c[1]
    const dz = q[2] - bd.c[2]
    const h = dx * bd.n[0] + dy * bd.n[1] + dz * bd.n[2]
    if (Math.abs(h) >= bd.depth + EYE_BED_DEPTH_FADE) return null
    const x = dx * bd.e1[0] + dy * bd.e1[1] + dz * bd.e1[2]
    const y = dx * bd.e2[0] + dy * bd.e2[1] + dz * bd.e2[2]
    const phi = Math.atan2(y, x)
    const out = h2(x, y) - this.bedLookup(bd.rOut, phi)
    if (out >= bd.margin + bd.fallMax) return null
    const fall = this.bedLookup(bd.fall, phi)
    // Never across the middle of the face: the two beds would meet in a crease. Just short of
    // 1 keeps the map one-to-one along the plane's normal (see `unflatten`).
    const W = 0.9995 * (1 - smoothstep(bd.margin, bd.margin + fall, out)) * smoothstep(0, bd.midFade, x0)
    return W > 0 ? { s, h, W } : null
  }

  /**
   * For a point over the fully flat part of a flat eye bed (either side: no further from the eye opening
   * than the bed's flat margin): its height above the bed's plane (mm) and the plane's outward normal on
   * that side. Null elsewhere and without flat eye beds. Print smoothing keeps the surface there flat.
   */
  flatBedAt(q: Vec3): { h: number; n: Vec3 } | null {
    if (!this.bed) return null
    const b = this.bedAt(q, this.bed)
    if (!b || b.W < 0.9995 - 1e-9) return null
    const n = this.bed.n
    return { h: b.h, n: [b.s * n[0], n[1], n[2]] }
  }

  /** Height above the bed plane after flattening, for height h before (monotonic in h). */
  protected bedHeight(bd: EyeBed, h: number, W: number): number {
    return h * (1 - W * (1 - smoothstep(bd.depth, bd.depth + EYE_BED_DEPTH_FADE, Math.abs(h))))
  }

  /** Moves a surface point near an eye onto (or toward) that eye's flat bed, along the bed's normal. */
  protected flatten(q: Vec3, bd: EyeBed): Vec3 {
    const b = this.bedAt(q, bd)
    if (!b) return q
    const k = b.h - this.bedHeight(bd, b.h, b.W)
    return [q[0] - b.s * bd.n[0] * k, q[1] - bd.n[1] * k, q[2] - bd.n[2] * k]
  }

  /**
   * Inverse of `flatten`: the point that flattening moves to q. Flattening only slides points
   * along the bed's normal, monotonically, so this is a 1D solve along that line.
   */
  protected unflatten(q: Vec3, bd: EyeBed): Vec3 {
    const b = this.bedAt(q, bd)
    if (!b) return q
    const lim = bd.depth + EYE_BED_DEPTH_FADE
    const sg = b.h < 0 ? -1 : 1
    let lo = Math.abs(b.h)
    let hi = lim
    const target = Math.abs(b.h)
    for (let it = 0; it < 40 && hi - lo > 1e-4; it++) {
      const m = (lo + hi) / 2
      if (this.bedHeight(bd, m, b.W) < target) lo = m
      else hi = m
    }
    const k = sg * (lo + hi) / 2 - b.h
    return [q[0] + b.s * bd.n[0] * k, q[1] + bd.n[1] * k, q[2] + bd.n[2] * k]
  }

  /** A table over the angle around the eye centre (rOut, fall), interpolated at phi. */
  protected bedLookup(T: Float64Array, phi: number): number {
    const n = T.length
    const f = ((phi / (2 * Math.PI) + 1) % 1) * n
    const i = Math.floor(f) % n
    const t = f - Math.floor(f)
    return T[i] * (1 - t) + T[(i + 1) % n] * t
  }

  /**
   * Height (along n) where the line through c + x e1 + y e2 along n meets the head coming
   * from inside, like `eyeSurfaceHeight` in followMe.ts but on the head before any eye bed.
   */
  protected heightAlong(c: Vec3, n: Vec3, e1: Vec3, e2: Vec3, x: number, y: number, guess?: number): number {
    const at = (t: number): Vec3 => [c[0] + e1[0] * x + e2[0] * y + n[0] * t, c[1] + e1[1] * x + e2[1] * y + n[1] * t, c[2] + e1[2] * x + e2[2] * y + n[2] * t]
    let t0 = -40
    let f0 = NaN
    // Warm start a little inside the guess, if that is inside the head.
    if (guess !== undefined && guess > -32) {
      t0 = guess - 8
      f0 = this.radialOffset(at(t0))
      if (f0 >= 0) t0 = -40
    }
    if (t0 === -40) f0 = this.radialOffset(at(t0))
    let t1 = t0
    for (; t1 < 60; ) {
      t1 = t0 + 0.75
      const f1 = this.radialOffset(at(t1))
      if (f0 < 0 && f1 >= 0) break
      t0 = t1
      f0 = f1
    }
    for (let it = 0; it < 20; it++) {
      const tm = (t0 + t1) / 2
      if (this.radialOffset(at(tm)) < 0) t0 = tm
      else t1 = tm
    }
    return (t0 + t1) / 2
  }

  /**
   * Fits a plane to the head across the eye opening (least squares, over the opening and a
   * little beyond), turns on the flat bed and returns the eye frame moved into that plane.
   */
  protected makeEyeBed(e: EyeFrame): EyeFrame {
    const margin = 3
    const r0 = Math.min(e.a, e.b)
    // Samples over the opening and the fully flat margin around it.
    const xs: number[] = []
    const ys: number[] = []
    const hs: number[] = []
    const NA = 48
    // Each ring starts its search from the ring inside it.
    const guess = new Float64Array(NA)
    for (const sc of [0, 0.35, 0.65, 0.88, 1, 1 + margin / r0]) {
      for (let i = 0; i < (sc === 0 ? 1 : NA); i++) {
        const [X, Y] = this.eyeShape((2 * Math.PI * i) / NA)
        const x = e.a * sc * X
        const y = e.b * sc * Y
        const h = this.heightAlong(e.center, e.normal, e.e1, e.e2, x, y, sc === 0 ? undefined : guess[i])
        if (sc === 0) guess.fill(h)
        else guess[i] = h
        xs.push(x)
        ys.push(y)
        hs.push(h)
      }
    }
    // Normal equations for h = k0 + k1 x + k2 y.
    let s1 = 0, sx = 0, sy = 0, sxx = 0, sxy = 0, syy = 0, sh = 0, sxh = 0, syh = 0
    for (let i = 0; i < xs.length; i++) {
      const x = xs[i]
      const y = ys[i]
      const h = hs[i]
      s1 += 1
      sx += x
      sy += y
      sxx += x * x
      sxy += x * y
      syy += y * y
      sh += h
      sxh += x * h
      syh += y * h
    }
    const [k0, k1, k2] = solve3([s1, sx, sy, sx, sxx, sxy, sy, sxy, syy], [sh, sxh, syh]) ?? [hs[0], 0, 0]
    const n = normalize(add(e.normal, add(scale(e.e1, -k1), scale(e.e2, -k2))), e.normal)
    const c = add(e.center, scale(e.normal, k0))
    const e2 = normalize(sub(e.e2, scale(n, dot(e.e2, n))), e.e2)
    const e1 = normalize(cross(e2, n), e.e1)
    // Outline radius by angle.
    const rOut = new Float64Array(EYE_BED_BINS).fill(-1)
    const NS = 1440
    for (let i = 0; i < NS; i++) {
      const [X, Y] = this.eyeShape((2 * Math.PI * i) / NS)
      const x = e.a * X
      const y = e.b * Y
      const f = ((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * EYE_BED_BINS
      const k = Math.round(f) % EYE_BED_BINS
      rOut[k] = Math.max(rOut[k], h2(x, y))
    }
    for (let k = 0; k < EYE_BED_BINS; k++) {
      if (rOut[k] >= 0) continue
      let a = k
      let b = k
      while (rOut[(a + EYE_BED_BINS - 1) % EYE_BED_BINS] < 0 && a > k - EYE_BED_BINS) a--
      while (rOut[(b + 1) % EYE_BED_BINS] < 0 && b < k + EYE_BED_BINS) b++
      rOut[k] = Math.max(rOut[(a + EYE_BED_BINS - 1) % EYE_BED_BINS], rOut[(b + 1) % EYE_BED_BINS])
    }
    // How far the head strays from the plane sets how deep the bed reaches and how gently it
    // blends back: in each direction, wide enough that the blend adds a slope of about 1 at most.
    const plane = (x: number, y: number) => k0 + k1 * x + k2 * y
    let dev = 0
    for (let i = 0; i < xs.length; i++) dev = Math.max(dev, Math.abs(hs[i] - plane(xs[i], ys[i])))
    const fall = new Float64Array(EYE_BED_FALL_BINS)
    for (let k = 0; k < EYE_BED_FALL_BINS; k++) {
      const phi = (2 * Math.PI * k) / EYE_BED_FALL_BINS
      const r = this.bedLookup(rOut, phi)
      let drop = 0
      let guess: number | undefined
      for (let o = margin + 4; o <= margin + EYE_BED_FALL_MAX; o += 4) {
        const x = (r + o) * Math.cos(phi)
        const y = (r + o) * Math.sin(phi)
        const h = this.heightAlong(e.center, e.normal, e.e1, e.e2, x, y, guess)
        // Past the side of the head the line misses it: nothing further out to blend.
        if (h > 55 || (guess !== undefined && Math.abs(h - guess) > 12)) break
        guess = h
        drop = Math.max(drop, Math.abs(h - plane(x, y)))
      }
      fall[k] = clamp(2.5 * drop, EYE_BED_FALL_MIN, EYE_BED_FALL_MAX)
      dev = Math.max(dev, drop)
    }
    for (let pass = 0; pass < 3; pass++) {
      const f0 = Float64Array.from(fall)
      for (let k = 0; k < EYE_BED_FALL_BINS; k++) {
        fall[k] = (f0[(k + EYE_BED_FALL_BINS - 1) % EYE_BED_FALL_BINS] + 2 * f0[k] + f0[(k + 1) % EYE_BED_FALL_BINS]) / 4
      }
    }
    const fallMax = Math.max(...fall)
    const depth = dev + 8
    // Fade out toward the middle of the face, over most of the way from the opening to it.
    let inner = Infinity
    for (let i = 0; i < 96; i++) {
      const [X, Y] = this.eyeShape((2 * Math.PI * i) / 96)
      inner = Math.min(inner, c[0] + e1[0] * e.a * X + e2[0] * e.b * Y)
    }
    const midFade = clamp(inner - margin, 6, 40)
    const R = e.reach + margin + fallMax
    const D = depth + EYE_BED_DEPTH_FADE
    const ext = h2(R, D)
    this.bed = { c, n, e1, e2, rOut, margin, fall, fallMax, midFade, depth, lo: [c[0] - ext, c[1] - ext, c[2] - ext], hi: [c[0] + ext, c[1] + ext, c[2] + ext] }
    return { ...e, center: c, normal: n, e1, e2, param: this.project(c, e.param, 12) }
  }


  /** Point on the sculpted volume (before the small features). */
  protected hull(z: number, theta: number): Vec3 {
    const w = this.wOfZ(z)
    const fi = w * (NW - 1)
    const i1 = clamp(Math.floor(fi), 0, NW - 2)
    const t = fi - i1
    let th = theta % (2 * Math.PI)
    if (th > Math.PI) th -= 2 * Math.PI
    if (th < -Math.PI) th += 2 * Math.PI
    const sign = th < 0 ? -1 : 1
    const a = Math.abs(th)
    const fj = (a / Math.PI) * (NT - 1)
    const j1 = clamp(Math.floor(fj), 0, NT - 2)
    const s = fj - j1
    const jj = (j: number) => (j < 0 ? -j : j > NT - 1 ? 2 * (NT - 1) - j : j)
    const j0 = jj(j1 - 1)
    const j2 = j1 + 1
    const j3 = jj(j1 + 2)
    const R = this.rT
    const row = (i: number) => {
      const ii = clamp(i, 0, NW - 1) * NT
      return cr(R[ii + j0], R[ii + j1], R[ii + j2], R[ii + j3], s)
    }
    const r = Math.max(0, cr(row(i1 - 1), row(i1), row(i1 + 1), row(i1 + 2), t))
    const { cy, gw, gh } = this.guides(w)
    let dx = gw * Math.sin(a)
    let dy = gh * Math.cos(a)
    const l = h2(dx, dy)
    dx /= l
    dy /= l
    return [sign * r * dx, cy + r * dy, z]
  }

  /** Surface parameters of a point on (or near) the surface. */
  /**
   * Distance of q from the slice centre minus the surface's, along the same slice
   * ray: negative inside the head, positive outside (not a true distance).
   */
  radialOffset(q: Vec3): number {
    // Flat eye beds move points along the bed's normal, out of their slice: measure against the
    // head before the bed instead, at the point the bed moved here.
    if (this.bed) q = this.unflatten(q, this.bed)
    const z = clamp(q[2], this.zBack, this.zFront)
    const { cy, gw, gh } = this.guides(this.wOfZ(z))
    const p = this.featured(z, Math.atan2(q[0] / gw, (q[1] - cy) / gh))
    return h2(q[0], q[1] - cy) - h2(p[0], p[1] - cy)
  }

  paramOf(q: Vec3): SurfaceParam {
    if (this.bed) q = this.unflatten(q, this.bed)
    const z = clamp(q[2], this.zBack, this.zFront)
    const { cy, gw, gh } = this.guides(this.wOfZ(z))
    return { z, theta: Math.atan2(q[0] / gw, (q[1] - cy) / gh) }
  }

  /** Fast evaluation of a whole ring of points at one z (used for render meshes). */
  ring(z: number, thetas: ArrayLike<number>, out: Float32Array, offset: number): void {
    for (let i = 0; i < thetas.length; i++) {
      const q = this.point(z, thetas[i])
      const o = offset + i * 3
      out[o] = q[0]
      out[o + 1] = q[1]
      out[o + 2] = q[2]
    }
  }

  /** Outward normal of the final surface. */
  normal(z: number, theta: number): Vec3 {
    const p0 = this.point(z, theta)
    const dz = z - this.zBack > 1.5 ? -0.6 : 0.6
    const pz = this.point(z + dz, theta)
    const pt = this.point(z, theta + 0.012)
    const Fz = scale(sub(pz, p0), 1 / dz)
    const Ft = sub(pt, p0)
    if (h3(Ft[0], Ft[1], Ft[2]) < 1e-7) return z > 0 ? [0, 0, 1] : [0, 0, -1]
    return normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
  }

  // ------------------------------------------------------------ v <-> z maps
  vOfZ(z: number): number {
    const zt = this.zTable
    if (z >= zt[0]) return 0
    if (z <= zt[zt.length - 1]) return 1
    let lo = 0
    let hi = zt.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (zt[mid] > z) lo = mid
      else hi = mid
    }
    const t = (z - zt[lo]) / (zt[hi] - zt[lo])
    return this.vTable[lo] + (this.vTable[hi] - this.vTable[lo]) * t
  }

  zOfV(v: number): number {
    const vt = this.vTable
    if (v <= 0) return this.zFront
    if (v >= 1) return this.zBack
    let lo = 0
    let hi = vt.length - 1
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1
      if (vt[mid] < v) lo = mid
      else hi = mid
    }
    const t = (v - vt[lo]) / Math.max(1e-12, vt[hi] - vt[lo])
    return this.zTable[lo] + (this.zTable[hi] - this.zTable[lo]) * t
  }

  /** Surface point from parameter-space coordinates (u = theta, v). */
  evalUV(u: number, v: number): Vec3 {
    return this.point(this.zOfV(v), u)
  }

  // ----------------------------------------------------------- locators
  /** Theta on the left half (0..PI) of the slice at z where y equals target. */
  sideLocate(z: number, y: number): number {
    if (y >= this.point(z, 0)[1]) return 0
    if (y <= this.point(z, Math.PI)[1]) return Math.PI
    let lo = 0
    let hi = Math.PI
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      if (this.point(z, mid)[1] > y) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }

  /** Theta on the upper-left quarter (0..PI/2) where x equals target. */
  topLocate(x: number, z: number): number {
    const xmax = this.point(z, Math.PI / 2)[0]
    if (x >= xmax) return Math.PI / 2
    let lo = 0
    let hi = Math.PI / 2
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      if (this.point(z, mid)[0] < x) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }

  /** Lower-left quarter (PI/2..PI) theta where x equals the target half width. */
  bottomLocate(x: number, z: number): number {
    const xmax = this.point(z, Math.PI / 2)[0]
    if (x >= xmax) return Math.PI / 2
    let lo = Math.PI / 2
    let hi = Math.PI
    for (let i = 0; i < 40; i++) {
      const mid = (lo + hi) / 2
      if (this.point(z, mid)[0] > x) lo = mid
      else hi = mid
    }
    return (lo + hi) / 2
  }

  /**
   * Front-most surface point whose front-view projection is (x, y).
   * Falls back to the closest silhouette point when (x, y) misses the head.
   *
   * This is the first hit from the front: where a cheek (or any part) stands in front of the
   * snout or the eye line seen from the front, the point lands on it. `field`, when given, is
   * searched instead of the whole volume: a part of the base's volume such as the snout and
   * nose alone (it should lie inside the head). The result is then the (z, theta) of that part's
   * first hit; where the part is covered by another, `point(z, theta)` is the head's surface at
   * that depth in that direction. When (x, y) misses the part, the whole head is searched as
   * without `field`. Without `field` this is classic's arithmetic.
   */
  frontLocate(x: number, y: number, field?: Field): SurfaceParam {
    const z0 = this.zFront + 40
    const f: Field = field ?? ((a, b, c) => this.field(a, b, c))
    const t = this.march(f, x, y, z0, 0, 0, -1, z0 - this.zBack + 40)
    if (t !== null) return this.paramOf([x, y, z0 - t])
    if (field) return this.frontLocate(x, y)
    // Missed: closest point of the front half in the front view.
    let best = { z: this.zFront, theta: 0, d: Infinity }
    for (let i = 1; i < 60; i++) {
      const z = lerp(this.zFront, this.zBack, (i / 60) * 0.7)
      for (let k = 0; k <= 64; k++) {
        const th = -Math.PI + (2 * Math.PI * k) / 64
        const q = this.point(z, th)
        const d = h2(q[0] - x, q[1] - y)
        if (d < best.d) best = { z, theta: th, d }
      }
    }
    return { z: best.z, theta: best.theta }
  }


  /**
   * Closest final-surface parameters to a 3D point (Gauss-Newton, warm start).
   */
  project(target: Vec3, guess: SurfaceParam, iterations = 8): SurfaceParam {
    let z = guess.z
    let th = guess.theta
    for (let it = 0; it < iterations; it++) {
      const p0 = this.point(z, th)
      const hz = z - this.zBack > 2 ? -0.5 : 0.5
      const Fz = scale(sub(this.point(z + hz, th), p0), 1 / hz)
      const Ft = scale(sub(this.point(z, th + 0.004), p0), 1 / 0.004)
      const r = sub(target, p0)
      const a = dot(Fz, Fz)
      const b = dot(Fz, Ft)
      const d = dot(Ft, Ft)
      const e = dot(Fz, r)
      const f = dot(Ft, r)
      const det = a * d - b * b
      if (Math.abs(det) < 1e-12) break
      let dzz = (e * d - b * f) / det
      let dth = (a * f - b * e) / det
      // Damp large steps
      const stepLen = h2(dzz, dth * 100)
      if (stepLen > 40) {
        dzz *= 40 / stepLen
        dth *= 40 / stepLen
      }
      z = clamp(z + dzz, this.zBack + 0.01, this.zFront - 0.01)
      th = th + dth
      if (Math.abs(dzz) < 1e-3 && Math.abs(dth) < 1e-5) break
    }
    return { z, theta: th }
  }

  /** Tangent frame at a surface point: e1 roughly horizontal (toward +X), e2 roughly up. */
  tangentFrame(param: SurfaceParam): { center: Vec3; normal: Vec3; e1: Vec3; e2: Vec3 } {
    const center = this.point(param.z, param.theta)
    const n = this.normal(param.z, param.theta)
    const up: Vec3 = [0, 1, 0]
    const e2 = normalize(sub(up, scale(n, dot(up, n))), [0, 0, -1])
    let e1 = normalize(cross(e2, n), [1, 0, 0])
    if (e1[0] < 0 || (Math.abs(e1[0]) < 1e-6 && e1[2] < 0)) e1 = scale(e1, -1)
    return { center, normal: n, e1, e2 }
  }

  protected computeEyeFrame(param: SurfaceParam): EyeFrame {
    const p = this.p
    const fr = this.tangentFrame(param)
    const center = fr.center
    const n = fr.normal
    let e1 = fr.e1
    let e2 = fr.e2
    const t = p.eyeTilt * DEG
    const r1 = add(scale(e1, Math.cos(t)), scale(e2, Math.sin(t)))
    e2 = add(scale(e1, -Math.sin(t)), scale(e2, Math.cos(t)))
    e1 = r1
    const a = p.eyeSize / 2
    const b = (p.eyeSize * p.eyeAspect) / 2
    return { center, normal: n, e1, e2, a, b, reach: this.eyeOutline.reach(a, b), param }
  }

  /**
   * Unit eye-shape outline point for angle t (x along e1 toward the outer corner, y along e2),
   * centred on the opening's centroid. See `eyeShape.ts`.
   */
  eyeShape(t: number): [number, number] {
    return this.eyeOutline.at(t)
  }

  /** Where the muzzle top line meets the forehead: the most concave point of the top profile. */
  protected findStop(): number {
    const z0 = this.zFront - 0.25 * (this.zFront - this.zFace) - 5
    const z1 = this.zFace - 0.45 * this.C
    const n = 120
    const ys: number[] = []
    const zs: number[] = []
    for (let i = 0; i <= n; i++) {
      const z = lerp(z0, z1, i / n)
      zs.push(z)
      ys.push(this.point(z, 0)[1])
    }
    // Largest upward bend (second difference) along the top line.
    let best = -Infinity
    let zBest = this.zFace
    for (let i = 1; i < n; i++) {
      const bend = ys[i - 1] - 2 * ys[i] + ys[i + 1]
      if (bend > best) {
        best = bend
        zBest = zs[i]
      }
    }
    // A face without a real stop (no muzzle): fall back to the face line.
    return best > 0.05 ? zBest : this.zFace
  }

  // ----------------------------------------------------- derived info
  /** Height/width/length of the finished shell (mm). */
  dimensions(): { width: number; height: number; length: number } {
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (let i = 0; i <= 80; i++) {
      const z = lerp(this.zFront, this.zBack, i / 80)
      for (let k = 0; k < 48; k++) {
        const q = this.point(z, -Math.PI + (2 * Math.PI * k) / 48)
        minX = Math.min(minX, q[0])
        maxX = Math.max(maxX, q[0])
        minY = Math.min(minY, q[1])
        maxY = Math.max(maxY, q[1])
      }
    }
    return { width: maxX - minX, height: maxY - minY, length: this.zFront - this.zBack }
  }

  protected wearer?: { center: Vec3; radii: Vec3 }

  /**
   * Approximate size of the wearer's head, from circumference, and where it
   * sits: the wearer's head rests with a fixed padding gap to the inside of
   * the foam above it and behind it (then moved by the wearer offsets).
   */
  wearerHead(): { center: Vec3; radii: Vec3 } {
    if (this.wearer) return this.wearer
    const p = this.p
    const W = p.wearerCircumference / 3.5452
    const L = 1.25 * W
    const H = 1.45 * W
    const radii: Vec3 = [W / 2, H / 2, L / 2]
    const k = radii[0] / TEMPLATE_RADII[0]
    // Start straight under the top and in front of the back...
    let cy = this.topAt(this.zBack + WEARER_PADDING + p.foamThickness + L / 2) - p.foamThickness - WEARER_PADDING - H / 2
    let cz = this.backAt(cy) + p.foamThickness + WEARER_PADDING + L / 2
    // ...then settle so the closest foam above and behind is exactly the padding away.
    const cy0 = cy
    const cz0 = cz
    const inner = this.innerSamples()
    for (let it = 0; it < 8; it++) {
      let up = Infinity
      let back = Infinity
      for (let i = 0; i < inner.length; i += 3) {
        const lx = (inner[i] - 0) / k
        const ly = (inner[i + 1] - cy) / k
        const lz = (inner[i + 2] - cz) / k
        const r = Math.hypot(lx, ly, lz)
        if (r < 1e-6) continue
        const isUp = ly > 0.55 * r
        const isBack = -lz > 0.55 * r && ly > -0.3 * r
        if (!isUp && !isBack) continue
        const d = headSdf(lx, ly, lz) * k
        if (isUp) up = Math.min(up, d)
        if (isBack) back = Math.min(back, d)
      }
      if (!Number.isFinite(up) || !Number.isFinite(back)) break
      // Small steps, and never far from the first guess: a head too small for
      // the wearer has no resting place and must show up as a collision.
      const dy = clamp(up - WEARER_PADDING, -15, 15)
      const dz = clamp(back - WEARER_PADDING, -15, 15)
      cy = clamp(cy + dy, cy0 - WEARER_SETTLE, cy0 + WEARER_SETTLE)
      cz = clamp(cz - dz, cz0 - WEARER_SETTLE, cz0 + WEARER_SETTLE)
      if (Math.abs(dy) < 0.05 && Math.abs(dz) < 0.05) break
    }
    this.wearer = { center: [0, cy + p.wearerOffsetY, cz + p.wearerOffsetZ], radii }
    return this.wearer
  }

  /** Points on the inside of the foam (x, y, z), for placing the wearer. */
  protected innerSamples(): Float32Array {
    const t = this.p.foamThickness
    const nv = 36
    const nu = 40
    const out: number[] = []
    for (let j = 1; j < nv; j++) {
      const z = this.zOfV(j / nv)
      for (let i = 0; i <= nu; i++) {
        // The upper part of each slice is enough to find the top and back.
        const u = -0.65 * Math.PI + (1.3 * Math.PI * i) / nu
        const q = this.point(z, u)
        const n = this.normal(z, u)
        out.push(q[0] - n[0] * t, q[1] - n[1] * t, q[2] - n[2] * t)
      }
    }
    return new Float32Array(out)
  }


  /** Height of the top of the head (on the centre line) at z. */
  protected topAt(z: number): number {
    return this.point(clamp(z, this.zBack, this.zFront), 0)[1]
  }

  /** The rearmost point of the head's centre-line profile at height y. */
  protected backAt(y: number): number {
    const n = 120
    let prev = this.zBack
    for (let i = 1; i <= n; i++) {
      const z = lerp(this.zBack, this.zFront, i / n)
      const top = this.point(z, 0)[1]
      const bottom = this.point(z, Math.PI)[1]
      if (y <= top && y >= bottom) {
        // Refine between the last slice that missed and this one.
        let a = prev
        let b = z
        for (let k = 0; k < 12; k++) {
          const m = (a + b) / 2
          const inside = y <= this.point(m, 0)[1] && y >= this.point(m, Math.PI)[1]
          if (inside) b = m
          else a = m
        }
        return b
      }
      prev = z
    }
    return this.zBack
  }
}
