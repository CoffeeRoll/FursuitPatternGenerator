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

/**
 * The mouth sheet: on the sculpted volume the lip line is where y = side(z) + front(|x|), one
 * smooth curve from the mouth corner to the split under the nose. The pads above the line and
 * the tuck along it are functions of the height above that line (see `lipLevel`, `lipDisp`).
 */
interface LipShape {
  /** Height of the lip along the side of the muzzle: yCorner at zCorner, easing to yJoin at zEnd (the front of the snout). */
  yCorner: number
  yJoin: number
  zCorner: number
  zEnd: number
  /**
   * The front curve (the ω) relative to yJoin, over s = sqrt(x² + round²) - round: a quintic
   * from the split down to the bottom of the curve (s = sLobe) and another back up to yJoin
   * (s = sJoin); 0 beyond that. Even in x and rounded on the centre line.
   */
  round: number
  sLobe: number
  sJoin: number
  down: number[]
  rise: number[]
  /** The pads: how far they reach above the line along the side and in front, and their height in front (mm). */
  rSide: number
  rFront: number
  amp: number
  /** Between these z the pads grow from their side size to their front size, and below zFade they fade out toward the mouth corner. */
  zPadA: number
  zPadB: number
  zFade: number
  /** Half-width of the philtrum, the dip between the two pads. */
  xPhil: number
  /** The philtrum is also a groove of its own on the centre line, from the split up to the nose: its depth, its half width, and how far above the split the nose begins. */
  phil: number
  wPhil: number
  hPhil: number
  /** The philtrum groove is whole from this nose gauge outward (see `noseClear`). */
  philClear: number
  /** The tuck along the line (the upper lip closing over the lower): depth, and how far it reaches below and above the line. */
  tuck: number
  wLow: number
  wUp: number
  box: { x1: number; y0: number; y1: number; z0: number }
}

/**
 * The nose: a pad raised from the snout inside a rounded-triangle outline. The outline is drawn
 * in a frame that sits on the top-front corner of the snout tip, its normal tilted up from
 * straight ahead, and is carried onto the surface along that normal (see `noseLift`).
 */
interface NoseShape {
  /** Frame origin on the centre plane, unit normal (0, ny, nz) and unit "up" (0, ty, tz) along the nose toward the bridge. */
  oy: number
  oz: number
  ny: number
  nz: number
  ty: number
  tz: number
  /** Outline gauge: scale of a (across) and b (up), b of its centre and the weight of the triangle against the ellipse. */
  ka: number
  kb: number
  bc: number
  tri: number
  /** Half-width and half-height of the outline, seen along the normal (mm). */
  halfW: number
  halfH: number
  /** The dome the pad is cut from is `rise` high at the centre; the lowest `toe` mm of it are eased into the snout, which takes toe / 2 off the pad's height (mm). */
  rise: number
  toe: number
  /** The pad fades out between these depths below the frame, so it never shows on the far side of the snout. */
  cNear: number
  cFar: number
  /** Quick reject, in frame coordinates. */
  aMax: number
  bLo: number
  bHi: number
  /** The lines along the normal that carry the outline onto the snout start this far above the frame. */
  far: number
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

/** Coefficients (in t, 0..1) of the quintic with the given value, slope and second derivative at both ends. */
function quintic(p0: number, v0: number, a0: number, p1: number, v1: number, a1: number): number[] {
  return [
    p0,
    v0,
    a0 / 2,
    -10 * p0 - 6 * v0 - 1.5 * a0 + 0.5 * a1 - 4 * v1 + 10 * p1,
    15 * p0 + 8 * v0 + 1.5 * a0 - a1 + 7 * v1 - 15 * p1,
    -6 * p0 - 3 * v0 - 0.5 * a0 + 0.5 * a1 - 3 * v1 + 6 * p1,
  ]
}

/**
 * The sharp triangle behind the nose outline, point down: top half-width 1, height 1.6,
 * measured from its incentre (which is NOSE_TRI_RHO from all three sides).
 */
const NOSE_TRI_H = 1.6
const NOSE_TRI_LEN = Math.hypot(1, NOSE_TRI_H)
const NOSE_TRI_RHO = NOSE_TRI_H / (1 + NOSE_TRI_LEN)
const NOSE_TRI_CY = NOSE_TRI_H - NOSE_TRI_RHO

/**
 * Gauge of the nose outline: 0 at the centre, 1 on the outline, growing in proportion to the
 * distance from the centre. `tri` = 0 is an ellipse; toward 1 it becomes a rounded triangle,
 * the 4-norm of the distances to the three sides: flat-ish sides, rounded corners, no cusps.
 * a is across (either sign), b is up.
 */
function noseGauge(a: number, b: number, tri: number): number {
  const e = Math.sqrt(a * a + b * b)
  if (tri <= 0) return e
  const k = 1 / (NOSE_TRI_LEN * NOSE_TRI_RHO)
  const mid = 1 - (b + NOSE_TRI_CY) * k
  const top = b / NOSE_TRI_RHO
  const right = mid + NOSE_TRI_H * a * k
  const left = mid - NOSE_TRI_H * a * k
  let q = 0
  if (top > 0) q += top * top * top * top
  if (right > 0) q += right * right * right * right
  if (left > 0) q += left * left * left * left
  return (1 - tri) * e + tri * Math.sqrt(Math.sqrt(q))
}

/**
 * Height of the nose pad's dome, 1 at the middle and 0 on the outline, where the outline gauge
 * is g and the plain round one (the gauge at noseShape 0, never the larger) is e, both squared.
 * Around the middle the dome is round whatever the outline, and toward the edge it takes the
 * outline's shape: a pad cut straight from the gauge would be a low pyramid, with a ridge
 * running from its middle to each corner of the triangle.
 */
function noseDome(e2: number, g2: number): number {
  return 1 - e2 - (g2 - e2) * g2
}

/** The nose pad is this high at noseProtrusion = 0 (mm), and gains this much per mm of protrusion. */
const NOSE_RISE_MIN = 2
const NOSE_RISE_GAIN = 0.8
/** However far the protrusion slider goes, the pad is never higher than this times the smaller of its half-width and half-height. */
const NOSE_RISE_MOST = 1
/** Nor is its surface more than this times the area of the box round its outline (seen the way the nose faces). */
const NOSE_AREA_MOST = 1.25
/** The bridge is still the top of the head this far behind the nose's top edge (mm). */
const NOSE_CLEAR = 4
/**
 * The corner of the snout under the nose ends this far below the nose's middle (fraction of its
 * half-height, measured up the nose): from there down the front of the snout falls away, so the
 * foremost point of the snout is always under the lower half of the nose.
 */
const NOSE_EDGE = 0.42
/** To end there, the corner under the nose may be up to this many times as long (along the bridge) as it is deep, before it is made smaller. */
const TOP_STRETCH = 2.2
/**
 * From its foremost point under the nose the front of the snout falls away in every direction:
 * it leans back by this slope (0.3: 17 degrees) below and above, rounded over the first
 * LEAN_SOFT mm, and by 1 / LEAN_WIDE of it to the sides. A front that is flat across would
 * have no single foremost point for the nose to sit on, and gives the lip pads no room behind
 * the nose.
 */
const LEAN = 0.3
const LEAN_SOFT = 12
const LEAN_WIDE = 1.5
/** Render meshes have this many times as many rows over the front of the snout as elsewhere (see `meshRows`). */
const MESH_FRONT = 2.5
/** Within TIP_OWN mm of its foremost point the snout is the muzzle alone; the fillets of cheeks and tufts are back in full TIP_FREE mm from it. */
const TIP_OWN = 8
const TIP_FREE = 32
/** What is left of those fillets at the foremost point: this radius (mm). */
const TIP_FILLET = 6
/** Nothing raised from the surface (lip pads, whisker pads) may come closer than this to the front of the nose (mm along Z). */
const NOSE_LEAD = 2
/**
 * Profile of a lip pad from the lip line (0) to the top of its reach (1): it leaves the line
 * at a slope, rounds over to its full height a quarter of the way up and eases out above, one
 * even curve with nothing to catch the light but the pad itself.
 */
function padProfile(u: number): number {
  const v = 1 - u
  return (256 / 27) * u * v * v * v
}
/** Along the side of the snout the pads are this fraction of their height in front. */
const PAD_SIDE = 0.45
/** Height of a lip pad at Lip puff 1 on a full-size lip (mm). */
const PAD_HEIGHT = 5
/** The pads reach this share of the way up from the bottom of the lip's curves to the top of the nose. */
const PAD_REACH = 0.6
/** Depth of the philtrum groove at Lip puff 1 on a full-size lip (mm). */
const PHIL_DEPTH = 3
/** The pads give way to the nose: none inside its outline, full from this gauge outward (1 = the outline). */
const PAD_CLEAR = 1.6
/** The philtrum groove runs closer: it is whole from this gauge outward, so it meets the nose's bottom point. */
const PHIL_CLEAR = 1.25
/** ...and takes at least this far below the nose to reach its depth (mm): under a small nose it would start as a step. */
const PHIL_EASE = 6
/** The pads are no higher than this fraction of the room left behind the tip of the nose. */
const PAD_ROOM = 0.8
/**
 * A raised feature goes up along the surface's normal as seen at the feature's own scale: the
 * normal is taken across a span of this many times its height each way (less RAISE_FINE mm).
 * Twice the height is what keeps a feature whole in a tight hollow, such as where a short snout
 * runs into the face: taken at a point, the normals on the two sides of the hollow cross within
 * the height of the feature and the raised surface folds over itself.
 */
const RAISE_SPAN = 2
const RAISE_FINE = 1
/** Between the two pads, under the nose, their height dips to this fraction (the philtrum). */
const PHILTRUM = 0.25
/**
 * The lip line is the bottom of a rounded groove, not a sharp fold: the pad above it and the
 * tuck on both sides start level and bend over this distance (mm). A fold as narrow as the
 * render mesh's cells would come out as a row of steps.
 */
const LIP_SOFT = 1.6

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
/** The front of the face, for placing the snout: the part of the skull's front within this distance (mm) of its foremost point. */
const FACE_FRONT = 1.5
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
  /** The foremost point of the snout itself, under the nose: its height and z. The front leans back from it (see LEAN). */
  private apexY = 0
  /**
   * The height the upper lip hangs from: the philtrum is measured down from here. It is where a
   * nose set on the front face of the snout would end, so the mouth stays level with its corners
   * however far up the corner the nose sits (the real bottom of the nose, where that is lower).
   */
  private yLipHang = 0
  private apexZ = 0
  /** Slope of the chin below the lip, on top of that lean. */
  private chinSlope = 0
  /**
   * The corner between the bridge and the front of the snout under the nose: topR deep and topK
   * times as long along the bridge. It applies in full within topX0 of the centre line and above
   * topY1, and gives way to the snout's own rounding by topX1 and below topY0.
   */
  private topR = 0
  private topK = 1
  private topX0 = 0
  private topX1 = 1
  private topY0 = 0
  private topY1 = 1
  private readonly muzBox: number
  readonly zFace: number
  readonly zFront: number
  readonly zBack: number
  /** Height of the middle of the nose, on the top-front corner of the snout. */
  readonly noseY: number
  private readonly zM0: number
  private readonly kStop: number

