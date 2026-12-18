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

/**
 * The upper lip line on the character's left side: from the mouth corner forward along the
 * muzzle, then in front as one curve of the :3, ending where the lip splits under the nose
 * (on the bottom centre line, a philtrum's length below the nose).
 */
export interface LipLine {
  /** Surface parameters from the mouth corner (first) to the split (last, theta = PI). */
  params: SurfaceParam[]
  /** First point of the front curve (the points before it run along the side of the muzzle). */
  frontStart: number
  /** Lowest point of the curve, seen from the front. */
  lobe: number
}

/** The upper lip: its line as a height over (|x|, z), and the pads and crease along it (see `lipDisp`). */
interface LipShape {
  /** The front curve seen from the front (see `lipLineAt`). */
  ySplit: number
  drop: number
  xLobe: number
  xJoin: number
  /** How far the outer arm of each curve climbs from the bottom of the lobe to `yJoin`. */
  arm: number
  yJoin: number
  /** Along the side the line runs from the front curve's outer height (at zJoin) to the mouth corner. */
  zCorner: number
  zJoin: number
  yCorner: number
  /** The pads and the crease fade in from the mouth corner to here. */
  zFade: number
  /** How far the pads reach above the line along the side and in front. */
  rSide: number
  rFront: number
  amp: number
  crease: number
  /** Half-width of the philtrum's groove between the two pads. */
  wPhil: number
  box: { x1: number; y0: number; y1: number; z0: number }
}

/** Options that change the head's shape beyond its parameters. */
export interface HeadOptions {
  /**
   * Shape the head flat around each eye opening, so a flat eye (printed on rigid sheet) sits
   * flush: inside the opening the surface is a plane fitted to the head there, and it blends
   * back into the head a little way outside. The eye frame then lies in that plane.
   */
  flatEyes?: boolean
}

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

export interface EarAnchor {
  point: Vec3
  normal: Vec3
  param: SurfaceParam
}

/**
 * Height of the upper lip line over (|x|, z), written to `out` as [y, dy/dx, dy/dz].
 *
 * Seen from the front the line is the :3: from the split under the nose (a narrow rounded peak
 * on the centre line) each half drops to its lowest point at xLobe and rises again to yJoin at
 * xJoin; further out it stays level. Seen from the side it runs from that level back to the
 * mouth corner. The two are simply added, so the line is one smooth function of the position:
 * the pads and the crease are built from the height above it, with no search for the nearest
 * point of the line (which is what used to put folds and facets into the lip).
 */
function lipLineAt(L: LipShape, ax: number, z: number, out: Float64Array): void {
  let y: number
  let yx: number
  if (ax < L.xLobe) {
    const t = ax / L.xLobe
    const m = 1 - t * t
    const m3 = m * m * m
    y = L.ySplit - L.drop * (1 - m3 * m)
    yx = (-8 * L.drop * t * m3) / L.xLobe
  } else if (ax < L.xJoin) {
    const k = Math.PI / (L.xJoin - L.xLobe)
    const t = k * (ax - L.xLobe)
    y = L.ySplit - L.drop + 0.5 * L.arm * (1 - Math.cos(t))
    yx = 0.5 * L.arm * k * Math.sin(t)
  } else {
    y = L.yJoin
    yx = 0
  }
  const span = L.zJoin - L.zCorner
  const t = clamp((z - L.zCorner) / span, 0, 1)
  const dy = L.yCorner - L.yJoin
  out[0] = y + dy * (1 - t * t * (3 - 2 * t))
  out[1] = yx
  out[2] = (-6 * dy * t * (1 - t)) / span
}

const LIP_TMP = new Float64Array(3)
/** Above the line the lip's climb starts rounded: over about twice LIP_SOFT (mm). The pads round out over LIP_RISE. */
/**
 * Where the lip line runs out to at the front with the mouth sliders at their defaults, below the
 * bottom of the nose (mm): philtrum 7 plus 0.3 of the lip curve 8.
 */
const LIP_STD_DROP = 9.4
/** The front of the lip line may sit this far above the mouth corner before the philtrum lengthens (mm). */
const LIP_CORNER_SLACK = 2
/** Most the philtrum lengthens by itself, as a share of the room between the nose and the chin. */
const LIP_SETTLE_MAX = 0.45
/**
 * The outer arm of each lip curve climbs this share of the curve's depth from the bottom of the
 * lobe (the line then runs on at that height), and never less than the second share.
 */
const LIP_ARM = 0.7
const LIP_ARM_MIN = 0.1
const LIP_SOFT = 2.5
const LIP_RISE = 6
/** The crease: how far up the lip its dip is gone (in the rounded height), and the lower lip's tuck below the line (mm). */
const LIP_CREASE = 8
const LIP_TUCK = 10
/** Share of the pads' height the philtrum's groove takes out on the centre line. */
const LIP_PHILTRUM = 0.75
/**
 * The pads and the crease grow from nothing at the nose's outline to their full height this far
 * outside it (as a share of the nose's size): the lip swells away from the nose instead of
 * standing against it like a step.
 */
const LIP_NOSE_CLEAR = 0.9
/** The lip pads keep this far behind the nose's frontmost point (mm). */
const LIP_BEHIND_NOSE = 2.5
/** The pads stand at most about this share of their nominal height (`amp`) above the snout. */
const LIP_PAD_MAX = 0.6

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

/**
 * The nose: a dome over a rounded-triangle outline, laid across the top-front corner of the
 * snout. Local coordinates of a point q: a = |x|, b = (q - e) . t up the nose's face (toward the
 * bridge), c = (q - e) . n out of it, with n = (0, sn, cs) and t = (0, cs, -sn).
 */
interface NoseSolid {
  ey: number
  ez: number
  sn: number
  cs: number
  /** Half width and half height of the outline. */
  W: number
  H: number
  /** Height of the dome above its base, and how deep the solid reaches below it. */
  D: number
  Din: number
  /** The base bends back with the sides of the snout: c + q a^2. */
  q: number
  /** The outline (see `noseOutlineShape`). */
  w: number
  g: number
  kb: number
  sa: number
  /** Fillet where the nose meets the snout, and a radius that holds the whole solid. */
  k: number
  rb: number
  /** The nose is a pad: nowhere further off the snout under it than this (mm, at its middle), eased in over `kc`. */
  cap: number
  kc: number
}

