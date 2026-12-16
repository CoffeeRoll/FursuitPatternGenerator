import type { HeadParams } from './params'
import { EyeOutline } from './eyeShape'
import { TEMPLATE_RADII, headSdf } from './mannequin'
import { type Vec3, DEG, add, clamp, cross, dot, lerp, normalize, scale, smin, smoothstep, sub } from '../geometry/vec'

/**
 * Parametric head surface.
 *
 * The head is sculpted as a smooth volume: a rounded cranium, a tapered muzzle
 * with the lower jaw, cheek masses and a nose, joined with generous fillets
 * (smooth unions of signed distance fields). Small features (forehead dome,
 * brow ridge, eye sockets, whisker pads) are smooth displacements of that
 * field. Nothing is stuck on: every transition is rounded.
 *
 * The volume is then sampled back into a surface with the coordinates the
 * seams, markings and pattern pieces use: for every slice at depth z, rays
 * leave the slice centre and stop at the outer surface. The ray radius is
 * stored in a table and interpolated (bicubic), so the surface is smooth and
 * cheap to evaluate.
 *
 * Surface coordinates:
 *   z      : world Z of the slice (mm), zBack..zFront
 *   theta  : angle around the slice; 0 = top, +PI/2 = character's left (+X),
 *            +-PI = bottom centre line.
 *   v      : normalised arc-length coordinate along Z, 0 = nose tip, 1 = back.
 *
 * Parameter space (u = theta, v) is what seams, markings and pattern pieces are
 * drawn in. A counter-clockwise triangle in (u, v) maps to an outward facing
 * triangle on the surface.
 *
 * World axes: +Y up, +Z forward (out of the face), +X the character's left.
 */

export interface SurfaceParam {
  z: number
  theta: number
}

export interface EyeFrame {
  center: Vec3
  normal: Vec3
  /** Along the eye's long axis, pointing to the outer corner (tilt applied). */
  e1: Vec3
  /** Along the eye's short axis, pointing up (tilt applied). */
  e2: Vec3
  /** Half-width and half-height (mm): the eye-shape outline's units. */
  a: number
  b: number
  /** Farthest the opening reaches from its centre (mm); at least max(a, b). */
  reach: number
  param: SurfaceParam
}

export interface EarAnchor {
  point: Vec3
  normal: Vec3
  param: SurfaceParam
}

/** Smooth displacement: amplitude * (1 - d^2)^3 inside an ellipsoid. Mirrored ones use |x|. */
interface Bump {
  cx: number
  cy: number
  cz: number
  rx: number
  ry: number
  rz: number
  a: number
  mirror: boolean
}

interface Ellipsoid {
  cx: number
  cy: number
  cz: number
  rx: number
  ry: number
  rz: number
}

type Field = (x: number, y: number, z: number) => number

/** Gap (mm) the wearer's head rests at from the inside of the foam, above and behind. */
/** Angle of the mouth line around the head (from the top). */
export const THETA_MOUTH = 112 * DEG

export const WEARER_PADDING = 14
/** Largest narrowing (fraction of the width) of the lower head at full lower taper. */
const LOWER_TAPER = 0.3
/** How much full lower taper lifts the front of the underside (fraction of the half height). */
const UNDERSIDE_LIFT = 0.5
/** Fillet of fully defined cheeks, as a fraction of the soft one. */
const CHEEK_CRISP = 0.35
/** Up to this cheek definition the cheeks may run along the snout as before. */
const CHEEK_DEF_FREE = 0.25
/** How far (mm) the wearer may settle from straight under the top / in front of the back. */
const WEARER_SETTLE = 40

const h2 = (a: number, b: number) => Math.sqrt(a * a + b * b)
const h3 = (a: number, b: number, c: number) => Math.sqrt(a * a + b * b + c * c)
const softplus = (a: number, k: number) => (a > 8 * k ? a : a < -8 * k ? k * Math.exp(a / k) : k * Math.log1p(Math.exp(a / k)))