  private cheek: Ellipsoid | null = null
  private kCheek = 0
  private tuft: Ellipsoid | null = null
  private kTuft = 0
  private nose: NoseShape | null = null
  /** The foremost z of the nose pad on the finished surface (set once the tables exist; nothing else may stand in front of it). */
  private zNoseFront = Infinity
  /** The nose outline in its frame (a across, b up): left half, from the top centre round to the bottom point. */
  private noseRim: [number, number][] = []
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
  /**
   * The nose outline on the surface, left half: from the top centre (theta = 0) round the side
   * to the bottom point (theta = PI), where the philtrum starts. The nose pad is exactly the
   * surface inside it (and its mirror image).
   */
  readonly noseOutline: SurfaceParam[]
  /** The nose's frame: its middle on the snout's top-front corner, the way it faces, and its size seen that way. */
  readonly noseFrame: { origin: Vec3; normal: Vec3; up: Vec3; halfWidth: number; halfHeight: number }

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
    this.slope = Math.tan(p.muzzleSlope * DEG)
    this.taper = p.muzzleTaper
    this.muzBox = p.muzzleBoxiness * 0.85
    this.kStop = lerp(120, 18, p.stopSharpness)

    // Front of the cranium at muzzle height, where the muzzle comes out of the face.
    const cranOnly: Field = (x, y, z) => this.cran(x, y, z)
    // The snout comes out of the front of the face: where it leaves the face, its top is no
    // lower than the part of the face that still faces forward. Set lower than that it would
    // hang under the face, away from the forehead, and the head would no longer be one shape
    // from the front to the back.
    let yFaceLow = 0
    {
      let lo = -this.B
      for (let it = 0; it < 14; it++) {
        const mid = (lo + yFaceLow) / 2
        const zc = this.marchZ(cranOnly, 0, mid, this.C + 50, -1)
        if (zc !== null && zc >= this.C - FACE_FRONT) yFaceLow = mid
        else lo = mid
      }
    }
    this.ycm = clamp(p.muzzleVertical, Math.max(-0.68 * this.B, yFaceLow - this.hm0), 0.35 * this.B)
    this.zFace = this.marchZ(cranOnly, 0, this.ycm, this.C + 50, -1) ?? 0.7 * this.C
    const tipCenter = this.ycm + this.slope * p.muzzleLength
    // The cranium stays behind the tip of even the shortest snout (measured a little above the tip's centre line).
    const yGuard = tipCenter + this.hm0 * this.taper * 0.45
    const zCranAtNose = this.marchZ(cranOnly, 0, yGuard, this.C + 50, -1) ?? this.zFace
    this.zTip0 = Math.max(this.zFace + p.muzzleLength, zCranAtNose + 14 + p.noseProtrusion * 0.3)
    this.muzLen = Math.max(1, this.zTip0 - this.zFace)
    this.ycTip = this.ycm + this.slope * this.muzLen
    this.zM0 = this.zFace - 0.55 * this.C
    this.recede = p.chinRecede * 1.25
    // The whole front leans already, so the chin needs that much less slope of its own.
    this.chinSlope = Math.max(0, this.recede - LEAN)
    const tipHalf = Math.min(this.wm0, this.hm0) * this.taper
    this.rTip = clamp(lerp(6, 0.95 * tipHalf, p.muzzleTipRound), 3, Math.max(3, 0.8 * this.muzLen + 6))
    // The front of the snout carries the nose, the philtrum and the lip's curves; the lower lip
    // and chin are below that, receding, so the lower jaw reaches down far enough near the tip
    // to leave room for them. `yLow` is the bottom of the nose; the lip hangs from there or
    // from `yLipHang`, whichever is lower.
    const chinFor = (yLow: number, noseHeight: number) => {
      this.yLipHang = yGuard - (noseHeight / 2) * (1 + 0.08 * p.noseShape)
      const lipLow = Math.min(yLow, this.yLipHang) - p.philtrumLength - p.lipCurve
      const hhChin = clamp(this.ycTip - (lipLow - 0.4 * noseHeight), 0, 1.1 * this.hm0)
      const hhB = Math.max(this.hm0 * this.taper, hhChin)
      return { hhChin, yRecede: Math.min(this.ycTip, Math.max(lipLow, this.ycTip - 0.8 * hhB)) }
    }