/** Where the dome of the nose is checked against the snout under it: (a / W, b / H). */
const NOSE_SAMPLES: [number, number][] = [
  [0, 0], [0, 0.3], [0, 0.6], [0, -0.3], [0, -0.6],
  [0.45, 0.3], [0.45, 0], [0.45, -0.3], [0.7, 0.4],
]

/**
 * Squared gauge of the nose outline at (ea, eb) = (a / W, b / H): 1 on the outline, growing in
 * proportion to the square of the distance from the centre. An ellipse blended (by `w`) with a
 * rounded shield: a flat top edge at eb = 1, two sides that would meet at eb = -g, and a short
 * bottom edge at eb = -1 that blunts the apex (`kb`; none when the sides meet there).
 */
export function noseGauge2(ea: number, eb: number, w: number, g: number, kb: number): number {
  const re2 = ea * ea + eb * eb
  if (w <= 0) return re2
  const t = eb > 0 ? eb : 0
  const b = eb < 0 ? -kb * eb : 0
  const sp = (ea * (1 + g) - eb) / g
  const sm = (-ea * (1 + g) - eb) / g
  const s1 = sp > 0 ? sp : 0
  const s2 = sm > 0 ? sm : 0
  return (1 - w) * re2 + w * Math.sqrt(t * t * t * t + b * b * b * b + s1 * s1 * s1 * s1 + s2 * s2 * s2 * s2)
}

/**
 * The nose outline for a `noseShape` value: 0 is an ellipse, toward 1 it turns into a shield
 * and then a triangle with a flat top and a narrow rounded apex. `sa` scales the width so the
 * outline stays `noseWidth` wide.
 */
export function noseOutlineShape(noseShape: number): { w: number; g: number; kb: number; sa: number } {
  const s = clamp(noseShape, 0, 1)
  const w = s * (2 - s)
  // Where the sides would meet below the centre: at the bottom edge itself for a full triangle.
  const g = lerp(1.45, NOSE_APEX, smoothstep(0.5, 1, s))
  const kb = Math.pow(Math.max(0, 1 - 2 / (g * g * g * g)), 0.25)
  let sa = 0
  for (let i = 1; i < 96; i++) {
    const psi = (Math.PI * i) / 96
    const ea = Math.sin(psi)
    sa = Math.max(sa, ea / Math.sqrt(noseGauge2(ea, Math.cos(psi), w, g, kb)))
  }
  return { w, g, kb, sa }
}

/** Width of the fillet between nose and snout, as a share of the nose's smaller half-size. */
const NOSE_FILLET = 0.14
/** The most a nose stands off the snout, as a share of its smaller half-size: beyond that it would be a ball on a stalk. */
const NOSE_LIFT_MAX = 0.65
/** How much thinner the pad of the nose is at its rim than at its middle. */
const NOSE_CROWN = 0.6
/** The furthest the snout may have fallen away at the nose's widest, as a share of the half width, before the nose is narrowed to fit. */
const NOSE_WRAP = 0.4
/** The steepest the front of the snout leans back under the nose (rise over run): about 27 degrees. */
const RAKE_MAX = 0.5
/** How much of that lean is there a little way below the cone's rounded point, where it matters. */
const RAKE_GRIP = 0.85