/** Intersection of two fields with a circular fillet of radius r on the edge. */
function roundMax(a: number, b: number, r: number): number {
  if (r <= 0) return Math.max(a, b)
  const u = Math.max(a + r, 0)
  const v = Math.max(b + r, 0)
  return Math.min(Math.max(a, b), -r) + h2(u, v)
}

/** Approximate signed distance to an axis-aligned ellipsoid. */
function ellipsoid(x: number, y: number, z: number, rx: number, ry: number, rz: number): number {
  const qx = x / rx
  const qy = y / ry
  const qz = z / rz
  const k0 = Math.sqrt(qx * qx + qy * qy + qz * qz)
  const k1 = Math.sqrt((qx / rx) ** 2 + (qy / ry) ** 2 + (qz / rz) ** 2)
  if (k1 < 1e-12) return -Math.min(rx, ry, rz)
  return (k0 * (k0 - 1)) / k1
}

/** Catmull-Rom interpolation. */
const cr = (p0: number, p1: number, p2: number, p3: number, t: number) =>
  p1 + 0.5 * t * (p2 - p0 + t * (2 * p0 - 5 * p1 + 4 * p2 - p3 + t * (3 * (p1 - p2) + p3 - p0)))

/** Table resolution: levels along the head (w) and ray angles over one half (theta 0..PI). */
const NW = 220
const NT = 121

/**
 * The ray-marched part of a head model: the costly bit of building one. Built in a worker and
 * passed back, it lets the main thread rebuild the same model in a fraction of the time.
 */
export interface HeadTables {
  zFront: number
  zBack: number
  rT: Float64Array
  cyT: Float64Array
  gwT: Float64Array
  ghT: Float64Array
}

export class HeadModel {
  readonly p: HeadParams
  // Cranium
  readonly A: number
  readonly B: number
  readonly C: number
  private readonly cranBox: number
  private readonly cranR: number
  // Muzzle
  private readonly wm0: number
  private readonly hm0: number
  private readonly ycm: number
  private readonly slope: number
  private readonly taper: number
  private readonly muzLen: number
  private readonly zTip0: number
  private readonly ycTip: number
  private readonly recede: number
  private readonly rTip: number
  private readonly muzBox: number
  readonly zFace: number
  readonly zFront: number
  readonly zBack: number
  readonly noseY: number
  private readonly zM0: number
  private readonly kStop: number

  private cheek: Ellipsoid | null = null
  private kCheek = 0
  private tuft: Ellipsoid | null = null
  private kTuft = 0
  private nose: Ellipsoid | null = null
  private noseTri = 0
  private bumps: Bump[] = []

  // Ray table
  private readonly rT: Float64Array
  private readonly cyT: Float64Array
  private readonly gwT: Float64Array
  private readonly ghT: Float64Array

  // v <-> z tables
  private readonly zTable: Float64Array
  private readonly vTable: Float64Array
  /** Approximate length of the longest meridian (mm). */
  readonly meridianLength: number

  // Located features
  /** The eye opening's outline (see `eyeShape`). */
  readonly eyeOutline: EyeOutline
  readonly eye: EyeFrame
  readonly ear: EarAnchor
  readonly cheekCenter: Vec3
  readonly cheekParam: SurfaceParam
  readonly zStop: number
  readonly zMouthCorner: number
  /** Where the seam behind the muzzle meets the mouth line (at or behind the mouth corner). */
  readonly zSeamCorner: number