    // ----- Snout tip and nose: the nose sits in a frame on the top-front corner of the tip -----
    {
      const hTop = this.hm0 * lerp(1, this.taper, 0.45)
      const hBot = this.hm0 * this.taper
      const hwTip = this.wm0 * this.taper
      const muzOnly: Field = (x, y, z) => this.muz(x, y, z)
      const cranMuz: Field = (x, y, z) => smin(this.cran(x, y, z), this.muz(x, y, z), this.stopBlend(z))
      // The frame: its normal n leans back from straight ahead by the nose tilt, t runs up the nose.
      const tau = p.noseTilt * DEG
      const ny = Math.sin(tau)
      const nz = Math.cos(tau)
      const ty = nz
      const tz = -ny
      const far = hTop + hBot + 120

      // The outline: a rounded triangle (or an ellipse at noseShape 0), drawn in the frame and
      // carried onto the snout along n. It cannot be bigger than the tip of the snout it sits on.
      const tri = 1 - Math.pow(1 - p.noseShape, 1.3)
      let aU = 0
      let bWideU = 0
      let b0U = Infinity
      let b1U = -Infinity
      const NR = 256
      const unit: [number, number][] = []
      for (let i = 0; i <= NR; i++) {
        const phi = (Math.PI * i) / NR
        const g = noseGauge(Math.sin(phi), Math.cos(phi), tri)
        const ua = Math.sin(phi) / g
        const ub = Math.cos(phi) / g
        unit.push([ua, ub])
        if (ua > aU) {
          aU = ua
          bWideU = ub
        }
        b0U = Math.min(b0U, ub)
        b1U = Math.max(b1U, ub)
      }
      let W = Math.min(p.noseWidth / 2, 0.9 * hwTip)
      let H = Math.min(p.noseHeight / 2, 0.5 * (hTop + hBot))
      // The snout's own corner is this long for its depth (the front face is measured a little short where the chin recedes).
      const k0 = Math.sqrt(1 + this.recede * this.recede)
      // A corner k times as long as it is deep ends this far below the point of it that faces
      // the way the nose does, per mm of depth (measured up the nose).
      const below = (k: number) => {
        const t0 = Math.atan2(ny, k * nz)
        return Math.sin(t0) * ty + k * (1 - Math.cos(t0)) * ny
      }
      const NRIM = 56
      for (let attempt = 0; ; attempt++) {
        // The tip under the nose. On a round snout the foremost point would be far below the
        // corner the nose sits on, so under the nose the corner is drawn out along the bridge
        // and, if that is not enough, made smaller, until it ends within the nose; beside the
        // nose it eases back into the snout's own rounding.
        let rTop = this.rTip
        let kTop = k0
        const want = NOSE_EDGE * H
        if (rTop * below(kTop) > want) {
          if (rTop * below(TOP_STRETCH) > want) {
            kTop = TOP_STRETCH
            rTop = Math.max(3, want / below(TOP_STRETCH))
          } else {
            let lo = k0
            let hi = TOP_STRETCH
            for (let it = 0; it < 24; it++) {
              const mid = (lo + hi) / 2
              if (rTop * below(mid) > want) lo = mid
              else hi = mid
            }
            kTop = hi
          }
        }
        this.topR = rTop
        this.topK = kTop
        this.topX0 = 0.5 * W
        // Beside the nose the corner is gone within one and a half of the nose's half widths,
        // however much tighter it is than the snout's own rounding: a tight edge running on
        // far beside a small nose (a rabbit's) folds the foam's "Muzzle top" piece, which is
        // flattened from half the foam's thickness inside the surface.
        this.topX1 = this.topX0 + 1.5 * W
        // From the end of that corner the front falls away in every direction, so that point
        // is the tip of the snout. It stands a little ahead of where the flat front used to be
        // and the lip a little behind, by half of what the lean takes off down to the lip line.
        this.apexY = this.ycTip + hTop - rTop - 1
        this.topY1 = Math.min(this.ycTip + 0.1 * hTop, this.apexY - 2)
        this.topY0 = this.topY1 - 0.6 * hBot
        this.apexZ = this.zTip0 + 0.5 * LEAN * (h2(Math.max(0.7 * H, this.apexY - yGuard + H * (1 + 0.08 * p.noseShape)) + p.philtrumLength + p.lipCurve, LEAN_SOFT) - LEAN_SOFT)
        // A first guess for the chin, until the nose is placed.
        let chin = chinFor(this.apexY - 0.7 * H, 2 * H)
        this.hhChin = chin.hhChin
        this.yRecede = chin.yRecede

        // The frame's middle is the corner itself: the point of the tip that reaches furthest
        // along n (where the snout's own surface faces the way the nose does). `reach` is how far
        // the snout comes along n on the line passing s above the tip's centre.
        const reach = (s: number): number => {
          const t = this.march(muzOnly, 0, this.ycTip + s * ty + far * ny, this.zTip0 + s * tz + far * nz, 0, -ny, -nz, 2 * far)
          return t === null ? -Infinity : far - t
        }
        const sLo = -hBot
        const sHi = hTop * ty + 2
        let sBest = 0
        let cBest = -Infinity
        const NS = 40
        for (let i = 0; i <= NS; i++) {
          const sv = lerp(sLo, sHi, i / NS)
          const c = reach(sv)
          if (c > cBest) {
            cBest = c
            sBest = sv
          }
        }
        let step = (sHi - sLo) / NS
        for (let k = 0; k < 10; k++) {
          step /= 2
          for (const sv of [sBest - step, sBest + step]) {
            if (sv > sHi || sv < sLo) continue
            const c = reach(sv)
            if (c > cBest) {
              cBest = c
              sBest = sv
            }
          }
        }
        if (!Number.isFinite(cBest)) {
          cBest = 0
          sBest = 0
        }
        const oy = this.ycTip + sBest * ty + cBest * ny
        const oz = this.zTip0 + sBest * tz + cBest * nz
        // Where the line along n through the frame point (a, b) enters the volume f: its height c above the frame.
        const column = (f: Field, a: number, b: number): number | null => {
          const t = this.march(f, a, oy + b * ty + far * ny, oz + b * tz + far * nz, 0, -ny, -nz, 2 * far)
          return t === null ? null : far - t
        }

        // The nose is W to each side and H up and down from its middle, measured on the snout
        // (straight from the middle to the edge). Where the snout falls away steeply under the
        // nose the outline is that much smaller as seen along n; measured along n instead, it
        // would run on down the slope until it looked big enough from that one direction.
        const span = (ext: number, drop: (s: number) => number | null): number => {
          let lo = 0
          let hi = ext
          for (let it = 0; it < 10; it++) {
            const mid = (lo + hi) / 2
            const d = drop(mid)
            if (d === null || mid * mid + d * d > ext * ext) hi = mid
            else lo = mid
          }
          return Math.max(lo, 0.15 * ext)
        }
        const bUp = span(H, (s) => column(cranMuz, 0, s))
        let bDown = span(H, (s) => column(cranMuz, 0, -s))
        // Room for the lip and the chin below the nose's real bottom point.
        const cLow = column(muzOnly, 0, -bDown)
        chin = chinFor(cLow === null ? oy - H : oy - bDown * ty + cLow * ny, 2 * H)
        this.hhChin = chin.hhChin
        this.yRecede = chin.yRecede
        bDown = span(H, (s) => column(cranMuz, 0, -s))
        const kb = (b1U - b0U) / (bUp + bDown)
        const bc = bUp - b1U / kb
        const bWide = bc + bWideU / kb
        const cWide = column(cranMuz, 0, bWide) ?? 0
        const aW = span(W, (s) => {
          const c = column(cranMuz, s, bWide)
          return c === null ? null : c - cWide
        })
        const ka = aU / aW
        // The outline in the frame, evenly spaced along itself.
        const fine = unit.map(([ua, ub]) => [ua / ka, bc + ub / kb] as [number, number])
        const arc = [0]
        for (let i = 1; i < fine.length; i++) arc.push(arc[i - 1] + h2(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]))
        const rim: [number, number][] = []
        for (let k = 0, i = 1; k <= NRIM; k++) {
          const sk = (arc[arc.length - 1] * k) / NRIM
          while (i < arc.length - 1 && arc[i] < sk) i++
          const t = clamp((sk - arc[i - 1]) / Math.max(1e-9, arc[i] - arc[i - 1]), 0, 1)
          rim.push([lerp(fine[i - 1][0], fine[i][0], t), lerp(fine[i - 1][1], fine[i][1], t)])
        }
        rim[0][0] = 0
        rim[NRIM][0] = 0
        // Carry the outline onto the snout. It must land on one continuous patch of it: an
        // outline that runs off the tip (onto the face behind, or into the air) is too big.
        let ok = true
        let cMin = Infinity
        const cRim: number[] = []
        for (let k = 0; k <= NRIM && ok; k++) {
          const c = column(cranMuz, rim[k][0], rim[k][1])
          if (c === null) ok = false
          else {
            if (k > 0 && Math.abs(c - cRim[k - 1]) > 3 + 6 * h2(rim[k][0] - rim[k - 1][0], rim[k][1] - rim[k - 1][1])) ok = false
            cRim.push(c)
            cMin = Math.min(cMin, c)
          }
        }
        if (ok) {
          // The finished surface keeps one point for every direction out of the middle of each
          // slice across the head: the outermost. The outline must be made of such points. It is
          // not where the face comes forward over the bridge (a very short snout, or one set low
          // under the forehead), nor on the flat of the face itself, which lies in one slice.
          const yHi = this.B + 260
          const yLo = -(this.B + Math.max(0, p.jawDrop) + 260)
          const out = this.A * 1.6 + 200
          for (let k = 0; k <= NRIM && ok; k++) {
            const a = rim[k][0]
            const y = oy + rim[k][1] * ty + cRim[k] * ny
            const z = oz + rim[k][1] * tz + cRim[k] * nz
            const tTop = this.march(cranMuz, 0, yHi, z, 0, -1, 0, yHi - yLo)
            const tBot = this.march(cranMuz, 0, yLo, z, 0, 1, 0, yHi - yLo)
            if (tTop === null || tBot === null) continue
            const cy = (yHi - tTop + yLo + tBot) / 2
            if (cranMuz(0, cy, z) > 0) ok = false
            else {
              const r = h2(a, y - cy)
              if (r < 1e-6) continue
              const dx = a / r
              const dy = (y - cy) / r
              const t = this.march(cranMuz, dx * (r + out), cy + dy * (r + out), z, -dx, -dy, 0, r + out)
              if (t === null || t < out - 0.5) ok = false
            }
            // A little way behind the top of the outline the bridge is still the top of the head.
            if (k === 0 && ok) {
              const tBehind = this.march(cranMuz, 0, yHi, z - NOSE_CLEAR, 0, -1, 0, yHi - yLo)
              if (tBehind === null || Math.abs(yHi - tBehind - y) > 3 + 6 * NOSE_CLEAR) ok = false
            }
          }
        }
        // The pad's height: what the protrusion slider asks for, but never a spike (a small nose stays a low dome).
        const asked = NOSE_RISE_MIN + NOSE_RISE_GAIN * p.noseProtrusion
        const most = NOSE_RISE_MOST * Math.min(aW, 0.5 * (bUp + bDown))
        let rise = asked / Math.sqrt(Math.sqrt(1 + (asked / most) ** 4))
        if (ok) {
          // Nor a plug: the pad's surface is at most NOSE_AREA_MOST times the area of the box
          // round its outline, seen the way the nose faces. That holds for a dome on a gentle
          // snout whatever its height; where the snout bends sharply under the nose the dome is
          // lowered until it holds, and if the bare snout already breaks it the nose is too big.
          const M = 5
          const cMid = column(cranMuz, 0, bc) ?? 0
          const rings: Float64Array[] = []
          for (let j = 1; j < M; j++) {
            const ring = new Float64Array(NRIM + 1)
            for (let k = 0; k <= NRIM; k++) ring[k] = column(cranMuz, (j / M) * rim[k][0], bc + (j / M) * (rim[k][1] - bc)) ?? lerp(cMid, cRim[k], j / M)
            rings.push(ring)
          }
          const P = new Float64Array(3 * (M + 1) * (NRIM + 1))
          const round2 = rim.map(([a, b]) => (a * ka) ** 2 + ((b - bc) * kb) ** 2)
          const fill = (r: number): number => {
            const toe = Math.min(2.5, 0.4 * r)
            const full = r + toe / 2
            for (let j = 0; j <= M; j++) {
              const rho = j / M
              for (let k = 0; k <= NRIM; k++) {
                const d = full * noseDome(rho * rho * round2[k], rho * rho)
                const h = d >= toe ? d - toe / 2 : (d * d) / (2 * toe)
                const o = 3 * (j * (NRIM + 1) + k)
                P[o] = rho * rim[k][0]
                P[o + 1] = bc + rho * (rim[k][1] - bc)
                P[o + 2] = (j === 0 ? cMid : j === M ? cRim[k] : rings[j - 1][k]) + h
              }
            }
            let area = 0
            let mb = 0
            let mc = 0
            const tri3 = (i0: number, i1: number, i2: number) => {
              const ua = P[i1] - P[i0]
              const ub = P[i1 + 1] - P[i0 + 1]
              const uc = P[i1 + 2] - P[i0 + 2]
              const va = P[i2] - P[i0]
              const vb = P[i2 + 1] - P[i0 + 1]
              const vc = P[i2 + 2] - P[i0 + 2]
              const xa = ub * vc - uc * vb
              const xb = uc * va - ua * vc
              const xc = ua * vb - ub * va
              area += 0.5 * h3(xa, xb, xc)
              mb += xb
              mc += xc
            }
            for (let j = 0; j < M; j++)
              for (let k = 0; k < NRIM; k++) {
                const o = 3 * (j * (NRIM + 1) + k)
                const o2 = o + 3 * (NRIM + 1)
                tri3(o, o2, o2 + 3)
                if (j > 0) tri3(o, o2 + 3, o + 3)
              }
            // Its height seen along the way it faces on average.
            const ml = h2(mb, mc) || 1
            let lo = Infinity
            let hi = -Infinity
            for (let k = 0; k <= NRIM; k++) {
              const s = (rim[k][1] * mc - cRim[k] * mb) / ml
              lo = Math.min(lo, s)
              hi = Math.max(hi, s)
            }
            return area / (aW * Math.max(1e-6, Math.abs(hi - lo)))
          }
          if (fill(rise) > NOSE_AREA_MOST) {
            let lo = Math.min(rise, NOSE_RISE_MIN)
            if (fill(lo) > NOSE_AREA_MOST) {
              ok = false
              rise = lo
            } else {
              let hi = rise
              for (let it = 0; it < 8; it++) {
                const mid = (lo + hi) / 2
                if (fill(mid) > NOSE_AREA_MOST) hi = mid
                else lo = mid
              }
              rise = lo
            }
          }
        }
        if (ok || attempt >= 12) {
          if (!cRim.length) cMin = -(hTop + hBot)
          const cNear = cMin - 4
          const toe = Math.min(2.5, 0.4 * rise)
          const halfH = 0.5 * (bUp + bDown)
          this.nose = { oy, oz, ny, nz, ty, tz, ka, kb, bc, tri, halfW: aW, halfH, rise: rise + toe / 2, toe, cNear, cFar: cNear - Math.max(8, 0.5 * halfH), aMax: aW * 1.001, bLo: -bDown - 0.001 * halfH, bHi: bUp + 0.001 * halfH, far }
          this.noseRim = rim
          this.noseY = oy
          this.noseFrame = { origin: [0, oy, oz], normal: [0, ny, nz], up: [0, ty, tz], halfWidth: aW, halfHeight: halfH }
          break
        }
        W *= 0.85
        H *= 0.85
      }
    }

    // ----- Cheeks and tufts: placed on the cranium + muzzle -----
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
    // ----- Whisker pads and forehead dome -----
    const preEye: Field = (x, y, z) => this.sculpt(x, y, z)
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
    const field: Field = (x, y, z) => this.sculpt(x, y, z)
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
      const front = this.extremeZ(field, this.zTip0 + 80, -1, this.apexY, ySpan)
      const back = this.extremeZ(field, -this.C - 80, 1, 0, ySpan)
      this.zFront = front.z
      this.zBack = back.z

      // ----- Ray table -----
      this.rT = new Float64Array(NW * NT)
      this.cyT = new Float64Array(NW)
      this.gwT = new Float64Array(NW)
      this.ghT = new Float64Array(NW)
      this.buildTable(field, front.y, back.y)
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
    // The outline was fitted on the cranium and muzzle alone. On the finished surface (with
    // cheeks, and with only the outermost surface of every slice kept) it must still be one
    // closed line on the snout; a nose that is not, at some slider extreme, is made smaller
    // about its middle until it is.
    let outline = this.traceNose()
    if (!outline) {
      // About the foremost point of the snout, which stays inside the outline.
      const N = this.nose!
      const tip = this.hull(this.zFront, 0)
      const bTip = (tip[1] - N.oy) * N.ty + (tip[2] - N.oz) * N.tz
      for (let attempt = 0; !outline && attempt < 12; attempt++) {
        const k = 0.8
        const at = (b: number) => bTip + (b - bTip) * k
        N.ka /= k
        N.kb /= k
        N.halfW *= k
        N.halfH *= k
        N.rise *= k
        N.toe *= k
        N.aMax *= k
        N.bc = at(N.bc)
        N.bLo = at(N.bLo)
        N.bHi = at(N.bHi)
        this.noseRim = this.noseRim.map(([a, b]) => [a * k, at(b)])
        this.noseFrame = { ...this.noseFrame, halfWidth: N.halfW, halfHeight: N.halfH }
        outline = this.traceNose()
      }
    }
    this.noseOutline = outline ?? this.traceNose(true)!
    {
      // The tip of the nose: the foremost point of the pad, on the centre line near the front pole.
      let zn = this.zFront
      for (let k = 0; k <= 40; k++) {
        const zs = this.zFront - 0.015 * k * k
        zn = Math.max(zn, this.point(zs, 0)[2], this.point(zs, Math.PI)[2])
      }
      this.zNoseFront = zn
    }
    this.lip = this.buildLip()
  }

  // ------------------------------------------------------------ nose outline
  /**
   * The nose outline on the finished volume: each point of the outline in the nose's frame,
   * carried onto the surface along the nose's normal. These are the same lines that bound the
   * pad, so the outline is the pad's edge.
   */
  private traceNose(force = false): SurfaceParam[] | null {
    const N = this.nose!
    const f: Field = (x, y, z) => this.sculpt(x, y, z)
    const n = this.noseRim.length - 1
    const out: SurfaceParam[] = []
    for (let k = 0; k <= n; k++) {
      const [a, b] = this.noseRim[k]
      const y0 = N.oy + b * N.ty + N.far * N.ny
      const z0 = N.oz + b * N.tz + N.far * N.nz
      const t = this.march(f, a, y0, z0, 0, -N.ny, -N.nz, 2 * N.far)
      if (t === null) {
        // Off the snout: not a nose, unless it has to be (then stay with the last point that landed).
        if (!force) return null
        out.push(out.length ? { ...out[out.length - 1] } : { z: this.zFront - 1, theta: 0 })
        continue
      }
      // Where it landed, on the head as sculpted (an eye bed does not move the nose, so this is not `paramOf`).
      const at: Vec3 = [a, y0 - N.ny * t, z0 - N.nz * t]
      const z = clamp(at[2], this.zBack, this.zFront - 1e-3)
      const { cy, gw, gh } = this.guides(this.wOfZ(z))
      const theta = clamp(Math.atan2(a / gw, (at[1] - cy) / gh), 1e-4, Math.PI - 1e-4)
      // The surface keeps one point for every direction out of the middle of a slice: where the
      // line landed must be that point, or the outline would be drawn on some other part of the head.
      if (!force && dist3(this.hull(z, theta), at) > 1) return null
      out.push({ z, theta })
    }
    out[0].theta = 0
    out[n].theta = Math.PI
    return out
  }

  // ------------------------------------------------------------ upper lip
  /**
   * The upper lip line, drawn the way it reads from the front: the lip splits a philtrum's
   * length below the nose, each half curves down and out (the :3) and rises again, then the
   * line runs back along the side of the muzzle to the mouth corner. The line is the zero set
   * of one smooth function on the sculpted volume (the mouth sheet, see `lipLevel`), followed
   * from the split to the mouth corner; the pads above it and the tuck along it are functions
   * of the same sheet (see `lipDisp`), so the crease is the line.
   */
  private buildLip(): LipLine {
    const p = this.p
    const zMC = this.zMouthCorner
    const tMo = THETA_MOUTH
    const N = 72
    const low = this.noseOutline[this.noseOutline.length - 1]
    const yNoseLow = this.hull(low.z, low.theta)[1]
    const H = this.nose!.halfH
    // Room below the nose: down to the chin under the front half of the snout.
    let yFloor = Infinity
    for (let k = 0; k <= 24; k++) yFloor = Math.min(yFloor, this.point(lerp(this.zFront - 1, lerp(zMC, this.zFront, 0.5), k / 24), Math.PI)[1])
    const room = Math.max(6, yNoseLow - yFloor)
    const P = Math.min(p.philtrumLength, 0.4 * room)
    const D = Math.min(p.lipCurve, Math.max(0, 0.75 * room - P))
    // The philtrum runs from the bottom of the nose down past `hang` (how far the nose sits
    // above where the lip hangs from) and then its own length. The hang gives way where the
    // philtrum and the curves need the room: the bottom of the curves never comes lower than
    // a quarter of the room above the chin.
    const hang = clamp(yNoseLow - this.yLipHang, 0, Math.max(0, 0.75 * room - P - D))
    const yNose = yNoseLow - hang
    const ySplit = yNose - P
    const yJoin = ySplit - 0.3 * D

    // The front curve stays on the part of the muzzle that faces forward.
    const faceEdge = (y: number): number => {
      const c = this.frontLocate(0.01, y)
      let best = 0
      for (let z = c.z - 0.5; z > zMC; z -= 1.5) {
        const th = this.sideLocate(z, y)
        if (th <= 1e-6 || th >= Math.PI - 1e-6) continue
        if (this.normal(z, th)[2] < 0.4) break
        best = Math.max(best, this.point(z, th)[0])
      }
      return best
    }
    // The curves are sized by the nose; under a small nose on a wide snout (a cat, a rabbit) by
    // the tip of the snout instead, or they would be two little knobs beside the nose.
    const wide = Math.max(p.noseWidth, 0.9 * this.wm0 * this.taper) * p.lipWidth
    const xJoin = Math.max(6, Math.min(1.1 * wide, 0.95 * faceEdge(yJoin)))
    // The bottom of each curve stays on the front of the snout, measured half-way down the
    // curve: at the very bottom a round tip is already turning under, and holding the curve to
    // what faces forward there would squeeze both curves in against the centre line.
    const xLobe = Math.max(3, Math.min(0.5 * wide, 0.55 * xJoin, 0.8 * faceEdge(ySplit - 0.5 * D)))

    // The mouth sheet. In front: the two curves, from the split (0.3 D above the join height)
    // steeply down to the bottom of the curve and back up, rounded on the centre line.
    const round = Math.max(0.8, 0.12 * xLobe)
    const sLobe = h2(xLobe, round) - round
    const sJoin = h2(xJoin, round) - round
    const ratio = (sJoin - sLobe) / sLobe
    // Curvature at the bottom of the curve, kept low enough for the outer half to rise without overshooting.
    const bend = Math.min(2.5, 12 / (ratio * ratio)) * D
    // Along the side: from the mouth corner's height to the join's, reached at the front of the
    // snout, so the line takes the whole length of the muzzle to get there.
    const zEnd = Math.max(zMC + 4, Math.min(this.frontLocate(0.01, yJoin).z, this.zFront - 0.5))
    const yCorner = this.hull(zMC, tMo)[1]
    const rSide = 0.45 * this.hm0
    // In front the pads are broad: they reach most of the way up to the top of the nose, and
    // at least past the philtrum.
    const rFront = Math.max(12, hang + P + 6, PAD_REACH * (hang + P + D + 2 * H))
    const wLow = 8
    const wUp = 6
    const shape: LipShape = {
      yCorner,
      yJoin,
      zCorner: zMC,
      zEnd,
      round,
      sLobe,
      sJoin,
      down: quintic(0.3 * D, -2.4 * D, 0, -0.7 * D, 0, bend),
      rise: quintic(-0.7 * D, 0, bend * ratio * ratio, 0, 0, 0),
      rSide,
      rFront,
      amp: 0,
      zPadA: zMC,
      zPadB: zEnd,
      zFade: zEnd,
      xPhil: Math.max(xLobe, 0.6 * xJoin),
      phil: 0,
      wPhil: Math.max(6, 0.6 * xLobe),
      hPhil: hang + P,
      philClear: Math.max(PHIL_CLEAR, 1 + PHIL_EASE / Math.max(2, this.nose!.bc - this.nose!.bLo)),
      tuck: 0,
      wLow,
      wUp,
      box: { x1: 0, y0: 0, y1: 0, z0: zMC - 4 },
    }
    const level = (z: number, th: number): number => {
      const q = this.hull(z, th)
      return this.lipLevel(shape, q[0], q[1], q[2])
    }

    // The split: on the bottom centre line, where it comes down to the sheet below the nose.
    let zA = Math.min(low.z, this.zFront - 1e-3)
    let zB = zA
    for (let k = 1; k < 200 && zB > zMC; k++) {
      zB = Math.max(zMC, low.z - 0.02 * k * k - 0.05 * k)
      if (level(zB, Math.PI) < 0) break
      zA = zB
    }
    for (let it = 0; it < 40; it++) {
      const zm = (zA + zB) / 2
      if (level(zm, Math.PI) < 0) zB = zm
      else zA = zm
    }

    // Follow the line from the split to the mouth corner: step along it, then drop back onto it.
    const hz = 0.05
    const ht = 0.002
    const frame = (z: number, th: number) => {
      const q0 = this.hull(z, th)
      const dz = z + hz < this.zFront ? hz : -hz
      const dt = th - ht > 0 ? -ht : ht
      const qz = this.hull(z + dz, th)
      const qt = this.hull(z, th + dt)
      const l0 = this.lipLevel(shape, q0[0], q0[1], q0[2])
      const Fz: Vec3 = [(qz[0] - q0[0]) / dz, (qz[1] - q0[1]) / dz, (qz[2] - q0[2]) / dz]
      const Ft: Vec3 = [(qt[0] - q0[0]) / dt, (qt[1] - q0[1]) / dt, (qt[2] - q0[2]) / dt]
      const lz = (this.lipLevel(shape, qz[0], qz[1], qz[2]) - l0) / dz
      const lt = (this.lipLevel(shape, qt[0], qt[1], qt[2]) - l0) / dt
      return { q0, l0, Fz, Ft, lz, lt }
    }
    const raw: SurfaceParam[] = [{ z: (zA + zB) / 2, theta: Math.PI }]
    const rawPts: Vec3[] = [this.hull(raw[0].z, Math.PI)]
    let dir: Vec3 = [1, 0, 0]
    let z = raw[0].z
    let th = Math.PI
    let ds = 1.2
    let arrived = false
    for (let stepNo = 0; stepNo < 1500 && !arrived; stepNo++) {
      const f = frame(z, th)
      // Along the line: across the gradient of the sheet on the surface.
      const tz = -f.lt
      const tt = f.lz
      const T: Vec3 = [f.Fz[0] * tz + f.Ft[0] * tt, f.Fz[1] * tz + f.Ft[1] * tt, f.Fz[2] * tz + f.Ft[2] * tt]
      const tl = h3(T[0], T[1], T[2])
      if (tl < 1e-9) break
      const sgn = dot(T, dir) < 0 ? -1 : 1
      const last = rawPts[rawPts.length - 1]
      let stepped = false
      for (; ds > 0.05; ds /= 2) {
        let zn = clamp(z + (tz * sgn * ds) / tl, this.zBack + 1, this.zFront - 1e-3)
        let tn = clamp(th + (tt * sgn * ds) / tl, 0.02, Math.PI)
        // Back onto the line, by the shortest way along the surface.
        let off = Infinity
        for (let it = 0; it < 4; it++) {
          const g = frame(zn, tn)
          off = Math.abs(g.l0)
          if (off < 1e-3) break
          const E = dot(g.Fz, g.Fz)
          const F = dot(g.Fz, g.Ft)
          const G = dot(g.Ft, g.Ft)
          const den = G * g.lz * g.lz - 2 * F * g.lz * g.lt + E * g.lt * g.lt
          if (den < 1e-12) break
          zn = clamp(zn - (g.l0 * (G * g.lz - F * g.lt)) / den, this.zBack + 1, this.zFront - 1e-3)
          tn = clamp(tn - (g.l0 * (E * g.lt - F * g.lz)) / den, 0.02, Math.PI)
        }
        const q = this.hull(zn, tn)
        const move = sub(q, last)
        const moved = h3(move[0], move[1], move[2])
        // A good step lands on the line, about one step further along it: not sideways, not back.
        if (off < 0.05 && moved > 0.3 * ds && moved < 2.5 * ds && dot(move, T) * sgn > 0.5 * moved * tl) {
          if (zn <= zMC) arrived = true
          else {
            dir = scale(move, 1 / moved)
            raw.push({ z: zn, theta: tn })
            rawPts.push(q)
            z = zn
            th = tn
          }
          stepped = true
          break
        }
      }
      if (!stepped) break
      ds = Math.min(1.2, ds * 2)
    }
    if (!arrived) {
      // The line could not be followed any further along the surface: it has come to where the
      // snout runs into the face, which the surface crosses in a step (a very short snout, or
      // one set low on the face). From there the line is found slice by slice instead, going
      // back: in each slice, the point at the sheet's height that is nearest the last one. Seen
      // from the side that is the sheet's own curve, so the line cannot double back on itself.
      const dt = 0.02
      for (let zs = z - 1; zs > zMC; zs -= 1) {
        const g0 = level(zs, th)
        let found = Math.abs(g0) < 1e-3 ? th : NaN
        for (let k = 1; k <= 80 && Number.isNaN(found); k++) {
          for (const sg of [-1, 1]) {
            const ta = clamp(th + sg * (k - 1) * dt, 0.02, Math.PI)
            const tb = clamp(th + sg * k * dt, 0.02, Math.PI)
            if (ta === tb) continue
            const ga = k === 1 ? g0 : level(zs, ta)
            const gb = level(zs, tb)
            if (ga * gb > 0) continue
            let lo = ta
            let hi = tb
            let glo = ga
            for (let it = 0; it < 24; it++) {
              const mid = (lo + hi) / 2
              const gm = level(zs, mid)
              if (gm * glo > 0) {
                lo = mid
                glo = gm
              } else hi = mid
            }
            found = (lo + hi) / 2
            break
          }
        }
        if (Number.isNaN(found)) continue
        th = found
        raw.push({ z: zs, theta: th })
        rawPts.push(this.hull(zs, th))
      }
    }
    raw.push({ z: zMC, theta: tMo })
    rawPts.push(this.hull(zMC, tMo))
    raw.reverse()
    rawPts.reverse()

    // Resample evenly along the line; note where the front curve starts and where it is lowest.
    const arc = [0]
    for (let i = 1; i < rawPts.length; i++) arc.push(arc[i - 1] + dist3(rawPts[i], rawPts[i - 1]))
    const total = arc[arc.length - 1]
    let sFront = 0
    let sLow = 0
    let xEnd = xJoin
    let zJoin = zEnd
    {
      // From the split outward: the front curve runs to the join, or to where the snout turns away to the side.
      let iJoin = 0
      for (let i = rawPts.length - 1; i >= 0; i--) {
        iJoin = i
        const x = rawPts[i][0]
        if (x >= xJoin) break
        if (i < rawPts.length - 3 && this.normal(raw[i].z, raw[i].theta)[2] < 0.25) break
      }
      xEnd = clamp(rawPts[iJoin][0], 1, xJoin)
      zJoin = raw[iJoin].z
      sFront = arc[iJoin]
      let iLow = rawPts.length - 1
      // The bottom of the curve is where the sheet puts it, not the lowest traced point: on a
      // line that runs on down to a low mouth corner that would be the corner itself.
      for (let i = rawPts.length - 1; i >= iJoin; i--) if (Math.abs(rawPts[i][0] - xLobe) < Math.abs(rawPts[iLow][0] - xLobe)) iLow = i
      sLow = arc[iLow]
    }
    // A point between two traced ones is put back onto the line itself (the shortest way along
    // the surface, a step only counting when it brings the point closer): where the surface is
    // steep from one slice to the next, half-way between two points of the line is not on it.
    const onLine = (z0: number, t0: number): SurfaceParam => {
      let zq = z0
      let tq = t0
      let g = frame(zq, tq)
      const off0 = Math.abs(g.l0)
      for (let it = 0; it < 8 && Math.abs(g.l0) > 1e-3; it++) {
        const E = dot(g.Fz, g.Fz)
        const F = dot(g.Fz, g.Ft)
        const G = dot(g.Ft, g.Ft)
        const den = G * g.lz * g.lz - 2 * F * g.lz * g.lt + E * g.lt * g.lt
        if (den < 1e-12) break
        let dzq = -(g.l0 * (G * g.lz - F * g.lt)) / den
        let dtq = -(g.l0 * (E * g.lt - F * g.lz)) / den
        let better = false
        for (let k = 0; k < 5 && !better; k++, dzq /= 2, dtq /= 2) {
          const zn = clamp(zq + dzq, this.zBack + 1, this.zFront - 1e-3)
          const tn = clamp(tq + dtq, 0.02, Math.PI)
          const gn = frame(zn, tn)
          if (Math.abs(gn.l0) < Math.abs(g.l0)) {
            zq = zn
            tq = tn
            g = gn
            better = true
          }
        }
        if (!better) break
      }
      return Math.abs(g.l0) < off0 ? { z: zq, theta: tq } : { z: z0, theta: t0 }
    }
    const params: SurfaceParam[] = []
    let frontStart = 0
    let lobe = 0
    for (let k = 0, i = 1; k < N; k++) {
      const sk = (total * k) / (N - 1)
      while (i < arc.length - 1 && arc[i] < sk) i++
      const t = clamp((sk - arc[i - 1]) / Math.max(1e-9, arc[i] - arc[i - 1]), 0, 1)
      const a = raw[i - 1]
      const b = raw[i]
      params.push(onLine(lerp(a.z, b.z, t), lerp(a.theta, b.theta, t)))
      if (sk <= sFront + 1e-9) frontStart = k
      if (sk <= sLow + 1e-9) lobe = k
    }
    params[0] = { z: zMC, theta: tMo }
    params[N - 1] = { z: params[N - 1].z, theta: Math.PI }
    frontStart = clamp(frontStart, 1, N - 4)
    lobe = clamp(lobe, frontStart + 1, N - 2)

    // Pads, philtrum and tuck. A fur or foam piece that holds a whole lobe has to stretch over
    // it, and the pattern cuts a piece in two from 12% up, so the pads are low, broad domes
    // (2.5 mm at the default 0.5) and the lobes are drawn as much by the two grooves that run
    // along seams: the lip line and the philtrum. A narrow lip (short curves on a slim snout or
    // on a small round tip) gets less of all three: the relief would be too curved across for
    // the fur.
    const size = Math.min(1, xEnd / 25, (2 * xLobe) / 25)
    let full = PAD_HEIGHT * size
    let x1 = 0
    let y0 = Infinity
    let y1 = -Infinity
    for (const q of rawPts) {
      x1 = Math.max(x1, q[0])
      y0 = Math.min(y0, q[1])
      y1 = Math.max(y1, q[1])
    }
    const reach = Math.max(rSide, rFront)
    // Full pads over the front curves; behind the join they come down to their size along the side.
    shape.zPadB = Math.max(zJoin, zMC + 8)
    shape.zPadA = Math.max(zMC, shape.zPadB - Math.max(14, 0.4 * (shape.zPadB - zMC)))
    shape.zFade = Math.min(shape.zPadB, lerp(zMC, shape.zPadB, 0.6) + 6)
    shape.box = { x1: x1 + reach, y0: y0 - wLow - LIP_SOFT, y1: y1 + 2.5 * reach, z0: zMC - 4 }
    {
      // The pads stay behind the tip of the nose: measure them at height 1 over the front of the
      // snout. The highest pad there is room for is what the Lip puff slider reaches at its top,
      // so the whole slider does something on every snout.
      shape.amp = 1
      this.lipShape = shape
      let most = Infinity
      for (let i = 0; i < 22; i++) {
        const zs = this.zFront - 0.4 - 0.09 * i * i
        if (zs <= zMC) break
        for (let j = 0; j <= 16; j++) {
          const ts = lerp(0.3 * Math.PI, Math.PI, j / 16)
          const q = this.hull(zs, ts)
          const d = this.lipDisp(q)
          if (d < 1e-3) continue
          const n = this.hullNormal(zs, ts, q)
          if (n[2] > 0.05) most = Math.min(most, (this.zNoseFront - NOSE_LEAD - q[2]) / (n[2] * d))
        }
      }
      full = Math.min(full, Math.max(0, PAD_ROOM * most))
    }
    const puff = p.lipPuff * size
    shape.amp = p.lipPuff * full
    // Lip puff 0 leaves the snout as it is: no pads and no grooves. From a little above 0 the
    // crease is there, whatever room the pads have.
    const on = smoothstep(0, 0.1, p.lipPuff)
    shape.tuck = on * (0.6 + 1.2 * puff)
    shape.phil = PHIL_DEPTH * puff
    this.lipShape = on > 0 ? shape : null
    return { params, frontStart, lobe }
  }

  /**
   * The mouth sheet at a point of the sculpted volume: its height above the lip line, measured
   * across the line (mm). 0 on the line, positive on the upper lip, negative below. Smooth
   * everywhere, and even in x, so nothing built on it can crease except along the line itself.
   */
  private lipLevel(L: LipShape, x: number, y: number, z: number): number {
    // Along the side the lip leaves the join's height gently and comes to the mouth corner's
    // at a slope: most of the way to the corner's height is made along the back half of the
    // snout, so a low mouth corner does not pull the line down across the front.
    let ys = L.yJoin
    let dys = 0
    if (z < L.zEnd) {
      const s = (L.zEnd - z) / (L.zEnd - L.zCorner)
      if (s >= 1) ys = L.yCorner
      else {
        ys = L.yJoin + (L.yCorner - L.yJoin) * s * s * s * (2.5 - 1.5 * s)
        dys = ((L.yJoin - L.yCorner) * s * s * (7.5 - 6 * s)) / (L.zEnd - L.zCorner)
      }
    }
    // In front the two curves hang below (and, at the split, stand above) that height.
    let f = 0
    let df = 0
    const r = Math.sqrt(x * x + L.round * L.round)
    const s = r - L.round
    if (s < L.sJoin) {
      let c: number[]
      let t: number
      let w: number
      if (s <= L.sLobe) {
        c = L.down
        w = L.sLobe
        t = s / w
      } else {
        c = L.rise
        w = L.sJoin - L.sLobe
        t = (s - L.sLobe) / w
      }
      f = c[0] + t * (c[1] + t * (c[2] + t * (c[3] + t * (c[4] + t * c[5]))))
      df = (((c[1] + t * (2 * c[2] + t * (3 * c[3] + t * (4 * c[4] + t * 5 * c[5])))) / w) * x) / r
    }
    const h = y - ys - f
    // Height to distance: divide by the slope of the sheet near the line; far from it (where a
    // steep stretch of the line no longer says how far away the line is) leave the height as it is.
    const g = Math.sqrt(1 + df * df + dys * dys) - 1
    return g < 1e-9 ? h : h / (1 + (g * 40) / (40 + h * h))
  }

  /**
   * Upper lip shape at a point of the sculpted volume: the pads stand above the lip line (they
   * round up from it, reach their height a quarter of the way up and ease out beside the nose
   * and up the side of the muzzle), with a dip between them under the nose (the philtrum), and
   * the surface tucks in along the line from both sides, so the upper lip closes over the lower
   * one in one soft groove whose bottom is the line. Everything fades out toward the mouth
   * corner, and gives way to the nose.
   */
  private lipDisp(q: Vec3): number {
    const L = this.lipShape
    if (!L) return 0
    const x = q[0] < 0 ? -q[0] : q[0]
    const { box } = L
    if (x > box.x1 || q[1] < box.y0 || q[1] > box.y1 || q[2] < box.z0) return 0
    const fade = smoothstep(L.zCorner, L.zFade, q[2])
    if (fade <= 0) return 0
    const toFront = smoothstep(L.zPadA, L.zPadB, q[2])
    const reach = lerp(L.rSide, L.rFront, toFront)
    const h = this.lipLevel(L, x, q[1], q[2])
    if (h >= reach + LIP_SOFT || h <= -L.wLow - LIP_SOFT) return 0
    let disp = 0
    if (h > 0) {
      // The pad: level at the line, then up its profile.
      const u = (h < 2 * LIP_SOFT ? (h * h) / (4 * LIP_SOFT) : h - LIP_SOFT) / reach
      let dip = 1
      if (x < L.xPhil) {
        const t = 1 - (x * x) / (L.xPhil * L.xPhil)
        dip = 1 - (1 - PHILTRUM) * t * t * t
      }
      disp = L.amp * lerp(PAD_SIDE, 1, toFront) * dip * padProfile(u)
    }
    // The tuck: deepest on the line, gone a few mm above and below it.
    const w = h > 0 ? L.wUp : L.wLow
    const c = 1 - (Math.sqrt(h * h + LIP_SOFT * LIP_SOFT) - LIP_SOFT) / w
    if (c > 0) disp -= L.tuck * c * c
    // Nothing of the lip on the nose itself; the philtrum runs up to the nose's bottom point.
    const clear = this.noseClear(x, q[1], q[2])
    if (L.phil > 0 && h > 0 && x < L.wPhil) {
      const t = 1 - (x * x) / (L.wPhil * L.wPhil)
      const groove = L.phil * t * t * t * smoothstep(0, 5, h) * (1 - smoothstep(L.hPhil - 2, L.hPhil + 4, h))
      if (groove > 0) return (disp * clear - groove * this.noseClear(x, q[1], q[2], L.philClear)) * fade
    }
    return disp * fade * clear
  }

  /**
   * How much room the nose leaves other features at a point: 0 inside its outline (as far back
   * from the nose's face as the nose pad goes), 1 from PAD_CLEAR times the outline outward.
   */
  private noseClear(x: number, y: number, z: number, full = PAD_CLEAR): number {
    const N = this.nose
    if (!N) return 1
    const dy = y - N.oy
    const dz = z - N.oz
    const c = dy * N.ny + dz * N.nz
    if (c <= N.cFar) return 1
    const b = dy * N.ty + dz * N.tz - N.bc
    const a = x < 0 ? -x : x
    if (b <= (N.bLo - N.bc) * full || b >= (N.bHi - N.bc) * full || a >= N.aMax * full) return 1
    const g = noseGauge(a * N.ka, b * N.kb, N.tri)
    return g >= full ? 1 : 1 - (1 - smoothstep(1, full, g)) * smoothstep(N.cFar, N.cNear, c)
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
      let dR = h2(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - R
      if (dR < 0) {
        // Inside, the true distance has an edge along each diagonal (the corners of the box
        // shrink to points R below the surface), and the rounded tip, which is shaped by the
        // depth below the surface, would get a ridge there. So the depth is measured with
        // boxes whose corners shrink in proportion instead: they stay round all the way in.
        const tSide = R - qx
        const tTop = R - qy
        if (qy + 0.5 * tSide <= 0) dR = -tSide
        else if (qx + 0.5 * tTop <= 0) dR = -tTop
        else {
          const b = qx + qy + R
          dR = 2 * (b - Math.sqrt(Math.max(0, b * b - (qx * qx + qy * qy - R * R))))
        }
      }
      d += (dR - d) * this.muzBox
    }
    // Front face: it leans back in every direction from its foremost point under the nose, and
    // slopes back further below the lip for the chin.
    const rc = this.recede
    const xa = x / LEAN_WIDE
    const ya = y - this.apexY
    const front = z - this.apexZ + LEAN * (Math.sqrt(xa * xa + ya * ya + LEAN_SOFT * LEAN_SOFT) - LEAN_SOFT) + this.chinSlope * softplus(this.yRecede - y, 8)
    let stretch = Math.sqrt(1 + rc * rc)
    let r = this.rTip
    // Under the nose the corner to the bridge is the nose's own, not the snout's.
    const w = (1 - smoothstep(this.topX0, this.topX1, Math.abs(x))) * smoothstep(this.topY0, this.topY1, y)
    if (w > 0) {
      r = lerp(r, this.topR, w)
      stretch = lerp(stretch, this.topK, w)
    }
    // The front is measured short by `stretch`, which is what draws its corners out along the snout.
    d = roundMax(d, front / stretch, r)
    d = roundMax(d, this.zM0 - z, 0.4 * this.C)
    return d
  }

  /**
   * How far the nose pad lifts the surface at a point, along the nose's normal (mm): the pad is
   * laid on the snout, so it follows whatever the snout does underneath (it wraps the corner it
   * sits on) and it starts exactly at the outline. It is a dome `rise` high (see `noseDome`) that
   * leaves the snout in a small hollow (over the first `toe` mm of height, just inside the
   * outline) instead of at an edge.
   */
  private noseLift(x: number, y: number, z: number): number {
    const N = this.nose!
    const dy = y - N.oy
    const dz = z - N.oz
    const c = dy * N.ny + dz * N.nz
    if (c <= N.cFar) return 0
    const b = dy * N.ty + dz * N.tz
    if (b <= N.bLo || b >= N.bHi) return 0
    const a = x < 0 ? -x : x
    if (a >= N.aMax) return 0
    const ua = a * N.ka
    const ub = (b - N.bc) * N.kb
    const g = noseGauge(ua, ub, N.tri)
    if (g >= 1) return 0
    const r = N.rise * noseDome(ua * ua + ub * ub, g * g)
    let h = r >= N.toe ? r - 0.5 * N.toe : (r * r) / (2 * N.toe)
    if (c < N.cNear) h *= smoothstep(N.cFar, N.cNear, c)
    return h
  }

  /** Fillet between skull and muzzle: generous at the stop and cheeks, none toward the nose. */
  private stopBlend(z: number): number {
    const t = clamp((z - (this.zFace - 0.15 * this.C)) / (0.15 * this.C + 0.55 * this.muzLen), 0, 1)
    return lerp(this.kStop, 4, t * t * (3 - 2 * t))
  }

  /** The sculpted volume: cranium, muzzle, cheeks and tufts. The surface tables are made from this. */
  private sculpt(x: number, y: number, z: number): number {
    let d = smin(this.cran(x, y, z), this.muz(x, y, z), this.stopBlend(z))
    const ax = Math.abs(x)
    const c = this.cheek
    const t = this.tuft
    if (!c && !t) return d
    // On a very short snout the fillet of a cheek reaches round to the front and swells it more
    // beside the centre line than on it. Around the foremost point of the snout the fillets
    // fade out, so that point stays where it is: on the centre line, under the nose. What they
    // fade to is a fillet too, a small one: a plain union would leave an edge where a cheek
    // meets the snout within that distance.
    const ya = y - this.apexY
    const za = z - this.apexZ
    const r2 = x * x + ya * ya + za * za
    const own = r2 >= TIP_FREE * TIP_FREE ? 1 : smoothstep(TIP_OWN, TIP_FREE, Math.sqrt(r2))
    if (c) {
      const e = ellipsoid(ax - c.cx, y - c.cy, z - c.cz, c.rx, c.ry, c.rz)
      const full = smin(d, e, this.kCheek)
      d = own >= 1 ? full : lerp(smin(d, e, Math.min(TIP_FILLET, this.kCheek)), full, own)
    }
    if (t) {
      const e = ellipsoid(ax - t.cx, y - t.cy, z - t.cz, t.rx, t.ry, t.rz)
      const full = smin(d, e, this.kTuft)
      d = own >= 1 ? full : lerp(smin(d, e, Math.min(TIP_FILLET, this.kTuft)), full, own)
    }
    return d
  }

  /** The sculpted volume with the nose pad on it: a point is inside if it is inside the sculpted volume once the pad's height is taken off along the nose's normal (which is how `featured` lays the pad on). */
  private volume(x: number, y: number, z: number): number {
    const N = this.nose
    if (N) {
      const h = this.noseLift(x, y, z)
      if (h > 0) return this.sculpt(x, y - h * N.ny, z - h * N.nz)
    }
    return this.sculpt(x, y, z)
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
  private extremeZ(f: Field, zStart: number, dir: 1 | -1, yGuess: number, ySpan: number): { z: number; y: number } {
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
    return { z: -dir * best, y: bestY }
  }

  // ------------------------------------------------------------ ray table
  private zOfW(w: number): number {
    return this.zFront - (this.zFront - this.zBack) * 0.5 * (1 - Math.cos(Math.PI * w))
  }

  private wOfZ(z: number): number {
    const c = clamp(1 - (2 * (this.zFront - z)) / (this.zFront - this.zBack), -1, 1)
    return Math.acos(c) / Math.PI
  }

  private buildTable(f: Field, yFront: number, yBack: number) {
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
    // Poles: zero radius, centred on the pole itself; guides from the neighbours.
    for (const [i, n, y] of [
      [0, 1, yFront],
      [NW - 1, NW - 2, yBack],
    ]) {
      this.cyT[i] = y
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
    // The slice centre moves steadily toward a pole (the tip is rarely the same above and below
    // it), so past the pole it is continued in a straight line.
    const C = this.cyT
    const cy = cr(i1 === 0 ? 2 * C[0] - C[1] : C[i0], C[i1], C[i2], i1 === NW - 2 ? 2 * C[NW - 1] - C[NW - 2] : C[i3], t)
    return { cy, gw: Math.max(0.1, g(this.gwT)), gh: Math.max(0.1, g(this.ghT)) }
  }

  /**
   * Final surface point: the sculpted volume with the small features along its normal, made
   * flat around a flat eye, and the nose pad laid on top of that.
   */
  point(z: number, theta: number): Vec3 {
    return this.surface(z, theta, this.bed)
  }

  /** `point`, with the given eye bed (or none: the head as it is before the bed). */
  private surface(z: number, theta: number, bed: EyeBed | null, pad = true): Vec3 {
    const b = this.hull(z, theta)
    const N = pad ? this.nose : null
    // The nose pad is laid on along the nose's own normal, so the nose is its outline carried
    // straight out: the same shape from the direction it faces, whatever the snout does under
    // it. (An eye bed leaves the snout under the nose alone, see `bedAt`.)
    const lift = N ? this.noseLift(b[0], b[1], b[2]) : 0
    const q = this.featured(z, theta, b, lift)
    const f = bed ? this.flatten(q, bed) : q
    return lift > 0 ? [f[0], f[1] + lift * N!.ny, f[2] + lift * N!.nz] : f
  }

  /** Outward normal of the sculpted volume at hull(z, theta) = b. At the poles it points straight ahead or back. */
  private hullNormal(z: number, theta: number, b: Vec3): Vec3 {
    const pole: Vec3 = z > 0 ? [0, 0, 1] : [0, 0, -1]
    const dz = z - this.zBack > 1 ? -0.4 : 0.4
    const pz = this.hull(z + dz, theta)
    const pt = this.hull(z, theta + 0.01)
    const Fz = scale(sub(pz, b), 1 / dz)
    const Ft = scale(sub(pt, b), 100)
    if (h3(Ft[0], Ft[1], Ft[2]) < 1e-6) return pole
    return normalize(cross(Fz, Ft), pole)
  }

  /**
   * The direction a feature of height d (negative: sunk in) is raised along at hull(z, theta) = b:
   * the normal of the sculpted volume as seen at the scale of the feature (see RAISE_SPAN). On an
   * even surface that is the normal at the point; across a tight hollow or a sharp corner it
   * turns gradually from one side to the other, so what is raised there keeps its order.
   */
  private raiseNormal(z: number, theta: number, b: Vec3, d: number): Vec3 {
    const pole: Vec3 = z > 0 ? [0, 0, 1] : [0, 0, -1]
    const dz = z - this.zBack > 1 ? -0.4 : 0.4
    const pz = this.hull(z + dz, theta)
    const pt = this.hull(z, theta + 0.01)
    const Fz = scale(sub(pz, b), 1 / dz)
    const Ft = scale(sub(pt, b), 100)
    const lt = h3(Ft[0], Ft[1], Ft[2])
    if (lt < 1e-6) return pole
    const fine = normalize(cross(Fz, Ft), pole)
    const span = RAISE_SPAN * Math.abs(d) - RAISE_FINE
    if (span <= 0.5) return fine
    // The same span along the surface both ways, in each direction: the steps in z and theta
    // that cover it where the surface is as steep as it is here.
    const sz = span / Math.max(1, h3(Fz[0], Fz[1], Fz[2]))
    const st = Math.min(0.5, span / lt)
    const z0 = Math.max(z - sz, this.zBack + 1e-3)
    const z1 = Math.min(z + sz, this.zFront - 1e-3)
    const Tz = sub(this.hull(z1, theta), this.hull(z0, theta))
    const Tt = sub(this.hull(z, theta + st), this.hull(z, theta - st))
    const wide = normalize(cross(Tz, Tt), fine)
    const w = smoothstep(0.5, 1.5, span)
    return normalize([fine[0] + (wide[0] - fine[0]) * w, fine[1] + (wide[1] - fine[1]) * w, fine[2] + (wide[2] - fine[2]) * w], fine)
  }

  /**
   * The sculpted volume at b = hull(z, theta) plus the small features (brow, sockets, pads)
   * along its normal. `lift` is the height of the nose pad there, which goes on afterwards.
   */
  private featured(z: number, theta: number, b: Vec3, lift: number): Vec3 {
    let d = this.bumpAt(b[0], b[1], b[2]) + this.lipDisp(b)
    if (d === 0) return b
    const n = this.raiseNormal(z, theta, b, d)
    if (d > 0 && n[2] > 0) {
      // Nothing raised from the surface stands out in front of the nose: close to its tip the
      // height is held back, smoothly, to the room left behind it.
      const room = (this.zNoseFront - NOSE_LEAD - b[2] - (lift > 0 ? lift * this.nose!.nz : 0)) / n[2]
      // Up to most of the room a feature is left as it is (the lip pads are sized to stay under
      // that, so this does not touch them); beyond, it levels off smoothly at the room there is.
      const free = (PAD_ROOM + 0.05) * room
      if (room <= 0) d = 0
      else if (d > free) d = room - (room - free) * Math.exp(-(d - free) / (room - free))
    }
    return [b[0] + n[0] * d, b[1] + n[1] * d, b[2] + n[2] * d]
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
    // Nor on the nose: a snout set high between the eyes comes within reach of their beds, and
    // a bed would pull the corners of the nose onto the eye's plane.
    const W = 0.9995 * (1 - smoothstep(bd.margin, bd.margin + fall, out)) * smoothstep(0, bd.midFade, x0) * this.noseClear(x0, q[1], q[2])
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
    // Past a pole the rows continue as their mirror image with the sign turned (the radius
    // grows in proportion to w away from a pole), so the surface comes to the pole as a smooth
    // cap rather than a small flat spot.
    const row = (i: number): number => {
      if (i < 0) return -row(-i)
      if (i > NW - 1) return -row(2 * (NW - 1) - i)
      const ii = i * NT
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
    const p = this.surface(z, Math.atan2(q[0] / gw, (q[1] - cy) / gh), null)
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

  /**
   * The v of each of the nv + 1 rows of a render mesh, from the front pole to the back. The
   * rows are MESH_FRONT times as close together over the front of the snout, where the nose and
   * the lips are (small round shapes that an even spacing would cut into facets), and evenly
   * spaced over the rest of the head; in between the spacing changes gradually.
   */
  meshRows(nv: number): Float64Array {
    let zFine = this.zFront - 12
    for (const q of this.noseOutline) zFine = Math.min(zFine, q.z)
    for (let k = this.lip.frontStart; k < this.lip.params.length; k++) zFine = Math.min(zFine, this.lip.params[k].z)
    const vA = this.vOfZ(zFine - 4)
    const vB = Math.max(this.vOfZ(zFine - 34), vA + 0.02)
    // Rows per unit of v, up to a constant; its running total places the rows.
    const M = 512
    const cum = new Float64Array(M + 1)
    for (let i = 1; i <= M; i++) {
      const v = (i - 0.5) / M
      cum[i] = cum[i - 1] + 1 + (MESH_FRONT - 1) * (1 - smoothstep(vA, vB, v))
    }
    const rows = new Float64Array(nv + 1)
    for (let j = 1, i = 1; j < nv; j++) {
      const want = (cum[M] * j) / nv
      while (cum[i] < want) i++
      rows[j] = (i - 1 + (want - cum[i - 1]) / (cum[i] - cum[i - 1])) / M
    }
    rows[nv] = 1
    return rows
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
    const t = this.march((a, b, c) => this.sculpt(a, b, c), x, y, z0, 0, 0, -1, z0 - this.zBack + 40)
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
      // The top line without the nose pad: the back edge of a pad lying on the bridge is a
      // bend too, and it is not the stop.
      ys.push(this.surface(z, 0, this.bed, false)[1])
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
    // The length runs to the tip of the nose, which stands in front of the snout's own front pole.
    return { width: maxX - minX, height: maxY - minY, length: Math.max(this.zFront, this.zNoseFront) - this.zBack }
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