/** The sides of a full triangle meet in a rounded apex exactly at the bottom of the outline. */
const NOSE_APEX = Math.pow(2, 0.25)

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
const dist3 = (a: Vec3, b: Vec3) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)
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
  /** Below this height the front of the snout recedes toward the chin (the bottom of the upper lip). */
  private readonly yRecede: number
  /** Least depth of the lower jaw below the tip's centre line near the front, to leave a chin under the lip. */
  private readonly hhChin: number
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
  private nose: NoseSolid | null = null
  /** The front of the snout leans back below the nose: slope and the height where it starts. */
  private readonly rake: number
  /** The furthest the nose can face upward on this snout (radians), see the constructor. */
  private readonly tiltMax: number
  private readonly rakeSoft: number
  private readonly yRake: number
  private bed: EyeBed | null = null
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
  /** The upper lip line (left side), apart from the nose. */
  readonly lip: LipLine
  private lipShape: LipShape | null = null
  /** How much longer than the slider's value the philtrum is, so the mouth does not run downhill to its corner (mm). */
  lipSettle = 0

  /** `tables`, when given, must come from a model with the same params (see `tables`). */
  constructor(params: HeadParams, tables?: HeadTables, opts: HeadOptions = {}) {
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
    // The snout keeps the length it had when the nose sat on its front: the tip stays clear of
    // the skull at that height.
    const yNoseRef = tipCenter + this.hm0 * this.taper * 0.45
    const zCranAtNose = this.marchZ(cranOnly, 0, yNoseRef, this.C + 50, -1) ?? this.zFace
    this.zTip0 = Math.max(this.zFace + p.muzzleLength, zCranAtNose + 14 + p.noseProtrusion * 0.3)
    this.muzLen = Math.max(1, this.zTip0 - this.zFace)
    this.ycTip = this.ycm + this.slope * this.muzLen
    this.zM0 = this.zFace - 0.55 * this.C
    this.recede = p.chinRecede * 1.25
    const tipHalf = Math.min(this.wm0, this.hm0) * this.taper
    this.rTip = clamp(lerp(6, 0.95 * tipHalf, p.muzzleTipRound), 3, Math.max(3, 0.8 * this.muzLen + 6))
    {
      // The tip of the snout in profile: the nose caps the top-front corner; below it the front
      // leans back a little past the upper lip (the philtrum and the lip's curves), so the lip
      // stays behind the nose; the lower lip and chin are below that, receding, and the lower jaw
      // reaches down far enough near the tip to leave room for them.
      // The snout's own frontmost point has to lie under the nose, not below it: a spot of bare
      // snout facing straight ahead cannot be tabulated (see below), and the nose would sit above
      // the tip rather than on it. On a tight corner the nose spans the whole rounding. On a big
      // round tip a small nose only covers part of it, so there the front below the nose leans
      // back more (the rounding's frontmost point moves up under the nose), and past the steepest
      // lean we allow the nose stops climbing: a small nose on a big dome cannot face far up.
      const noseHalf = p.noseHeight / 2 - (NOSE_FILLET * Math.min(p.noseWidth, p.noseHeight)) / 2
      const cover = Math.asin(Math.min(1, (0.55 * noseHalf) / this.rTip))
      this.tiltMax = Math.atan(RAKE_GRIP * RAKE_MAX) + cover
      const tau = Math.min(p.noseTilt * DEG, this.tiltMax)
      const yTopTip = this.ycTip + this.hm0 * lerp(1, this.taper, 0.45)
      // About where the nose ends on the front (its top end is on the bridge, or on the
      // rounding of the tip when the nose faces forward).
      const noseLow = yTopTip - this.rTip * Math.max(0, 1 - Math.sin(tau + 25 * DEG)) - p.noseHeight * Math.cos(tau)
      const lipLow = noseLow - p.philtrumLength - p.lipCurve
      this.hhChin = clamp(this.ycTip - (lipLow - 0.4 * p.noseHeight), 0, 1.1 * this.hm0)
      const hhB = Math.max(this.hm0 * this.taper, this.hhChin)
      this.yRecede = Math.min(this.ycTip, Math.max(lipLow, this.ycTip - 0.8 * hhB))
      // The front of the snout is a shallow cone with its (rounded) point under the middle of the
      // nose: everything that shows of it leans back from the nose, the lip pads below it and to
      // its sides stay behind it, and no part of the front stands square to the head's long axis
      // (the surface is tabulated in slices across that axis, which cannot hold such a face).
      this.rake = Math.max(clamp(0.4 * this.recede, 0.14, 0.22), Math.tan(tau - cover) / RAKE_GRIP)
      this.yRake = noseLow + 0.5 * p.noseHeight * Math.cos(tau)
      this.rakeSoft = 0.15 * p.noseHeight
    }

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
    this.noseY = this.placeNose()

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
    if (opts.flatEyes) this.eye = this.makeEyeBed(this.eye)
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
    this.lip = this.buildLip()
  }

  // ------------------------------------------------------------ upper lip
  /**
   * The upper lip line, drawn the way it reads from the front: the lip splits a philtrum's
   * length below the nose, each half curves down and out (the :3) and rises again, then the
   * line runs back along the side of the muzzle to the mouth corner. The line is where the
   * sculpted volume has the height `lipLineAt` gives, so the crease (see `lipDisp`, which uses
   * the same function) lies exactly on it. Also sets up the pads above it.
   */
  private buildLip(): LipLine {
    const p = this.p
    const H = p.noseHeight / 2
    const zMC = this.zMouthCorner
    const tMo = THETA_MOUTH
    const tmp = LIP_TMP
    const yNose = this.hull(this.noseEdgeZ(Math.PI), Math.PI)[1]
    // Room below the nose: down to the chin under the front half of the snout.
    let yFloor = Infinity
    for (let k = 0; k <= 24; k++) yFloor = Math.min(yFloor, this.point(lerp(this.zFront - 1, lerp(zMC, this.zFront, 0.5), k / 24), Math.PI)[1])
    const room = Math.max(6, yNose - yFloor)
    // The mouth runs level or uphill to its corner, not downhill: with the nose up on the top-front
    // edge, a philtrum of the slider's length alone leaves the front of the line well above the
    // corner on a deep snout, and seen from the front the ends of the mouth hook down (a frown). So
    // the philtrum is longer by as much as the line at the sliders' default values would sit above
    // the corner; the Philtrum and Lip curve sliders move the line about that level as before. It
    // never takes room from the two curves, nor more of the chin than the sliders could: on a short
    // snout, whose chin at the front is higher than the mouth corner, the line still runs downhill.
    const P0 = Math.min(p.philtrumLength, 0.4 * room)
    const D = Math.min(p.lipCurve, Math.max(0, 0.75 * room - P0))
    const excess = yNose - LIP_STD_DROP - LIP_CORNER_SLACK - this.hull(zMC, tMo)[1]
    const settle = clamp(excess, 0, Math.max(0, Math.min(LIP_SETTLE_MAX * room, 0.75 * room - P0 - D)))
    this.lipSettle = settle
    const P = P0 + settle
    const ySplit = yNose - P
    // Where the chin leaves the philtrum too little room for that (a short snout whose mouth
    // corner is lower than its chin at the front), the rest comes out of the outer arm of each
    // curve: it climbs less from the bottom of the lobe, down to a small rest so the mouth still
    // reads as a 3, and the line runs out level instead of over a crest and down to the corner.
    const arm = LIP_ARM * D - clamp(excess - settle, 0, (LIP_ARM - LIP_ARM_MIN) * D)
    const yJoin = ySplit - D + arm

    // The front curve stays on the part of the muzzle that faces forward.
    const faceEdge = (y: number): number => {
      const c = this.frontLocate(0.01, y)
      let best = 0
      for (let z = c.z - 0.5; z > zMC; z -= 1.5) {
        const th = this.sideLocate(z, y)
        if (th <= 1e-6 || th >= Math.PI - 1e-6) continue
        if (this.normal(z, th)[2] < 0.2) break
        best = Math.max(best, this.point(z, th)[0])
      }
      return best
    }
    const xJoin = Math.max(6, Math.min(1.1 * p.noseWidth * p.lipWidth, 0.95 * faceEdge(yJoin)))
    // The bottom of each curve must still be on the front of the snout at its own height.
    const xLobe = Math.max(3, Math.min(0.5 * p.noseWidth * p.lipWidth, 0.55 * xJoin, 0.8 * faceEdge(ySplit - D)))

    const L: LipShape = {
      ySplit,
      drop: D,
      xLobe,
      xJoin,
      arm,
      yJoin,
      zCorner: zMC,
      zJoin: zMC + 1,
      yCorner: yJoin,
      zFade: zMC + 1,
      rSide: 0.45 * this.hm0,
      rFront: 10,
      amp: 0,
      crease: 0,
      wPhil: clamp(0.45 * xLobe, 3, 9),
      box: { x1: 0, y0: 0, y1: 0, z0: zMC - 4 },
    }
    /** Height of the surface point above the line (0 on the line). */
    const above = (z: number, theta: number): number => {
      const q = this.hull(z, theta)
      lipLineAt(L, Math.abs(q[0]), q[2], tmp)
      return q[1] - tmp[0]
    }

    // Front curve, from the split outward.
    // It ends early where the muzzle turns away to the side (seen from the front a narrow snout
    // runs out of front before the curve does); the side part carries on from there.
    const front: SurfaceParam[] = []
    const NF = 32
    let xEnd = xJoin
    for (let k = 0; k <= NF; k++) {
      const t = k / NF
      const x = t <= 0.5 ? xLobe * Math.pow(2 * t, 1.5) : xLobe + (xJoin - xLobe) * (2 * t - 1)
      lipLineAt(L, x, 1e9, tmp)
      const loc = this.frontLocate(Math.max(0.01, x), tmp[0])
      const q: SurfaceParam = { z: loc.z, theta: k === 0 ? Math.PI : Math.abs(loc.theta) }
      if (k > 2) {
        const prev = front[front.length - 1]
        // ... or where it would pass behind the mouth corner (a very wide lip on a short
        // snout): the line ends at the corner.
        if (q.z < prev.z - 6 || q.z < zMC || this.normal(q.z, q.theta)[2] < 0.25) break
      }
      front.push(q)
      xEnd = x
    }
    const nf = front.length - 1

    // The side: behind the whole front curve the line leaves its level for the mouth corner's.
    const corner = this.hull(zMC, tMo)
    lipLineAt(L, corner[0], 1e9, tmp)
    L.yCorner = corner[1] - tmp[0] + yJoin
    let zFrontMin = Infinity
    for (const q of front) zFrontMin = Math.min(zFrontMin, q.z)
    // Never steeper than about 2 in 1, however close the corner is to the front.
    L.zJoin = zMC + Math.max(4, zFrontMin - zMC, 0.75 * Math.abs(L.yCorner - yJoin))
    // Put the front points on the line as it is now (they move only where the corner is so far
    // forward that the side's change of height reaches the front curve).
    for (let k = 0; k <= nf; k++) {
      let z = Math.min(front[k].z, this.zFront - 0.05)
      let th = front[k].theta
      for (let it = 0; it < 4; it++) {
        const f = above(z, th)
        if (Math.abs(f) < 0.005) break
        const hz = z + 0.25 < this.zFront - 0.02 ? 0.25 : -0.25
        const fz = (above(z + hz, th) - f) / hz
        let ft = 0
        let r = 1
        if (k > 0) {
          const ht = 0.004
          r = Math.max(1, dist3(this.hull(z, th), this.hull(z, th - ht)) / ht)
          ft = (above(z, th - ht) - f) / (-ht * r)
        }
        const g2 = fz * fz + ft * ft
        if (g2 < 1e-9) break
        z = clamp(z + clamp((-f * fz) / g2, -3, 3), zMC, this.zFront - 0.05)
        th = clamp(th + clamp((-f * ft) / g2, -3, 3) / r, 0.05, Math.PI)
      }
      front[k] = { z, theta: k === 0 ? Math.PI : th }
    }
    const join = front[nf]
    const side: SurfaceParam[] = [{ z: zMC, theta: tMo }]
    const NS = 28
    // A slice ahead of the rearmost point of the front curve cuts that curve as well as the line
    // behind it. That happens when the curves end in the middle of the snout's front (a narrow
    // nose on a wide snout: the bottoms of the two lobes then lie further down the front, and so
    // further back, than the ends of the curves). There the line carries on outward from the end
    // of the curve, which is the crossing above that end's own angle round the slice.
    let zCut = Infinity
    for (const q of front) zCut = Math.min(zCut, q.z)
    if (join.z > zMC + 4) {
      let th = tMo
      for (let k = 1; k < NS; k++) {
        // Closer together toward the front, where the line turns the corner of the snout.
        const t = k / NS
        const z = lerp(zMC, join.z, 1 - (1 - t) * (1 - t))
        const cutsFront = z > zCut
        let lo = 0.2 * Math.PI
        let hi = cutsFront ? join.theta : Math.PI
        if (above(z, lo) > 0 && above(z, hi) < 0) {
          for (let i = 0; i < 26; i++) {
            const mid = (lo + hi) / 2
            if (above(z, mid) > 0) lo = mid
            else hi = mid
          }
          th = (lo + hi) / 2
        } else if (cutsFront) continue
        side.push({ z, theta: th })
      }
    }
    const raw = [...side, ...front.slice().reverse()]
    const rawPts = raw.map((q) => this.hull(q.z, q.theta))

    // Resample evenly along the line.
    const arc = [0]
    for (let i = 1; i < rawPts.length; i++) arc.push(arc[i - 1] + dist3(rawPts[i], rawPts[i - 1]))
    const total = arc[arc.length - 1]
    const N = 72
    const params: SurfaceParam[] = []
    let frontStart = 0
    let lobe = 0
    const sJoin = arc[side.length]
    const sLobe = arc[raw.length - 1 - Math.min(nf, Math.round(NF / 2))]
    for (let k = 0; k < N; k++) {
      const s = (total * k) / (N - 1)
      let i = 1
      while (i < arc.length - 1 && arc[i] < s) i++
      const t = clamp((s - arc[i - 1]) / Math.max(1e-9, arc[i] - arc[i - 1]), 0, 1)
      const a = raw[i - 1]
      const b = raw[i]
      params.push({ z: lerp(a.z, b.z, t), theta: lerp(a.theta, b.theta, t) })
      if (s <= sJoin + 1e-9) frontStart = k
      if (s <= sLobe + 1e-9) lobe = k
    }
    params[0] = { z: zMC, theta: tMo }
    // Where the mouth corner lies right behind the front of the snout (a wide flat muzzle) the
    // line has no side of its own: the front curve then starts at the first point after the corner.
    frontStart = Math.max(1, frontStart)
    params[N - 1] = { z: params[N - 1].z, theta: Math.PI }

    // Pads and crease.
    // The pads end below the bridge of the snout, however long the lip's curves are.
    const yBridge = this.hull(this.noseEdgeZ(0), 0)[1]
    L.rFront = Math.max(8, Math.min(P + D + 0.5 * H, 0.8 * (yBridge - yJoin)))
    L.zFade = lerp(zMC, join.z, 0.6) + 6
    // About 3 mm of pad at the default 0.5 (the pads reach half of `amp` at their fullest): fur
    // lies over that without darts; puffier pads need stretchy fur. Narrow lips (short curves on
    // a slim snout) get lower pads, which would otherwise be too curved across for the fur.
    // A small lip gets lower pads too: the pad's height goes with how far it reaches up the
    // snout, or it would stand steep. The nose stays in front all the same: `lipDisp` holds each
    // pad back where it would come too close behind the nose's frontmost point, and only there,
    // so the lobes still get plumper below and beside the nose on a short snout.
    L.amp = p.lipPuff * 12 * Math.min(1, xEnd / 25, L.rFront / 24)
    L.crease = 0.7 + 0.07 * L.amp
    let x1 = 0
    let y0 = Infinity
    let y1 = -Infinity
    for (const q of params) {
      const pt = this.hull(q.z, q.theta)
      x1 = Math.max(x1, pt[0])
      y0 = Math.min(y0, pt[1])
      y1 = Math.max(y1, pt[1])
    }
    // The height above the line is measured square to it: where the line is steep the pads
    // reach further up and down than their reach.
    const steep = h3(1, Math.max((1.9 * D) / xLobe, (0.5 * arm * Math.PI) / Math.max(1e-6, xJoin - xLobe)), (1.5 * (L.yCorner - yJoin)) / (L.zJoin - zMC))
    const reach = Math.max(L.rSide, L.rFront)
    L.box = { x1: x1 + reach, y0: y0 - LIP_TUCK * steep, y1: Math.max(y1, ySplit) + reach * steep, z0: zMC - 4 }
    this.lipShape = p.lipPuff > 0.005 ? L : null
    return { params, frontStart, lobe }
  }

  /**
   * Upper lip shape at a point of the sculpted volume: the pads swell above the lip line and
   * fall away toward the nose and up the side of the muzzle, the philtrum runs down between
   * them, and a crease follows the line, with the lower lip tucked in under it. Everything is a
   * smooth function of the height above the line (`lipLineAt`), so the lip has no folds of its
   * own. Fades out toward the mouth corner, and stops short of the nose.
   */
  private lipDisp(q: Vec3, bump: number): number {
    const L = this.lipShape
    if (!L) return 0
    const x = Math.abs(q[0])
    const y = q[1]
    const z = q[2]
    const { box } = L
    if (x > box.x1 || y < box.y0 || y > box.y1 || z < box.z0) return 0
    const fade = smoothstep(L.zCorner, L.zFade, z)
    if (fade <= 0) return 0
    lipLineAt(L, x, z, LIP_TMP)
    // Height above the line, square to it.
    const s = (y - LIP_TMP[0]) / Math.sqrt(1 + LIP_TMP[1] * LIP_TMP[1] + LIP_TMP[2] * LIP_TMP[2])
    const toFront = smoothstep(L.zCorner, L.zJoin, z)
    const reach = lerp(L.rSide, L.rFront, toFront)
    if (s >= reach || s <= -LIP_TUCK) return 0
    let disp = 0
    if (s <= 0) {
      // Below the line: the lower lip's tuck, deepest on the line.
      const t = s / LIP_TUCK
      const m = 1 - t * t
      disp = -L.crease * m * m * m
    } else {
      // Above it the upper lip swells out of the crease in one steady climb, like a stuffed
      // cushion running into a seam: `rise` is the height above the line with a rounded start,
      // so the crease is a soft valley and not a kink, and there is no ledge or rolled edge on
      // the way up for the mesh to turn into a ridge.
      const rise = (s * s) / (s + 2 * LIP_SOFT)
      if (rise < LIP_CREASE) {
        const m = 1 - rise / LIP_CREASE
        disp = -L.crease * m * m * m
      }
      if (L.amp > 0) {
        const r = s / reach
        const e = 1 - r * r
        let a = L.amp * lerp(0.45, 1, toFront) * (1 - Math.exp(-rise / LIP_RISE)) * e * e
        const tp = x / L.wPhil
        if (tp < 1) {
          const m = 1 - tp * tp
          a *= 1 - LIP_PHILTRUM * m * m * m
        }
        // The nose stays the frontmost thing on the head: where the snout under the pad (with its
        // whisker pad, which swells the same place) comes close behind the nose's front, the pad
        // is lower in proportion, down to nothing at `LIP_BEHIND_NOSE`. On a short round snout
        // that is the part right under and beside the nose; the lobes still swell below it.
        const v = this.zFront - LIP_BEHIND_NOSE - z - bump
        const t = (0.5 * (v + Math.sqrt(v * v + 0.25))) / (LIP_PAD_MAX * L.amp)
        const t2 = t * t
        a *= t / Math.sqrt(Math.sqrt(1 + t2 * t2))
        disp += a
      }
    }
    // Nothing on the nose itself, and nothing right against it.
    const n = this.nose
    if (n) {
      const dy = y - n.ey
      const dz = z - n.ez
      const g2 = noseGauge2((x * n.sa) / n.W, (dy * n.cs - dz * n.sn) / n.H, n.w, n.g, n.kb)
      const edge = 1 + n.k / Math.min(n.W, n.H)
      const out = edge + LIP_NOSE_CLEAR
      if (g2 <= edge * edge) return 0
      if (g2 < out * out) disp *= smoothstep(edge, out, Math.sqrt(g2))
    }
    return disp * fade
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
    const hhB = Math.max(0.3 * hhT, this.hm0 * k + this.p.jawDrop * (1 - tau), this.hhChin * smoothstep(0.3, 0.9, tau))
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
      // Inside the box the depth is that below the nearer wall, with the two walls blended smoothly
      // toward the corner's diagonal. The plain "nearer wall" has a crease along that diagonal,
      // and the rounding of the tip, which reaches deeper than the corner's radius, carried it
      // out onto the front shoulders of a broad boxy snout as a ridge (otter).
      let inner = 0
      if (qx < 0 && qy < 0) {
        const kb = -0.25 * (qx + qy)
        const hb = Math.max(kb - Math.abs(qx - qy), 0)
        inner = Math.max(qx, qy) + (hb * hb) / (4 * kb)
      }
      const dR = h2(Math.max(qx, 0), Math.max(qy, 0)) + inner - R
      d += (dR - d) * this.muzBox
    }
    // Front face, sloping back below the nose for the chin.
    const rk = this.rake
    const rc = Math.max(this.recede, rk)
    const dyR = y - this.yRake
    const lean = Math.sqrt(x * x + dyR * dyR + this.rakeSoft * this.rakeSoft) - this.rakeSoft
    const dF = (z - this.zTip0 + rk * lean + (rc - rk) * softplus(this.yRecede - y, 8)) / Math.sqrt(1 + rc * rc)
    d = roundMax(d, dF, this.rTip)
    d = roundMax(d, this.zM0 - z, 0.4 * this.C)
    return d
  }

  /**
   * The nose: a dome with a rounded-triangle outline that caps the top-front corner of the snout.
   * Its base faces `noseTilt` above straight ahead and lies across the corner like a chord, the
   * top end on the bridge and the bottom end on the front of the snout, so the dome takes the
   * corner's place and the nose shows from the front and from above. Returns the height of the
   * nose's own frontmost point.
   */
  private placeNose(): number {
    const p = this.p
    // The nose's outline (the hole in the fur) is noseWidth x noseHeight and takes in the fillet
    // where the nose runs into the snout, so the solid itself is that much smaller.
    const fillet = NOSE_FILLET * Math.min(p.noseWidth, p.noseHeight) / 2
    const wAsked = p.noseWidth / 2 - fillet
    const H = p.noseHeight / 2 - fillet
    const { w, g, kb, sa } = noseOutlineShape(p.noseShape)
    const muzOnly: Field = (x, y, z) => this.muz(x, y, z)
    // A point inside the tip, about the centre of its top-front rounding.
    const y0 = this.ycTip + this.hm0 * lerp(1, this.taper, 0.45) - this.rTip
    const z0 = this.zTip0 - this.rTip
    const far = 300
    let tau = Math.min(p.noseTilt * DEG, this.tiltMax)
    for (let pass = 0; ; pass++) {
      const sn = Math.sin(tau)
      const cs = Math.cos(tau)
      // Height of the bare snout seen along the way the nose faces: b up the nose's face, a to the side.
      const surf = (b: number, a = 0): number => {
        const t = this.march(muzOnly, a, y0 + b * cs + far * sn, z0 - b * sn + far * cs, 0, -sn, -cs, 2 * far)
        return t === null ? -far : far - t
      }
      // The corner: where the snout reaches furthest that way.
      const span = 2 * H + this.rTip + 30
      let bA = 0
      let cA = -Infinity
      for (let i = 0; i <= 24; i++) {
        const b = lerp(-span, span, i / 24)
        const c = surf(b)
        if (c > cA) {
          cA = c
          bA = b
        }
      }
      for (let k = 0, step = span / 12; k < 8; k++) {
        step /= 2
        for (const b of [bA - step, bA + step]) {
          const c = surf(b)
          if (c > cA) {
            cA = c
            bA = b
          }
        }
      }
      // The chord: both ends of the nose on the snout (where a flat front leaves a choice, the highest).
      let lo = bA - H
      let hi = bA + H
      for (let k = 0; k < 18; k++) {
        const mid = (lo + hi) / 2
        if (surf(mid + H) - surf(mid - H) >= -1e-3) lo = mid
        else hi = mid
      }
      const b0 = lo
      const c0 = Math.min(surf(b0 + H), surf(b0 - H))
      // A nose is no wider than the tip of the snout can carry: asked to be wider, it would wrap
      // round the sides of the tip. So it stops where the snout has fallen away too far.
      const bWide = b0 + 0.35 * w * H
      const wraps = (a: number) => c0 - surf(bWide, a) > NOSE_WRAP * a
      let W = wAsked
      if (wraps(W)) {
        let fits = 0
        for (let k = 0; k < 12; k++) {
          const mid = (fits + W) / 2
          if (wraps(mid)) W = mid
          else fits = mid
        }
        W = Math.max(fits, 0.2 * wAsked, 2)
      }
      // How far the nose stands off the snout: the slider's full effect on a nose big enough to
      // carry it, levelling off on a small one.
      const liftMax = NOSE_LIFT_MAX * Math.min(W, H)
      const liftAsked = 2 + 0.55 * p.noseProtrusion
      const liftKnee = 0.6 * liftMax
      const lift = liftAsked <= liftKnee ? liftAsked : liftMax - (liftMax - liftKnee) * Math.exp(-(liftAsked - liftKnee) / (liftMax - liftKnee))
      // The base bends back with the sides of the snout, so the rim lies on it at the nose's widest too.
      const q = clamp((c0 - surf(bWide, W)) / (W * W), 0, 0.5 / W)
      // The dome stands `lift` proud of the corner, and clear of the snout under it everywhere.
      let sag = 0
      for (const [fa, fb] of NOSE_SAMPLES) {
        const rho2 = noseGauge2(fa * sa, fb, w, g, kb)
        if (rho2 > 0.85) continue
        const a = fa * W
        sag = Math.max(sag, (surf(b0 + fb * H, a) - (c0 - q * a * a)) / Math.sqrt(1 - rho2))
      }
      let D = sag + lift
      // The nose's own frontmost point has to be well inside its outline (the outline goes round
      // the front of the head): a low nose cannot lean far back, so it faces forward more.
      const tanMax = (1.04 * D) / H
      if (Math.tan(tau) > tanMax + 1e-6) {
        if (pass < 3) {
          tau = Math.atan(tanMax)
          continue
        }
        D = (H * Math.tan(tau)) / 1.04
      }
      const ey = y0 + b0 * cs + c0 * sn
      const ez = z0 - b0 * sn + c0 * cs
      // ... and ahead of the bare snout.
      const need = this.zTip0 + 2 - ez
      if (need > 0 && need * need > H * H * sn * sn + D * D * cs * cs) D = Math.sqrt(need * need - H * H * sn * sn) / cs
      // Below its base the solid only has to reach the snout under its rim. Any deeper and, where
      // the snout's flanks run steeply away from the base (a narrow or upturned tip), the nose
      // would trail down them in two horns.
      const Din = Math.max(0.6 * Math.min(W, H), 0.4 * Math.max(W, H))
      const k = clamp(fillet, 1.5, 5)
      // On a sharp corner the dome over the chord would be a tall bulb standing well ahead of the
      // snout. A nose is a pad: it follows the corner under it, about `lift` thick.
      const cap = 1.1 * lift + 0.5
      this.nose = { ey, ez, sn, cs, W, H, D, Din, q, w, g, kb, sa, k, rb: h3(W, H, Math.max(D, Din + q * W * W)), cap, kc: 0.5 * cap }
      return ey + (sn * cs * (D * D - H * H)) / Math.sqrt(H * H * sn * sn + D * D * cs * cs)
    }
  }

  /**
   * Approximate signed distance to the nose solid: the dome over its outline, kept to a pad that
   * follows the snout under it (`bare` = the field of the head without its nose at this point),
   * thickest in the middle and thinner toward the rim.
   */
  private noseField(x: number, y: number, z: number, bare: number): number {
    const n = this.nose!
    const dy = y - n.ey
    const dz = z - n.ez
    const a = Math.abs(x)
    const b = dy * n.cs - dz * n.sn
    const c = dy * n.sn + dz * n.cs + n.q * a * a
    const ea = (a * n.sa) / n.W
    const eb = b / n.H
    // Squared gauge of the outline and half its gradient (see `noseGauge2`).
    const t = eb > 0 ? eb : 0
    const bt = eb < 0 ? -n.kb * eb : 0
    const sp = (ea * (1 + n.g) - eb) / n.g
    const sm = (-ea * (1 + n.g) - eb) / n.g
    const s1 = sp > 0 ? sp : 0
    const s2 = sm > 0 ? sm : 0
    const rt2 = Math.sqrt(t * t * t * t + bt * bt * bt * bt + s1 * s1 * s1 * s1 + s2 * s2 * s2 * s2)
    const rho2 = (1 - n.w) * (ea * ea + eb * eb) + n.w * rt2
    let ga = (1 - n.w) * ea
    let gb = (1 - n.w) * eb
    if (rt2 > 1e-12) {
      const s13 = s1 * s1 * s1
      const s23 = s2 * s2 * s2
      ga += (n.w * (s13 - s23) * (1 + n.g)) / (n.g * rt2)
      gb += (n.w * (t * t * t - n.kb * bt * bt * bt - (s13 + s23) / n.g)) / rt2
    }
    const dd = c > 0 ? n.D : n.Din
    const gc = c / (dd * dd)
    const k0 = Math.sqrt(rho2 + c * gc)
    const k1 = h3((ga * n.sa) / n.W + gc * 2 * n.q * a, gb / n.H, gc)
    const pad = bare - n.cap * (1 - NOSE_CROWN * Math.min(1, rho2))
    if (k1 < 1e-12) return Math.max(-Math.min(n.W, n.H, dd), pad)
    return -smin(-(k0 * (k0 - 1)) / k1, -pad, n.kc)
  }

  /** The head without its nose. */
  private bare(x: number, y: number, z: number): number {
    let d = smin(this.cran(x, y, z), this.muz(x, y, z), this.stopBlend(z))
    const ax = Math.abs(x)
    const c = this.cheek
    if (c) d = smin(d, ellipsoid(ax - c.cx, y - c.cy, z - c.cz, c.rx, c.ry, c.rz), this.kCheek)
    const t = this.tuft
    if (t) d = smin(d, ellipsoid(ax - t.cx, y - t.cy, z - t.cz, t.rx, t.ry, t.rz), this.kTuft)
    return d
  }

  /**
   * Where the nose ends along the meridian `theta`: going back from the front pole, the z of the
   * first point of the surface that is plain snout: past the fillet in which the nose runs into
   * it. The nose region is drawn through these points, so it matches the bulge, and the fur
   * around it lies on the smooth snout.
   */
  noseEdgeZ(theta: number): number {
    const n = this.nose
    const zCap = this.zFront - 0.5
    if (!n) return zCap
    const own = (z: number) => {
      const q = this.hull(z, theta)
      const bare = this.bare(q[0], q[1], q[2])
      return this.noseField(q[0], q[1], q[2], bare) - bare - 0.9 * n.k
    }
    let zIn = this.zFront - 0.05
    if (own(zIn) >= 0) return zCap
    const zMin = this.zFront - (2 * (n.W + n.H) + n.D + 20)
    let zOut = zIn
    while (zOut > zMin) {
      zOut -= 0.75
      if (own(zOut) >= 0) break
      zIn = zOut
    }
    for (let k = 0; k < 14; k++) {
      const zm = (zIn + zOut) / 2
      if (own(zm) >= 0) zOut = zm
      else zIn = zm
    }
    return Math.min(zCap, (zIn + zOut) / 2)
  }

  /** Fillet between skull and muzzle: generous at the stop and cheeks, none toward the nose. */
  private stopBlend(z: number): number {
    const t = clamp((z - (this.zFace - 0.15 * this.C)) / (0.15 * this.C + 0.55 * this.muzLen), 0, 1)
    return lerp(this.kStop, 4, t * t * (3 - 2 * t))
  }

  private volume(x: number, y: number, z: number): number {
    let d = this.bare(x, y, z)
    const n = this.nose
    if (n) {
      // Far from the nose it cannot be the nearer solid.
      const dy = y - n.ey
      const dz = z - n.ez
      const reach = n.rb + 2 * Math.max(d, 0) + 30
      if (x * x + dy * dy + dz * dz < reach * reach) d = smin(d, this.noseField(x, y, z, d), n.k)
    }
    return d
  }

  /** Signed distance (approximate) to the head volume before the small features: negative inside. */
  field(x: number, y: number, z: number): number {
    return this.volume(x, y, z)
  }

  /**
   * The head as the foam base has it, without the nose, under the surface point (z, theta): the
   * point of the snout there and the normal of the foam's outside. Null away from the nose. The
   * nose is made separately and glued on, so the foam pieces are cut for the snout under it and
   * not for its pad. Everything here runs smoothly into the finished surface round the nose: the
   * snout point is the surface point itself wherever no nose lies over it, the lip and whisker
   * pads lift and tilt the foam as they do the finished surface, and the whole correction fades
   * out a little way outside the nose, on plain snout where it has nothing left to do. (Switching
   * to the snout's normal at the nose's edge, or blending by how thick the nose is, leaves a pleat
   * in the foam's middle surface along the pad's wall: the finished surface's normal swings
   * through a right angle within a millimetre there.)
   */
  underNose(z: number, theta: number): { point: Vec3; normal: Vec3 } | null {
    const n = this.nose
    if (!n || z < n.ez - n.rb - 8) return null
    const b = this.hull(z, theta)
    let w = 1 - smoothstep(n.rb + 2, n.rb + 8, h3(b[0], b[1] - n.ey, b[2] - n.ez))
    const dbgVar = (globalThis as { __foamVar?: string }).__foamVar ?? 'new' // DEBUG-FOAM
    if (dbgVar === 'old') return null // DEBUG-FOAM
    if (dbgVar.startsWith('tight') && w > 0) { // DEBUG-FOAM
      const g2 = noseGauge2((Math.abs(b[0]) * n.sa) / n.W, ((b[1] - n.ey) * n.cs - (b[2] - n.ez) * n.sn) / n.H, n.w, n.g, n.kb) // DEBUG-FOAM
      const edge = 1 + n.k / Math.min(n.W, n.H) // DEBUG-FOAM
      const m = dbgVar === 'tight2' ? [0.02, 0.2] : [0.1, 0.5] // DEBUG-FOAM
      w *= 1 - smoothstep(edge + m[0], edge + m[1], Math.sqrt(g2)) // DEBUG-FOAM
    } // DEBUG-FOAM
    if (w <= 0) return null
    let x = b[0]
    let y = b[1]
    let zz = b[2]
    let d = this.bare(x, y, zz)
    const e = 0.25
    let gx = 0
    let gy = 0
    let gz = 1
    /** Sets the unit gradient of the bare head at (x, y, zz); returns its length (1 for a true distance). */
    const grad = (): number => {
      const ax = this.bare(x + e, y, zz) - this.bare(x - e, y, zz)
      const ay = this.bare(x, y + e, zz) - this.bare(x, y - e, zz)
      const az = this.bare(x, y, zz + e) - this.bare(x, y, zz - e)
      const g = Math.hypot(ax, ay, az)
      if (g < 1e-9) return 1
      gx = ax / g
      gy = ay / g
      gz = az / g
      return g / (2 * e)
    }
    // down the gradient onto the head without its nose (nothing to do on plain snout)
    for (let it = 0; it < 8 && Math.abs(d) > 0.005; it++) {
      const step = d / Math.max(0.5, grad())
      x -= gx * step
      y -= gy * step
      zz -= gz * step
      d = this.bare(x, y, zz)
    }
    grad()
    const p = this.point(z, theta)
    const nm = this.normal(z, theta)
    const nh = this.hullNormal(z, theta)
    // what the small features add on top of the sculpted volume: a lift along its normal and a
    // tilt of the normal; the foam gets both on top of the snout
    const lift = (p[0] - b[0]) * nh[0] + (p[1] - b[1]) * nh[1] + (p[2] - b[2]) * nh[2]
    const normal = normalize([nm[0] + w * (gx - nh[0]), nm[1] + w * (gy - nh[1]), nm[2] + w * (gz - nh[2])], nm)
    return {
      point: [p[0] + w * (x + gx * lift - p[0]), p[1] + w * (y + gy * lift - p[1]), p[2] + w * (zz + gz * lift - p[2])],
      normal,
    }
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
    const q = this.featured(z, theta)
    return this.bed ? this.flatten(q, this.bed) : q
  }

  /** The sculpted volume plus the small features (brow, sockets, pads) along its normal. */
  private featured(z: number, theta: number): Vec3 {
    const b = this.hull(z, theta)
    const bump = this.bumpAt(b[0], b[1], b[2])
    const disp = bump + this.lipDisp(b, bump)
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

  /**
   * Where q sits relative to an eye bed: its height above the bed plane (h), how strongly the
   * bed pulls at its spot on the plane (W, 0..1, before the fade with height) and the side (s).
   * Null when the bed cannot reach q.
   */
  private bedAt(q: Vec3, bd: EyeBed): { s: number; h: number; W: number } | null {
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

  /** Height above the bed plane after flattening, for height h before (monotonic in h). */
  private bedHeight(bd: EyeBed, h: number, W: number): number {
    return h * (1 - W * (1 - smoothstep(bd.depth, bd.depth + EYE_BED_DEPTH_FADE, Math.abs(h))))
  }

  /** Moves a surface point near an eye onto (or toward) that eye's flat bed, along the bed's normal. */
  private flatten(q: Vec3, bd: EyeBed): Vec3 {
    const b = this.bedAt(q, bd)
    if (!b) return q
    const k = b.h - this.bedHeight(bd, b.h, b.W)
    return [q[0] - b.s * bd.n[0] * k, q[1] - bd.n[1] * k, q[2] - bd.n[2] * k]
  }

  /**
   * Inverse of `flatten`: the point that flattening moves to q. Flattening only slides points
   * along the bed's normal, monotonically, so this is a 1D solve along that line.
   */
  private unflatten(q: Vec3, bd: EyeBed): Vec3 {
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
  private bedLookup(T: Float64Array, phi: number): number {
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
  private heightAlong(c: Vec3, n: Vec3, e1: Vec3, e2: Vec3, x: number, y: number, guess?: number): number {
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
  private makeEyeBed(e: EyeFrame): EyeFrame {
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
  /** The normal of the sculpted volume alone, without the small features: taken exactly as `normal` takes the finished one. */
  private hullNormal(z: number, theta: number): Vec3 {
    const p0 = this.hull(z, theta)
    const dz = z - this.zBack > 1.5 ? -0.6 : 0.6
    const pz = this.hull(z + dz, theta)
    const pt = this.hull(z, theta + 0.012)
    const Fz = scale(sub(pz, p0), 1 / dz)
    const Ft = sub(pt, p0)
    if (h3(Ft[0], Ft[1], Ft[2]) < 1e-7) return z > 0 ? [0, 0, 1] : [0, 0, -1]
    return normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
  }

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