  /** `tables`, when given, must come from a model with the same params (see `tables`). */
  constructor(params: HeadParams, tables?: HeadTables) {
    const p = params
    this.p = p
    this.A = p.headWidth / 2
    this.B = p.headHeight / 2
    this.C = p.headLength / 2
    this.cranBox = (1 - p.craniumRoundness) * 0.8
    this.cranR = 0.62 * Math.min(this.A, this.B, this.C)

    this.wm0 = p.muzzleWidth / 2
    this.hm0 = p.muzzleHeight / 2
    this.ycm = clamp(p.muzzleVertical, -0.68 * this.B, 0.35 * this.B)
    this.slope = Math.tan(p.muzzleSlope * DEG)
    this.taper = p.muzzleTaper
    this.muzBox = p.muzzleBoxiness * 0.85
    this.kStop = lerp(120, 18, p.stopSharpness)

    // Front of the cranium at muzzle height, where the muzzle comes out of the face.
    const cranOnly: Field = (x, y, z) => this.cran(x, y, z)
    this.zFace = this.marchZ(cranOnly, 0, this.ycm, this.C + 50, -1) ?? 0.7 * this.C
    const tipCenter = this.ycm + this.slope * p.muzzleLength
    this.noseY = tipCenter + this.hm0 * this.taper * 0.3
    const zCranAtNose = this.marchZ(cranOnly, 0, this.noseY, this.C + 50, -1) ?? this.zFace
    this.zTip0 = Math.max(this.zFace + p.muzzleLength, zCranAtNose + 14 + p.noseProtrusion * 0.3)
    this.muzLen = Math.max(1, this.zTip0 - this.zFace)
    this.ycTip = this.ycm + this.slope * this.muzLen
    this.zM0 = this.zFace - 0.55 * this.C
    this.recede = p.chinRecede * 1.25
    const tipHalf = Math.min(this.wm0, this.hm0) * this.taper
    this.rTip = clamp(lerp(6, 0.95 * tipHalf, p.muzzleTipRound), 3, Math.max(3, 0.8 * this.muzLen + 6))

    // ----- Cheeks, tufts and nose: placed on the cranium + muzzle -----
    const baseField: Field = (x, y, z) => smin(this.cran(x, y, z), this.muz(x, y, z), this.stopBlend(z))
    const zCheek = lerp(this.zFace - 0.6 * this.C, this.zFace + 0.05 * this.C, p.cheekForward)
    const cheekHit = this.marchX(baseField, p.cheekHeight, zCheek)
    const cheekBase: Vec3 = [cheekHit ?? this.A, p.cheekHeight, zCheek]
    if (p.cheekSize > 0.5) {
      const cr0 = p.cheekSpread
      const n = this.gradient(baseField, cheekBase)
      const rx = 0.78 * cr0
      const inset = rx - p.cheekSize
      const cz = cheekBase[2] - n[2] * inset
      // Cheeks fill out the sides; keep them well behind the end of the muzzle.
      // Defined cheeks are pads beside the root of the snout: they stop just behind the face,
      // since a crisp pad running along the snout leaves a ledge the snout pieces cannot cover.
      const tDef = smoothstep(CHEEK_DEF_FREE, CHEEK_DEF_FREE + 0.3, p.cheekDefinition)
      const zFrontCheek = lerp(this.zTip0 - 25, this.zFace - 10, tDef)
      const rz = clamp(zFrontCheek - cz, 0.45 * cr0, lerp(0.95, 0.75, tDef) * cr0)
      this.cheek = { cx: cheekBase[0] - n[0] * inset, cy: cheekBase[1] - n[1] * inset, cz, rx, ry: 0.7 * cr0, rz }
      // Definition tightens the fillet, so the cheeks read as pads rather than a wide jowl.
      this.kCheek = Math.min(0.55 * cr0, 1.8 * p.cheekSize + 10) * lerp(1, CHEEK_CRISP, p.cheekDefinition)
      if (p.cheekTuft > 0.01) {
        const size = p.cheekSize * p.cheekTuft * 1.2 + 16 * p.cheekTuft
        const tc = add(cheekBase, [0.1 * cr0, -0.3 * cr0, -0.8 * cr0])
        const tr: Vec3 = [0.42 * cr0, 0.34 * cr0, 0.6 * cr0]
        this.tuft = { cx: tc[0] - tr[0] + size, cy: tc[1], cz: tc[2], rx: tr[0], ry: tr[1], rz: tr[2] }
        this.kTuft = Math.min(0.5 * cr0, 1.5 * size + 8)
      }
    }
    this.cheekCenter = cheekBase
    {
      const W = p.noseWidth / 2
      const H = p.noseHeight / 2
      const muzOnly: Field = (x, y, z) => this.muz(x, y, z)
      const zn = this.marchZ(muzOnly, 0, this.noseY, this.zTip0 + 60, -1) ?? this.zTip0
      const rz = Math.max(W, H) * 0.75 + 4
      this.nose = { cx: 0, cy: this.noseY, cz: zn - rz + 2 + p.noseProtrusion * 0.9, rx: W * 1.05, ry: H * 1.05, rz }
      this.noseTri = p.noseShape
    }

    // ----- Whisker pads and forehead dome -----
    const preEye: Field = (x, y, z) => this.volume(x, y, z)
    if (this.muzLen > 20 && p.whiskerPads > 0.01) {
      const zw = lerp(this.zFace, this.zTip0, 0.62)
      const yw = this.ycm + this.slope * (zw - this.zFace) - 0.1 * this.hm0
      const xw = this.marchX(preEye, yw, zw) ?? this.wm0
      const len = Math.max(34, 0.45 * this.muzLen)
      this.bumps.push({ cx: xw, cy: yw, cz: zw, rx: 0.75 * this.wm0, ry: 0.8 * this.hm0, rz: len, a: p.whiskerPads * 15, mirror: true })
    }
    this.bumps.push({ cx: 0, cy: 0.55 * this.B, cz: 0.5 * this.C, rx: 0.66 * this.A, ry: 0.52 * this.B, rz: 0.6 * this.C, a: p.foreheadBulge, mirror: false })

    // ----- Eyes: brow ridge and socket around where the eye lands -----
    const zEyeHit = this.marchZ(preEye, p.eyeSpacing / 2, p.eyeHeight, this.zTip0 + 80, -1)
    const eyeBase: Vec3 = [p.eyeSpacing / 2, p.eyeHeight, zEyeHit ?? this.zFace]
    const es = p.eyeSize
    const eh = (es * p.eyeAspect) / 2
    this.bumps.push({
      cx: eyeBase[0],
      cy: eyeBase[1] + eh + 0.14 * es,
      cz: eyeBase[2] - 0.12 * es,
      rx: 0.78 * es,
      ry: 0.4 * es,
      rz: 0.6 * es,
      a: p.browRidge,
      mirror: true,
    })
    this.bumps.push({ cx: eyeBase[0], cy: eyeBase[1], cz: eyeBase[2], rx: 0.8 * es, ry: Math.max(eh * 1.5, 0.3 * es), rz: 0.6 * es, a: -p.eyeDepth, mirror: true })

    // ----- Extent along Z -----
    const field: Field = (x, y, z) => this.field(x, y, z)
    if (tables) {
      if (tables.rT.length !== NW * NT || tables.cyT.length !== NW) throw new Error('Head tables do not match this build')
      this.zFront = tables.zFront
      this.zBack = tables.zBack
      this.rT = tables.rT
      this.cyT = tables.cyT
      this.gwT = tables.gwT
      this.ghT = tables.ghT
    } else {
      const ySpan = this.B + Math.max(0, p.jawDrop) + 160
      this.zFront = this.extremeZ(field, this.zTip0 + p.noseProtrusion + 80, -1, this.noseY, ySpan)
      this.zBack = this.extremeZ(field, -this.C - 80, 1, 0, ySpan)

      // ----- Ray table -----
      this.rT = new Float64Array(NW * NT)
      this.cyT = new Float64Array(NW)
      this.gwT = new Float64Array(NW)
      this.ghT = new Float64Array(NW)
      this.buildTable(field)
    }

    // ----- Arc length table -----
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

    // ----- Final feature frames -----
    this.cheekParam = this.paramOf(this.point(zCheek, this.sideLocate(zCheek, p.cheekHeight)))
    this.eyeOutline = new EyeOutline(p)
    this.eye = this.computeEyeFrame(this.frontLocate(p.eyeSpacing / 2, p.eyeHeight))
    const zEar = clamp(p.earPosition * 0.6 * this.C, this.zBack + 20, this.zFront - 20)
    const earTheta = this.topLocate(p.earSpread, zEar)
    const earPoint = this.point(zEar, earTheta)
    this.ear = { point: earPoint, normal: this.normal(zEar, earTheta), param: { z: zEar, theta: earTheta } }

    this.zStop = this.findStop()
    // Seen from the front, the mouth ends about under the centre of the eye: walk forward
    // along the mouth line from where the muzzle meets the cheek until it is that far out.
    const zLow = this.zBack + 0.35 * (this.zFront - this.zBack)
    const zHigh = Math.max(zLow, this.zTip0 - 0.45 * this.muzLen)
    const zSeam = clamp(this.eye.param.z + 0.04 * this.C, zLow, this.zStop - 12)
    const eyeX = Math.abs(this.eye.center[0])
    let zm = zSeam
    while (zm < zHigh && Math.abs(this.point(zm, THETA_MOUTH)[0]) > eyeX) zm += 1
    this.zMouthCorner = clamp(zm + p.mouthCornerOffset, zLow, zHigh)
    // The seam behind the muzzle comes down to the mouth line further back, where the
    // muzzle meets the cheek.
    this.zSeamCorner = Math.min(clamp(zSeam + p.mouthCornerOffset, zLow, this.zStop - 12), this.zMouthCorner)
  }

  /** The ray-marched tables, to rebuild this model elsewhere with `new HeadModel(params, tables)`. */
  get tables(): HeadTables {
    return { zFront: this.zFront, zBack: this.zBack, rT: this.rT, cyT: this.cyT, gwT: this.gwT, ghT: this.ghT }
  }

  // ------------------------------------------------------------ volumes
  /** Cranium: an ellipsoid blended toward a rounded box, wider at the crown or jowls. */
  private cran(x: number, y: number, z: number): number {
    const p = this.p
    const yn = clamp(y / this.B, -1, 1)
    let fac = 1 + (p.upperHeadWidth - 1) * (yn > 0 ? yn * yn : 0) + (p.lowerHeadWidth - 1) * (yn < 0 ? yn * yn : 0)
    // Lower taper: the sides tuck in below the cheek line toward the neck opening.
    if (yn < 0) fac *= 1 - LOWER_TAPER * p.lowerTaper * smoothstep(0.05, 0.8, -yn)
    const xs = x / fac
    // Strong taper also lifts the underside toward the chin, so the jaw line runs up from the
    // neck to the snout instead of the skull's round bottom hanging below the jaw.
    const lift = UNDERSIDE_LIFT * smoothstep(0.45, 1, p.lowerTaper)
    const ys = lift > 0 && yn < 0 ? y * (1 + lift * smoothstep(-0.3 * this.C, this.C, z) * smoothstep(0, 0.5, -yn)) : y
    const dE = ellipsoid(xs, ys, z, this.A, this.B, this.C)
    if (this.cranBox <= 0) return dE
    const R = this.cranR
    const bx = Math.abs(xs) - this.A + R
    const by = Math.abs(ys) - this.B + R
    const bz = Math.abs(z) - this.C + R
    const dB = h3(Math.max(bx, 0), Math.max(by, 0), Math.max(bz, 0)) + Math.min(Math.max(bx, by, bz), 0) - R
    return dE + (dB - dE) * this.cranBox
  }

  /** Muzzle and lower jaw: a tapered tube from inside the face to the nose, rounded at the tip. */
  private muz(x: number, y: number, z: number): number {
    const s = z - this.zFace
    const tau = clamp(s / this.muzLen, 0, 1)
    const yc = this.ycm + this.slope * softplus(s, 12)
    // The muzzle widens where it runs into the face, so it flows into the cheeks.
    const flare = s < 0 ? 1 + 0.32 * smoothstep(0, 0.4 * this.C, -s) : 1
    const k = lerp(1, this.taper, tau) * flare
    const hw = this.wm0 * k
    // The nose bridge stays fairly straight; the jaw tapers up toward the chin.
    const hhT = this.hm0 * lerp(1, lerp(1, this.taper, 0.45), tau) * flare
    const hhB = Math.max(0.3 * hhT, this.hm0 * k + this.p.jawDrop * (1 - tau))
    const dy = y - yc
    const hh = dy > 0 ? hhT : hhB
    const ex = x / hw
    const ey = dy / hh
    const k0 = h2(ex, ey)
    const k1 = h2(ex / hw, ey / hh)
    let d = k1 > 1e-12 ? (k0 * (k0 - 1)) / k1 : -Math.min(hw, hh)
    if (this.muzBox > 0) {
      const R = 0.5 * Math.min(hw, hh)
      const qx = Math.abs(x) - hw + R
      const qy = Math.abs(dy) - hh + R
      const dR = h2(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - R
      d += (dR - d) * this.muzBox
    }
    // Front face, sloping back below the nose for the chin.
    const rc = this.recede
    const dF = (z - this.zTip0 + rc * softplus(this.ycTip - y, 8)) / Math.sqrt(1 + rc * rc)
    d = roundMax(d, dF, this.rTip)
    d = roundMax(d, this.zM0 - z, 0.4 * this.C)
    return d
  }

  private noseField(x: number, y: number, z: number): number {
    const n = this.nose!
    const yn = clamp((y - n.cy) / n.ry, -1, 1)
    const wx = 1 + this.noseTri * 0.38 * yn
    return ellipsoid(x / wx, y - n.cy, z - n.cz, n.rx, n.ry, n.rz)
  }

  /** Fillet between skull and muzzle: generous at the stop and cheeks, none toward the nose. */
  private stopBlend(z: number): number {
    const t = clamp((z - (this.zFace - 0.15 * this.C)) / (0.15 * this.C + 0.55 * this.muzLen), 0, 1)
    return lerp(this.kStop, 4, t * t * (3 - 2 * t))
  }

  private volume(x: number, y: number, z: number): number {
    let d = smin(this.cran(x, y, z), this.muz(x, y, z), this.stopBlend(z))
    const ax = Math.abs(x)
    const c = this.cheek
    if (c) d = smin(d, ellipsoid(ax - c.cx, y - c.cy, z - c.cz, c.rx, c.ry, c.rz), this.kCheek)
    const t = this.tuft
    if (t) d = smin(d, ellipsoid(ax - t.cx, y - t.cy, z - t.cz, t.rx, t.ry, t.rz), this.kTuft)
    if (this.nose) d = smin(d, this.noseField(x, y, z), 10)
    return d
  }

  /** Signed distance (approximate) to the head volume before the small features: negative inside. */
  field(x: number, y: number, z: number): number {
    return this.volume(x, y, z)
  }

  private bumpAt(x: number, y: number, z: number): number {
    let disp = 0
    for (const b of this.bumps) {
      const dx = ((b.mirror ? Math.abs(x) : x) - b.cx) / b.rx
      if (dx <= -1 || dx >= 1) continue
      const dy = (y - b.cy) / b.ry
      if (dy <= -1 || dy >= 1) continue
      const dz = (z - b.cz) / b.rz
      const d2 = dx * dx + dy * dy + dz * dz
      if (d2 >= 1) continue
      const f = 1 - d2
      disp += b.a * f * f * f
    }
    return disp
  }

  // ------------------------------------------------------------ marching
  /** Sphere-trace from (x0, y0, z0) along unit (dx, dy, dz); distance to the first crossing or null. */
  private march(f: Field, x0: number, y0: number, z0: number, dx: number, dy: number, dz: number, tMax: number): number | null {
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
  private refine(f: Field, x0: number, y0: number, z0: number, dx: number, dy: number, dz: number, t0: number, f0: number, t1: number, f1: number, tol = 1e-3): number {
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
  private marchZ(f: Field, x: number, y: number, zStart: number, dir: 1 | -1): number | null {
    const t = this.march(f, x, y, zStart, 0, 0, dir, 3 * (this.C + 300))
    return t === null ? null : zStart + dir * t
  }

  /** Surface x (left side) on the line (y, z), marching in from the side. */
  private marchX(f: Field, y: number, z: number): number | null {
    const x0 = this.A * 1.6 + 200
    const t = this.march(f, x0, y, z, -1, 0, 0, x0)
    return t === null ? null : x0 - t
  }

  private gradient(f: Field, q: Vec3): Vec3 {
    const h = 0.5
    const gx = f(q[0] + h, q[1], q[2]) - f(q[0] - h, q[1], q[2])
    const gy = f(q[0], q[1] + h, q[2]) - f(q[0], q[1] - h, q[2])
    const gz = f(q[0], q[1], q[2] + h) - f(q[0], q[1], q[2] - h)
    return normalize([gx, gy, gz], [1, 0, 0])
  }

  /** Front-most (dir = -1, marching backward from zStart) or back-most z of the centre plane. */
  private extremeZ(f: Field, zStart: number, dir: 1 | -1, yGuess: number, ySpan: number): number {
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
  private zOfW(w: number): number {
    return this.zFront - (this.zFront - this.zBack) * 0.5 * (1 - Math.cos(Math.PI * w))
  }

  private wOfZ(z: number): number {
    const c = clamp(1 - (2 * (this.zFront - z)) / (this.zFront - this.zBack), -1, 1)
    return Math.acos(c) / Math.PI
  }

  private buildTable(f: Field) {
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
  private rayRadius(f: Field, cy: number, z: number, dx: number, dy: number, rGuess: number, close = false): number {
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
  private guides(w: number): { cy: number; gw: number; gh: number } {
    const fi = w * (NW - 1)
    const i1 = clamp(Math.floor(fi), 0, NW - 2)
    const t = fi - i1
    const i0 = Math.max(0, i1 - 1)
    const i2 = i1 + 1
    const i3 = Math.min(NW - 1, i1 + 2)
    const g = (T: Float64Array) => cr(T[i0], T[i1], T[i2], T[i3], t)
    return { cy: g(this.cyT), gw: Math.max(0.1, g(this.gwT)), gh: Math.max(0.1, g(this.ghT)) }
  }

  /** Final surface point: the sculpted volume plus the small features along its normal. */
  point(z: number, theta: number): Vec3 {
    const b = this.hull(z, theta)
    const disp = this.bumpAt(b[0], b[1], b[2])
    if (disp === 0) return b
    const dz = z - this.zBack > 1 ? -0.4 : 0.4
    const pz = this.hull(z + dz, theta)
    const pt = this.hull(z, theta + 0.01)
    const Fz = scale(sub(pz, b), 1 / dz)
    const Ft = scale(sub(pt, b), 100)
    if (h3(Ft[0], Ft[1], Ft[2]) < 1e-6) return b
    const n = normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
    return [b[0] + n[0] * disp, b[1] + n[1] * disp, b[2] + n[2] * disp]
  }

  /** Point on the sculpted volume (before the small features). */
  private hull(z: number, theta: number): Vec3 {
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
    const z = clamp(q[2], this.zBack, this.zFront)
    const { cy, gw, gh } = this.guides(this.wOfZ(z))
    const p = this.point(z, Math.atan2(q[0] / gw, (q[1] - cy) / gh))
    return h2(q[0], q[1] - cy) - h2(p[0], p[1] - cy)
  }

  paramOf(q: Vec3): SurfaceParam {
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
   */
  frontLocate(x: number, y: number): SurfaceParam {
    const z0 = this.zFront + 40
    const t = this.march((a, b, c) => this.field(a, b, c), x, y, z0, 0, 0, -1, z0 - this.zBack + 40)
    if (t !== null) return this.paramOf([x, y, z0 - t])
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

  private computeEyeFrame(param: SurfaceParam): EyeFrame {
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
  private findStop(): number {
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

  private wearer?: { center: Vec3; radii: Vec3 }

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
  private innerSamples(): Float32Array {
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
  private topAt(z: number): number {
    return this.point(clamp(z, this.zBack, this.zFront), 0)[1]
  }

  /** The rearmost point of the head's centre-line profile at height y. */
  private backAt(y: number): number {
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
