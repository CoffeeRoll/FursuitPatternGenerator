import type { HeadParams } from './params'
import { EyeOutline } from './eyeShape'
import { TEMPLATE_RADII, headSdf } from './mannequin'
import { type NosePlan, nosePlan, seatNose, triangleShare } from './noseShape'
import { type Vec3, DEG, add, clamp, cross, dot, lerp, normalize, scale, smin, smoothstep, sub } from '../geometry/vec'

/**
 * Parametric head surface.
 *
 * The head is sculpted as a smooth volume: a rounded cranium, a tapered muzzle
 * with the lower jaw and cheek masses, joined with generous fillets (smooth
 * unions of signed distance fields), and a nose pad seated on the top front
 * corner of the muzzle. Small features (forehead dome, brow ridge, eye sockets,
 * whisker pads, the upper lip) are smooth displacements of that field. Nothing
 * is stuck on: every transition is rounded.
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

/** The upper lip line seen from the front (see `lipFrontY`). */
interface LipCurve {
  /** Height where the lip splits under the nose. */
  ySplit: number
  /** How far each curve dips below the split, and where (x) its lowest point is. */
  drop: number
  xLobe: number
  /** Where the curve has risen again to yJoin and carries on along the side of the muzzle. */
  xJoin: number
  yJoin: number
  /** Rounds off the peak where the two curves meet (mm). */
  peak: number
}

/** The upper lip's pads and the tuck under them (see `lipDisp`). */
interface LipShape extends LipCurve {
  /** Toward the mouth corner the whole line comes down (or up) from the front curve's height, by yJoin - yCorner at zCorner and not at all from zJoin forward. */
  yCorner: number
  zCorner: number
  zJoin: number
  /** z of the end of the front curve: the pads are fullest from here forward. */
  zFront: number
  /** How far the pads reach above the line along the side and in front. */
  rSide: number
  rFront: number
  amp: number
  /** The pad height and tuck that set how wide the pad is: those of `amp`, but no more than at LIP_PUFF_FIT. */
  ampFoot: number
  tuckFoot: number
  /** How far the lower lip sits in under the line. */
  tuck: number
  /** Height above the line over which the fullest pad rolls under to it. */
  roll: number
  /** The nose's lower edge seen from the front: yTip at the centre, climbing by noseSlope per mm outward. */
  yTip: number
  /** How much further below the nose the lip splits than the philtrum slider alone puts it (see `mouthDrop`). */
  philtrum: number
  noseSlope: number
  noseRound: number
  /** Top of the front of the snout: the pads end below it. */
  yTop: number
  box: { x1: number; y0: number; y1: number; z0: number }
}

/** The nose pad (see `HeadModel.noseGaugeAt`). */
interface NosePad {
  plan: NosePlan
  /** Half-width, half-height (seen along the nose's axis) and greatest thickness (mm). */
  W: number
  H: number
  T: number
  /** The nose's axis: (0, sin, cos). */
  sin: number
  cos: number
  /** The outline is measured from this point of the snout, `offset` up the plane square to the axis. */
  qy: number
  qz: number
  offset: number
  /** The pad ends where the snout lies deeper than this behind that plane (fading over `fade`) ... */
  deep: number
  fade: number
  /** ... and below this height, so it can never show on another part of the head. */
  yLow: number
  /** How much thinner the pad is at its bottom tip (0 = as thick as the rest). */
  thin: number
  /** Share of the way from the middle to the edge over which the pad comes down to nothing (see PAD_RIM). */
  rim: number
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
/** The bed's blend ends this far short of the nose's edge (mm), and is never narrower than this next to it (mm). */
const EYE_BED_NOSE_CLEAR = 4
const EYE_BED_NOSE_FALL_MIN = 4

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
 * Height of the upper lip line seen from the front, at x >= 0: from the split under the nose it
 * drops steeply, rounds out at xLobe (`drop` below the split), rises again and levels off at
 * xJoin. Smooth in x, also across the centre (the peak is rounded), so shapes built on the
 * height above this line are smooth too.
 */
function lipFrontY(c: LipCurve, x: number): number {
  if (x >= c.xJoin) return c.yJoin
  if (x <= c.xLobe) {
    const u = 1 - (Math.sqrt(x * x + c.peak * c.peak) - c.peak) / (Math.sqrt(c.xLobe * c.xLobe + c.peak * c.peak) - c.peak)
    return c.ySplit - c.drop * (1 - u * u * u)
  }
  // (Half a cosine wave: of the smooth ways up from one level to another it is the least
  // tightly curved, and fur rolled over a tight curve of the line has to stretch.)
  const t = (x - c.xLobe) / (c.xJoin - c.xLobe)
  return c.ySplit - c.drop + (c.yJoin - c.ySplit + c.drop) * 0.5 * (1 - Math.cos(Math.PI * t))
}

/**
 * How much of its fall to the mouth corner the lip line has taken at z: all of it at the corner
 * (zCorner), none from zEase forward, along a parabola that is level where it meets the front.
 */
function lipSweep(zCorner: number, zEase: number, z: number): number {
  if (z >= zEase) return 0
  const w = z <= zCorner ? 1 : (zEase - z) / (zEase - zCorner)
  return w * w
}

/** Smooth displacement: amplitude * (1 - d^2)^3 inside an ellipsoid. Mirrored ones use |x|. */
interface Bump {
  cx: number
  cy: number
  cz: number
  rx: number
  ry: number
  rz: number
  /** Reach toward the back of the head where it is shorter than rz. */
  rzBack?: number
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
const dist3 = (a: Vec3, b: Vec3) => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)
const h3 = (a: number, b: number, c: number) => Math.sqrt(a * a + b * b + c * c)
const softplus = (a: number, k: number) => (a > 8 * k ? a : a < -8 * k ? k * Math.exp(a / k) : k * Math.log1p(Math.exp(a / k)))

/** Slope (0..1) of the last `softplusD` call. */
let spSlope = 0
/** softplus(a, k), leaving its slope in `spSlope`. */
function softplusD(a: number, k: number): number {
  if (a > 8 * k) {
    spSlope = 1
    return a
  }
  if (a < -8 * k) {
    spSlope = 0
    return 0
  }
  const e = Math.exp(a / k)
  spSlope = e / (1 + e)
  return k * Math.log1p(e)
}

/** Smooth 0..1 step with no jump in curvature at either end. */
function ease(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * t * (10 - t * (15 - 6 * t))
}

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

/**
 * Tilt of the nose's axis above straight ahead, on a snout with a level bridge: at nose position
 * 0.5 (astride the top front corner) and at position 1 (on top of the snout). Up to the corner
 * the tilt grows evenly with the position; past it the tilt eases off, because a nose facing
 * nearly straight up can only reach the front of the snout with a long thin stem down its face.
 * Where the bridge climbs or falls toward the tip, the corner between it and the front of the
 * snout turns through less or more than a right angle, and the tilt keeps its share of that
 * turn, so position 0.5 is always astride the corner.
 */
const NOSE_TILT_EDGE = 40 * DEG
const NOSE_TILT_TOP = 62 * DEG
/** The nose's tilt on a level snout by its position slider (see NOSE_TILT_EDGE). */
const noseTiltAt = (position: number) => {
  const past = Math.max(0, 2 * position - 1)
  return 2 * NOSE_TILT_EDGE * position - (2 * NOSE_TILT_EDGE - NOSE_TILT_TOP) * past * past
}
/**
 * Thickness of the nose pad, as a fraction of its greatest: full in the middle, then over the
 * outer PAD_RIM of the way to the edge (more on a small nose, whose edge would otherwise be a
 * wall: at least PAD_RIM_MM wide) an S-curve down to nothing at the edge, so it meets the snout
 * without a step and rounds over at the top. All under a low dome that is PAD_DOME lower at the
 * edge than in the middle; the dome follows rounder contours than the outline, so no ridges run
 * in from the corners.
 */
const PAD_RIM = 0.4
const PAD_RIM_MM = 4.5
const PAD_DOME = 0.35
/** Share of the pad's thickness that is sculpted into the volume as a soft dome (see `noseLift`). */
const PAD_CORE = 0.6
/** The nose leads everything else on the front of the head by at least this (mm). */
const NOSE_LEAD = 2.5
/** Most the nose corner is carved forward of the snout's front to make room for the pads under it (mm). */
const BOSS_MAX = 14
/**
 * The snout's top front corner is carved to suit the nose that sits on it: under the nose its
 * fillet radius is at least this share of the nose's half-height, however sharp the corner is
 * elsewhere. A nose bent over a sharp corner shows as a thin strip from the front and from above;
 * over a round one it keeps its shape from every side.
 */
const NOSE_SEAT = 0.9
/**
 * A nose nearly as wide as the snout would hang down its rounded shoulders: seen from the front
 * its top corners would droop and its sides curve in. Where the corners would sit lower than
 * this share of the nose's half-height, the top of the snout is built up flatter under the nose
 * (easing back to its own shape along the bridge), the way a maker shapes the tip of the snout
 * to carry the nose piece.
 */
const NOSE_DROOP = 0.45
/** Meridians the nose's edge is traced on (over theta 0..PI). */
const NOSE_RIM_N = 120
/** Walking back along the surface in steps of about half a millimetre, a step longer than this (mm) is a jump to another part of the head; the nose's edge keeps this many steps away from one. */
const NOSE_TEAR_MM = 8
const NOSE_TEAR_STEPS = 5
/** The upper lip's lean starts over about this height below the nose corner (mm). */
const LEAN_SOFT = 4
/** Least height above the lip line over which a pad rolls under to the line (mm) ... */
const LIP_ROLL = 7
/**
 * Seen from the front, the lip line may come down to the mouth corner by about this much (mm)
 * and still read as a level mouth. More reads as a frown, and then the mouth is set lower
 * under the nose instead (see `mouthDrop`).
 */
const LIP_FALL = 4
/** The philtrum length that droop is judged at (mm, the usual setting), so the philtrum slider itself still moves the mouth one for one. */
const LIP_PHILTRUM = 7
/** The mouth is never set more than this (mm) lower than a nose on the front of the snout would have had it. */
const LIP_DROP_PAST = 5
/** Height of the upper lip pads at lip puff 1 (mm). About 3 mm at the default 0.5: fur lies over that without darts. */
const LIP_PUFF_MM = 6.4
/**
 * Up to this much lip puff the pads grow in every direction (higher pads are wider, so the fur
 * rolls over them at the same gentle angle). Beyond it they keep that width and only get higher:
 * between the lip line and the nose there is no more room to give them, and a pad that had to
 * shrink to stay in proportion would end up lower, not plumper. The fur then has to stretch more.
 */
const LIP_PUFF_FIT = 0.5
/** The pads have that height where each lip curve is at least this wide (mm), and less in proportion on a narrower snout. */
const LIP_FULL_WIDTH = 40
/**
 * The pads roll under to the lip line along an arc of a circle that leaves the line at this
 * angle and is level at the top. (Steeper reads no plumper under fur, and costs the fur more
 * stretch wherever the line curves.)
 */
const LIP_ROLL_ANGLE = 50 * DEG
const LIP_ROLL_SIN2 = Math.sin(LIP_ROLL_ANGLE) ** 2
const LIP_ROLL_VERSIN = 1 - Math.cos(LIP_ROLL_ANGLE)
/** ... and that height as a multiple of the step at the line, for such an arc. */
const LIP_ROLL_WIDE = Math.sin(LIP_ROLL_ANGLE) / LIP_ROLL_VERSIN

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
  private yRecede = 0
  /** Least depth of the lower jaw below the tip's centre line near the front, to leave a chin under the lip. */
  private hhChin = 0
  private readonly recede: number
  /**
   * The upper lip: the nose corner stands forward of the snout's front (at zTipF, the mouth
   * stays at zTip0), and from the corner (height yLean) down to the lip (yStop) the front leans
   * back by `lean` per mm to meet it.
   */
  private lean = 0
  private yLean = 0
  private yStop = 0
  /** How far the mouth is set down from straight under the nose so the lip line does not droop to its corners (mm, see `mouthDrop`). */
  private lipDrop = 0
  private zTipF = 0
  /** The front of the snout is rounded seen from above: it falls back by bow * x^2 to the sides. */
  private readonly bow: number
  private readonly rTip: number
  /** Where the fillet of the snout's top front corner differs from rTip, to suit the nose that sits on it (see NOSE_SEAT). */
  private seat: { cut: number; x0: number; x1: number; y0: number; y1: number } | null = null
  /**
   * How much flatter (boxier) the top of the snout is under the nose than further back, and
   * over which stretch of the snout (z) that eases in (see NOSE_DROOP).
   */
  private shelf = 0
  private shelfZ0 = 0
  private shelfZ1 = 0
  private readonly muzBox: number
  readonly zFace: number
  readonly zFront: number
  readonly zBack: number
  private noseMid = 0
  private readonly zM0: number
  private readonly kStop: number

  private cheek: Ellipsoid | null = null
  private kCheek = 0
  private tuft: Ellipsoid | null = null
  private kTuft = 0
  private nosePad: NosePad | null = null
  private noseSin = 0
  private noseCos = 1
  /** Height on the nose's outline (-1 tip .. 1 top) of the last point `noseGaugeAt` measured, and its gauge on rounder contours. */
  private padY = 0
  private padIn = 0
  /** Nothing but the nose comes further forward than this (see `featured`). */
  private zCap = Infinity
  /**
   * The nose's edge: the z at which it crosses each meridian theta = PI * i / (length - 1),
   * walking back from the front pole. The nose is everything in front of it.
   */
  readonly noseRim: Float64Array
  /** The very front of the head: the nose's frontmost point (it stands out from the sculpted volume, whose front is zFront). */
  readonly zNose: number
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
    // The snout always sticks out a little from the face, measured part-way up its front.
    const zCranAtTip = this.marchZ(cranOnly, 0, tipCenter + this.hm0 * this.taper * 0.45, this.C + 50, -1) ?? this.zFace
    this.zTip0 = Math.max(this.zFace + p.muzzleLength, zCranAtTip + 14 + p.noseProtrusion * 0.3)
    this.muzLen = Math.max(1, this.zTip0 - this.zFace)
    this.ycTip = this.ycm + this.slope * this.muzLen
    this.zM0 = this.zFace - 0.55 * this.C
    this.recede = p.chinRecede * 1.25
    const tipHalf = Math.min(this.wm0, this.hm0) * this.taper
    this.rTip = clamp(lerp(6, 0.95 * tipHalf, p.muzzleTipRound), 3, Math.max(3, 0.8 * this.muzLen + 6))

    // Seen from above the front of the snout is rounded, not cut off square: the nose in the
    // middle is then its one frontmost point, which the surface coordinates centre on. (Flatter
    // than this and the surface around a small nose is too nearly square to the head's length
    // for the slices along it to follow.)
    this.bow = 1 / (2 * Math.max(34, 1.3 * this.wm0 * this.taper))

    // ----- Nose: a pad seated on the top front corner of the snout -----
    // Made like the real thing: the nose is its own piece with its own outline (a rounded
    // triangle seen square on), pressed onto the corner where the bridge turns down into the
    // front of the snout, and facing up and forward. Worked out from the parameters alone,
    // before anything is ray-marched, because the chin and the lips are set out from it.
    // The corner stands a little forward of the mouth, so the upper lip under the nose leans
    // back; a nose on the front of the snout keeps a nearly upright front.
    const boss0 = lerp(1, clamp(0.17 * (0.5 * p.noseHeight + p.philtrumLength + 0.5 * p.lipCurve), 2, 7), smoothstep(0, 0.45, p.nosePosition))
    let placed = this.seatNosePad(boss0)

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
    const preEye: Field = (x, y, z) => this.volume(x, y, z)
    if (this.muzLen > 20 && p.whiskerPads > 0.01) {
      const zw = lerp(this.zFace, this.zTip0, 0.62)
      const yw = this.ycm + this.slope * (zw - this.zFace) - 0.1 * this.hm0
      const xw = this.marchX(preEye, yw, zw) ?? this.wm0
      const len = Math.max(34, 0.45 * this.muzLen)
      // The pads end where the snout meets the face. Carried on over that inside corner (on a
      // short snout they would reach it), a pad pinches the corner into a crease.
      const back = Math.min(len, 0.9 * (zw - this.zFace))
      this.bumps.push({ cx: xw, cy: yw, cz: zw, rx: 0.75 * this.wm0, ry: 0.8 * this.hm0, rz: len, rzBack: back, a: p.whiskerPads * 15, mirror: true })
    }
    this.bumps.push({ cx: 0, cy: 0.55 * this.B, cz: 0.5 * this.C, rx: 0.66 * this.A, ry: 0.52 * this.B, rz: 0.6 * this.C, a: p.foreheadBulge, mirror: false })

    // ----- The mouth under a nose that sits up on the edge -----
    // A mouth hung straight under a nose on the top front edge can end up well above its own
    // corners, and the lip line then droops toward them: a frown. Where that would happen the
    // mouth is set lower under the nose instead (a longer philtrum), and the front of the snout
    // and the chin are set out again for it.
    {
      const drop = this.mouthDrop(placed.lipLow + p.philtrumLength + p.lipCurve, placed.lead)
      if (drop > 0.05) {
        this.lipDrop = drop
        placed = this.seatNosePad(boss0)
      }
    }

    // ----- Room for the pads under the nose -----
    // The nose is the front of the head. Where the lip and whisker pads would come further
    // forward than it, the nose corner is carved further forward instead (the mouth stays where
    // it is and the upper lip leans back more), the way a maker builds up the snout under a nose
    // so the pads glued on below do not hide it.
    {
      const amp = p.lipPuff * LIP_PUFF_MM
      const reach = Math.max(12, Math.sqrt(54 * amp))
      const xL = Math.min(0.5 * p.noseWidth * p.lipWidth, 0.47 * this.wm0 * this.taper)
      let need = 0
      for (let i = 1; i <= 3; i++)
        for (let j = 0; j < 3; j++) {
          const x = 0.6 * i * xL
          const y = placed.lipLow + 3 + 6 * j
          const zH = this.marchZ(preEye, x, y, this.zTipF + 30, -1)
          if (zH === null) continue
          const u = Math.min(1, (6 * j) / reach)
          const f = 1 - u * u
          const want = 1.2 * (this.bumpAt(x, y, zH) + amp * f * f * f)
          need = Math.max(need, want - (this.zTipF + placed.lead - NOSE_LEAD - zH))
        }
      if (need > 0.2) this.seatNosePad(Math.min(BOSS_MAX, boss0 + need))
    }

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

    // ----- The nose's edge and its front -----
    this.noseRim = this.traceNoseRim()
    let zNose = this.zFront
    for (let k = 0; k <= 40; k++) {
      const z = this.zFront - (k / 40) * (k / 40) * (this.zFront - Math.min(this.noseRim[0], this.noseRim[NOSE_RIM_N]))
      zNose = Math.max(zNose, this.featured(z, 0)[2], this.featured(z, Math.PI)[2])
    }
    this.zNose = zNose
    this.zCap = zNose - NOSE_LEAD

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

  // ------------------------------------------------------------ nose
  /**
   * Where a point is on the nose pad: 1 on its edge, less inside, more outside (9 well away).
   *
   * The pad's outline is drawn in the plane square to the nose's axis (X across, Y up that
   * plane), so seen along the axis the nose is exactly its outline however the snout curves
   * under it. Everything on a line along the axis shares one value: the pad is the snout's
   * surface moved out along the axis by a thickness that depends on this gauge alone, which is
   * why the painted nose and the sculpted one cannot drift apart.
   */
  private noseGaugeAt(x: number, y: number, z: number, box: number): number {
    const n = this.nosePad
    if (!n) return 9
    const X = x / n.W
    if (X >= box || X <= -box) return 9
    const dy = y - n.qy
    const dz = z - n.qz
    const Y = (dy * n.cos - dz * n.sin - n.offset) / n.H
    if (Y >= box || Y <= -box) return 9
    this.padY = Y
    let g = n.plan.gauge(X, Y)
    let gi = n.plan.inner
    const deep = -(dz * n.cos + dy * n.sin) - n.deep
    if (deep > 0 || y < n.yLow) {
      const a = Math.max(0, deep) / n.fade
      const b = Math.max(0, n.yLow - y) / 10
      g = Math.sqrt(g * g + a * a + b * b)
      gi = Math.sqrt(gi * gi + a * a + b * b)
    }
    this.padIn = gi
    return g
  }

  /**
   * Seats the nose on the snout's top front corner, with the corner standing `boss` mm forward
   * of the snout's front at the mouth, and sets out the upper lip and the chin below it.
   * Returns how far the nose's front then is ahead of the corner, and the height of the bottom
   * of the upper lip.
   */
  private seatNosePad(boss: number): { lead: number; lipLow: number } {
    let placed = this.placeNose(boss, 0)
    // The corner the nose is seated on is a simple one (a face, a bridge and a fillet); the
    // built snout's frontmost point can lie lower, on a strongly sloped muzzle most of all. The
    // nose must cover that point, well inside its edge, so its tip is brought down to it.
    let drop = 0
    for (let pass = 0; pass < 4; pass++) {
      const g = this.frontGauge(placed.yTop)
      if (g <= 0.8) break
      drop += Math.max(1.5, (g - 0.65) * this.nosePad!.H)
      placed = this.placeNose(boss, drop)
    }
    return placed
  }

  /**
   * How far the mouth must be set down from straight under the nose (whose bottom tip is at
   * yTip) for the lip line to reach its corners about level.
   *
   * The corner is found here on the volume itself, before its tables exist, the way
   * `zMouthCorner` is found on the finished head: forward along the mouth line from the eye
   * until, seen from the front, the line is no further out than the eye.
   */
  private mouthDrop(yTip: number, lead: number): number {
    const p = this.p
    const vol: Field = (x, y, z) => this.volume(x, y, z)
    const far = this.B + Math.max(0, p.jawDrop) + 300
    const out = 1.6 * this.A + 300
    const sin = Math.sin(THETA_MOUTH)
    const cos = Math.cos(THETA_MOUTH)
    // The surface on the mouth line in the slice at z: x and y (as `hull` has it: seen from
    // midway between the slice's top and bottom, the angle around the head measured on the
    // slice's own width and height, as the tables measure it).
    const side = (z: number): [number, number] | null => {
      const top = this.march(vol, 0, far, z, 0, -1, 0, 2 * far)
      const bottom = this.march(vol, 0, -far, z, 0, 1, 0, 2 * far)
      if (top === null || bottom === null) return null
      const cy = 0.5 * (bottom - top)
      const gh = Math.max(0.5, far - 0.5 * (top + bottom))
      const across = this.march(vol, out, cy, z, -1, 0, 0, out)
      const gw = across === null ? gh : Math.max(0.5, out - across)
      const l = h2(gw * sin, gh * cos)
      const dx = (gw * sin) / l
      const dy = (gh * cos) / l
      const t = this.march(vol, out * dx, cy + out * dy, z, -dx, -dy, 0, out)
      return t === null ? null : [(out - t) * dx, cy + (out - t) * dy]
    }
    const zEye = this.marchZ(vol, p.eyeSpacing / 2, p.eyeHeight, this.zTip0 + 80, -1) ?? this.zFace
    const zLow = -this.C + 0.35 * (this.zTipF + lead + this.C)
    const zHigh = Math.max(zLow, this.zTip0 - 0.45 * this.muzLen)
    let zm = clamp(zEye + 0.04 * this.C, zLow, zHigh)
    let at = side(zm)
    // (The whisker pads count, as they do on the finished head: they are part of how wide the snout looks.)
    while (zm < zHigh && at && at[0] + sin * this.bumpAt(at[0], at[1], zm) > p.eyeSpacing / 2) {
      zm = Math.min(zHigh, zm + 1)
      at = side(zm)
    }
    const zc = clamp(zm + p.mouthCornerOffset, zLow, zHigh)
    if (zc !== zm) at = side(zc)
    if (!at) return 0
    const fall = yTip - LIP_PHILTRUM - 0.3 * p.lipCurve - at[1]
    const frontNose = this.ycTip + 0.45 * this.hm0 * this.taper - 0.5 * p.noseHeight * (1 + 0.08 * p.noseShape)
    return Math.min(softplus(fall - LIP_FALL, 2), Math.max(0, yTip - frontNose) + LIP_DROP_PAST)
  }

  /** The nose pad's gauge at the frontmost point of the snout with the pad's core on it, on the centre line. */
  private frontGauge(yTop: number): number {
    const snout: Field = (x, y, z) => this.muz(x, y, z)
    let zBest = -Infinity
    let yBest = yTop
    const look = (y: number) => {
      const z = this.marchZ(snout, 0, y, this.zTipF + 40, -1)
      if (z !== null && z > zBest) {
        zBest = z
        yBest = y
      }
    }
    for (let y = this.yStop; y <= yTop + 2; y += 1) look(y)
    for (const d of [0.5, 0.25]) {
      const y = yBest
      look(y - d)
      look(y + d)
    }
    return zBest > -Infinity ? this.noseGaugeAt(0, yBest, zBest, 1.5) : 0
  }

  private placeNose(boss: number, frontDrop: number): { lead: number; lipLow: number; yTop: number } {
    const p = this.p
    const hhTip = this.hm0 * lerp(1, this.taper, 0.45)
    const len = this.muzLen + boss
    const yTop = this.ycm + this.slope * softplus(len, 12) + hhTip
    const rise = (this.hm0 * 0.45 * (1 - this.taper)) / this.muzLen - this.slope / (1 + Math.exp(-len / 12))
    const plan = nosePlan(p.noseShape)
    // No wider than the snout's top front corner can carry: on a tall, narrow snout the corner
    // is a narrow ridge, and a wide nose would hang down its sides.
    const carried = Math.sqrt(Math.max(0.2, 1 - (1 - Math.min(1, (0.65 * p.noseHeight) / hhTip)) ** 2))
    const W = Math.min(p.noseWidth / 2, 0.8 * this.wm0 * this.taper * lerp(carried, 1, this.muzBox))
    const zTipF = this.zTip0 + boss
    // The corner between the bridge and the front of the snout turns through a right angle on a
    // level snout, more where the tip is turned up, less where it points down. The fillet the
    // volume is sculpted with comes out tighter than its nominal radius on a sharper turn (and
    // rounder on a blunter one) by this factor.
    const turn = Math.PI / 2 - Math.atan(rise)
    const tight = (1 - Math.cos(turn)) / Math.sqrt(1 + Math.cos(turn))
    const rSeat = Math.max(this.rTip, Math.min(NOSE_SEAT * 0.5 * p.noseHeight * tight, 0.9 * hhTip, 0.8 * len))
    const seat = seatNose(
      {
        zFront: zTipF,
        yTop,
        rise,
        lean: boss / Math.max(12, 0.5 * p.noseHeight + p.philtrumLength + p.lipCurve + this.lipDrop),
        radius: rSeat / tight,
        bridgeRoom: Math.max(4, 0.75 * (len - rSeat)),
        faceRoom: Math.max(6, hhTip + 0.35 * this.hm0 - rSeat),
        frontDrop,
      },
      plan,
      p.noseHeight / 2,
      noseTiltAt(p.nosePosition) * (turn / (Math.PI / 2)),
    )
    const H = seat.H
    // A pad much thicker than it is wide would be a spike: the protrusion stops at about its half-size.
    const T = Math.min(1.5 + 0.6 * p.noseProtrusion, 0.6 * Math.min(W, H) + 1.5)
    this.noseSin = Math.sin(seat.tilt)
    this.noseCos = Math.cos(seat.tilt)
    this.nosePad = {
      plan,
      W,
      H,
      T,
      sin: this.noseSin,
      cos: this.noseCos,
      qy: seat.qy,
      qz: seat.qz,
      offset: seat.offset,
      deep: Math.max(seat.depthTop, seat.depthTip) + 0.6 * hhTip + 4,
      fade: Math.max(10, 2.5 * T),
      yLow: seat.yTip - 4,
      thin: 0.6 * triangleShare(p.noseShape),
      rim: clamp(PAD_RIM_MM / lerp(Math.min(W, H), (W * H) / Math.sqrt(4 * H * H + W * W), triangleShare(p.noseShape)), PAD_RIM, 0.75),
    }
    this.noseMid = seat.yCentre
    // How far the snout's rounded top falls away between the middle and the nose's top corners.
    const droop = (1 - Math.sqrt(1 - Math.min(0.96, W / (this.wm0 * this.taper)) ** 2)) * hhTip * (1 - 0.6 * this.muzBox)
    this.shelf = clamp(1 - (NOSE_DROOP * Math.min(H, 0.75 * W)) / Math.max(1e-6, droop), 0, 0.75)
    this.shelfZ1 = zTipF - seat.radius - 1.5 * H
    this.shelfZ0 = this.shelfZ1 - Math.max(25, 2.5 * H)
    const cut = this.rTip - seat.radius * tight
    const rBig = Math.max(this.rTip, seat.radius * tight)
    this.seat = Math.abs(cut) > 0.3 ? { cut, x0: 0.7 * W, x1: Math.max(2.2 * W, W + 14), y0: yTop - 1.9 * rBig, y1: yTop - 1.1 * rBig } : null

    // The front of the snout leans back from the nose corner down past the upper lip (the
    // philtrum and the lip's curves); the lower lip and chin are below that, receding, so the
    // lower jaw reaches down far enough near the tip to leave room for them.
    const lipLow = seat.yTip - p.philtrumLength - p.lipCurve - this.lipDrop
    this.hhChin = clamp(this.ycTip - (lipLow - 0.4 * p.noseHeight), 0, 1.1 * this.hm0)
    const hhB = Math.max(this.hm0 * this.taper, this.hhChin)
    this.yRecede = Math.min(this.ycTip, Math.max(lipLow, this.ycTip - 0.8 * hhB))
    this.yLean = yTop - seat.radius * (1 - rise) - 0.5 * LEAN_SOFT
    this.yStop = Math.min(this.yRecede, this.yLean - 12)
    this.lean = boss / (this.yLean - this.yStop)
    this.zTipF = zTipF

    // The nose's front on the centre line: the corner's profile plus the pad, along the axis.
    let lead = -Infinity
    for (let i = 0; i <= 24; i++) {
      const Y = -1 + i / 12
      const up = seat.offset + H * Y
      const g = plan.gauge(0, Y)
      lead = Math.max(lead, seat.qz - up * this.noseSin + (this.padThick(g, plan.inner, Y) - seat.depth(up)) * this.noseCos - zTipF)
    }
    return { lead, lipLow, yTop }
  }

  /** Height of the middle of the nose. */
  get noseY(): number {
    return this.noseMid
  }

  /** Greatest thickness of the pad at height Y on its outline: thinner toward the bottom tip, which runs out into the philtrum rather than ending in a beak. */
  private padTop(Y: number): number {
    const n = this.nosePad!
    return n.thin > 0 ? n.T * (1 - n.thin * (1 - smoothstep(-1, 0.3, Y))) : n.T
  }

  /** Thickness of the nose pad (mm) by its gauge g, its gauge on rounder contours gi, and the height Y on its outline (see PAD_RIM). */
  private padThick(g: number, gi: number, Y: number): number {
    if (g >= 1) return 0
    const s = (1 - g) / this.nosePad!.rim
    const rim = s >= 1 ? 1 : s * s * s * (10 - s * (15 - 6 * s))
    const d = gi < 1.3 ? gi : 1.3
    return this.padTop(Y) * rim * (1 - PAD_DOME * d * d)
  }

  /**
   * Thickness of the nose pad along the nose's axis at a point in space (mm; 0 off the nose).
   *
   * The pad is made in two layers that add up to the cushion described at PAD_RIM. The `core`
   * is a low, soft dome that is part of the sculpted volume: it gives the front of the head a
   * round tip for the surface coordinates to centre on, and has no edge the ray table could
   * blur. The rest (`core` false) is laid over the sculpted surface point by point, so the
   * pad's edge is exact wherever the surface is evaluated.
   */
  private noseLift(x: number, y: number, z: number, core: boolean): number {
    const g = this.noseGaugeAt(x, y, z, 1)
    if (g >= 1) return 0
    const gi = this.padIn
    let soft = 0
    if (gi < 1) {
      const f = 1 - gi * gi
      soft = PAD_CORE * this.padTop(this.padY) * f * f
    }
    return core ? soft : this.padThick(g, gi, this.padY) - soft
  }

  /** 1 on the nose's edge, less on the nose, more off it (9 well away), for a point on the surface. */
  noseGauge(q: Vec3): number {
    return this.noseGaugeAt(q[0], q[1], q[2], 1.5)
  }

  /** The nose's size and facing as built: half-width and half-height seen along its axis, thickness, and the axis's tilt above straight ahead (radians). */
  get noseFrame(): { halfWidth: number; halfHeight: number; thickness: number; tilt: number } {
    const n = this.nosePad!
    return { halfWidth: n.W, halfHeight: n.H, thickness: n.T, tilt: Math.atan2(n.sin, n.cos) }
  }

  /** Walks back from the front pole along each meridian to the nose's edge (see `noseRim`). */
  private traceNoseRim(): Float64Array {
    const n = this.nosePad!
    const rim = new Float64Array(NOSE_RIM_N + 1)
    // Far enough back to pass the top corners of the widest nose.
    const span = Math.min(this.zFront - this.zBack, this.zFront - (n.qz - (n.offset + n.H) * n.sin - n.deep * n.cos) + 4)
    const K = 80
    for (let i = 0; i <= NOSE_RIM_N; i++) {
      const th = (Math.PI * i) / NOSE_RIM_N
      // Steps of s^2 in z are even steps along the surface near the pole, where it faces forward.
      const at = (s: number) => this.hull(this.zFront - span * s * s, th)
      const off = (q: Vec3) => this.noseGaugeAt(q[0], q[1], q[2], 1.5) >= 1
      let a = 0
      let b = 1
      let last = at(0)
      // A snout set so low on the face that the forehead overhangs its tip has no top from there
      // back: the surface jumps up to the forehead. The nose ends a little short of such a jump
      // (also one just behind its edge), so it is never painted across it.
      let edge = -1
      for (let k = 1; k <= K && (edge < 0 || k <= edge + NOSE_TEAR_STEPS); k++) {
        const q = at(k / K)
        if (dist3(q, last) > NOSE_TEAR_MM) {
          a = b = Math.max(0, k - NOSE_TEAR_STEPS) / K
          break
        }
        if (edge < 0) {
          if (off(q)) {
            edge = k
            b = k / K
          } else a = k / K
        }
        last = q
      }
      for (let it = 0; it < 22 && a < b; it++) {
        const mid = (a + b) / 2
        if (off(at(mid))) b = mid
        else a = mid
      }
      rim[i] = this.zFront - span * b * b
    }
    return rim
  }

  // ------------------------------------------------------------ upper lip
  /**
   * The upper lip line, drawn the way it reads from the front: the lip splits a philtrum's
   * length below the nose, each half curves down and out (the :3) and rises again, then the
   * line runs back along the side of the muzzle to the mouth corner. Also sets up the pads
   * above it and the tuck under it (see `lipDisp`).
   *
   * The line is where a smooth function of position, the height above the line (`lipHeight`),
   * is zero. The pads are built on that same function, so the crease follows the line exactly
   * and nothing depends on which bit of the line is nearest.
   */
  private buildLip(): LipLine {
    const p = this.p
    const zMC = this.zMouthCorner
    const tMo = THETA_MOUTH
    // The philtrum starts at the bottom tip of the nose.
    const yNose = this.hull(this.noseRim[NOSE_RIM_N], Math.PI)[1]
    // Room below the nose: down to the chin under the front half of the snout.
    let yFloor = Infinity
    for (let k = 0; k <= 24; k++) yFloor = Math.min(yFloor, this.point(lerp(this.zFront - 1, lerp(zMC, this.zFront, 0.5), k / 24), Math.PI)[1])
    const room = Math.max(6, yNose - yFloor)
    const P = Math.min(p.philtrumLength, 0.4 * room)
    const D = Math.min(p.lipCurve, Math.max(0, 0.75 * room - P))
    const cornerPt = this.hull(zMC, tMo)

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
    // The front curve with the split `more` mm further down than the philtrum alone puts it.
    const layOut = (more: number) => {
      const ySplit = yNose - P - more
      const yJoin = ySplit - 0.3 * D
      const xJoin = Math.max(6, Math.min(1.1 * p.noseWidth * p.lipWidth, 0.95 * faceEdge(yJoin)))
      // The bottom of each curve must still be on the front of the snout at its own height.
      // (And nearer the middle than the outer end, as on a real :3: the long outer rise is then
      // gently curved, so the fur rolled under along it lies flat.)
      const xLobe = Math.max(3, Math.min(0.5 * p.noseWidth * p.lipWidth, 0.45 * xJoin, 0.8 * faceEdge(ySplit - D)))
      const curve: LipCurve = { ySplit, drop: D, xLobe, xJoin, yJoin, peak: clamp(0.2 * xLobe, 1.5, 4) }
      // The line runs on to the mouth corner, which is usually lower (or higher) than the front
      // curve: over the last stretch before the corner, behind zEase, the whole line comes down
      // (or up) by `fall` to pass through it, in one even sweep that starts level (`lipSweep`).
      // (Measured from the curve's height at the corner's own x, so the line passes through the
      // corner even where the head is narrower there than the curve is wide.)
      const ySide = cornerPt[1] + yJoin - lipFrontY(curve, Math.abs(cornerPt[0]))
      return { curve, ySide, fall: yJoin - ySide }
    }
    // The mouth is set lower where it would droop to its corners (`mouthDrop`, which also set
    // the chin out for it). With the corner known exactly here: no lower than it needs to be.
    let more = Math.min(this.lipDrop, Math.max(0, 0.75 * room - P - D))
    let laid = layOut(more)
    if (more > 0) {
      const need = Math.min(more, softplus(laid.fall + more + P - LIP_PHILTRUM - LIP_FALL, 2))
      if (need < more - 0.25) {
        more = need
        laid = layOut(more)
      }
    }
    const { curve, ySide, fall } = laid
    const { xJoin, xLobe } = curve
    let zEase = zMC + 1e-3
    const lineY = (x: number, z: number) => lipFrontY(curve, x) - fall * lipSweep(zMC, zEase, z)

    // Front curve, from the split outward.
    // It ends early where the muzzle turns away to the side (seen from the front a narrow snout
    // runs out of front before the curve does); the side part carries on from there. Where the
    // curve is narrower than the front of the snout, the line is followed on outward the same
    // way (level, past xJoin) until the snout does turn away: across a front that leans back,
    // slices along the head run nearly along the line and cannot find it reliably.
    // (The line is found on the head as it is before a flat eye's bed is pressed into it, like
    // the side part below: on a short face the bed reaches down to the mouth, and a point looked
    // up on the finished surface there is somewhere else on the bare one.)
    const NF = 32
    const stepOut = clamp((xJoin - xLobe) / (NF / 2), 1.5, 4)
    const traceFront = () => {
      const front: SurfaceParam[] = []
      let xEnd = xJoin
      for (let k = 0; k <= NF + 40; k++) {
        const t = k / NF
        const x = k > NF ? xJoin + (k - NF) * stepOut : t <= 0.5 ? xLobe * Math.pow(2 * t, 1.5) : xLobe + (xJoin - xLobe) * (2 * t - 1)
        const xx = Math.max(0.01, x)
        let ya = lipFrontY(curve, x)
        let loc = this.frontLocate(xx, ya, true)
        if (fall !== 0 && loc.z < zEase) {
          // Behind zEase the line's height depends on how far back the surface is: find the
          // height at which the two agree, between no fall and all of it.
          let yb = ya - fall
          for (let it = 0; it < 12; it++) {
            const ym = (ya + yb) / 2
            loc = this.frontLocate(xx, ym, true)
            if (ym - lineY(x, loc.z) > 0 === fall > 0) ya = ym
            else yb = ym
          }
        }
        const q: SurfaceParam = { z: loc.z, theta: k === 0 ? Math.PI : Math.abs(loc.theta) }
        if (k > 2) {
          const prev = front[front.length - 1]
          if (q.z < prev.z - 6 || this.normal(q.z, q.theta)[2] < 0.25) break
          if (k > NF && (q.z < zMC + 6 || q.theta <= prev.theta - 0.6)) break
        }
        front.push(q)
        if (k <= NF) xEnd = x
      }
      return { front, xEnd }
    }
    let { front, xEnd } = traceFront()
    {
      let zEnd = Infinity
      for (const q of front) zEnd = Math.min(zEnd, q.z)
      // A long way to the corner: the side alone takes up the fall. A short way: the outer
      // part of the front curve shares it (never the part between the two lobes), so the line
      // does not drop steeply at its end.
      const zLobe = front[Math.min(front.length - 1, NF / 2)].z
      zEase = Math.max(zEnd - 0.5, zMC + 1, Math.min(zMC + Math.max(20, 2.5 * Math.abs(fall)), zLobe))
      if (zEase > zEnd) ({ front, xEnd } = traceFront())
    }
    const nf = front.length - 1
    const join = front[nf]
    const side: SurfaceParam[] = []
    const NS = 24
    if (join.z > zMC + 4) {
      // Walk back from the front curve, at each step taking the crossing nearest the last one:
      // where the snout is narrower than the curve is wide the line's height depends on how
      // far out the surface is, and a slice can cross it more than once.
      let last = join.theta
      // A corner far below the lip (a snout set high on the face) would take the line under the
      // chin and back out: it keeps to the side instead, a little off its true height there.
      const under = Math.max(join.theta, tMo) + 0.35
      const M = 48
      for (let k = NS - 1; k >= 1; k--) {
        const z = lerp(zMC, join.z, k / NS)
        const over = (th: number) => {
          const q = this.hull(z, th)
          return q[1] - lineY(Math.abs(q[0]), q[2])
        }
        let best = -1
        let bestD = Infinity
        let gPrev = over(0.3 * Math.PI)
        for (let j = 1; j <= M; j++) {
          const th = Math.PI * (0.3 + (0.7 * j) / M)
          const g = over(th)
          if (gPrev > 0 !== g > 0) {
            let a = th - (0.7 * Math.PI) / M
            let b = th
            const up = gPrev > 0
            for (let it = 0; it < 18; it++) {
              const mid = (a + b) / 2
              if (over(mid) > 0 === up) a = mid
              else b = mid
            }
            const root = (a + b) / 2
            if (Math.abs(root - last) < bestD) {
              bestD = Math.abs(root - last)
              best = root
            }
          }
          gPrev = g
        }
        if (best < 0) best = clamp(this.sideLocate(z, lineY(xJoin, z)), 0.3 * Math.PI, Math.PI)
        best = Math.min(best, under)
        side.push({ z, theta: best })
        last = best
      }
    }
    side.push({ z: zMC, theta: tMo })
    side.reverse()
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
    params[N - 1] = { z: params[N - 1].z, theta: Math.PI }
    // (Where the corner is all but on the front of the snout, the side part is still one step long:
    // everything that follows the line along the snout's side needs a start and an end.)
    frontStart = Math.max(1, frontStart)
    lobe = Math.max(lobe, frontStart + 1)
    const lipLine = { params, frontStart, lobe }

    // Pads and tuck.
    // Puffier pads than the default need stretchy fur. Narrow lips (short curves on a slim
    // snout) get lower pads in proportion, which would otherwise be too curved across for the
    // fur: a low, broad dome lies flat where a small steep one needs darts.
    const amp = p.lipPuff * LIP_PUFF_MM * Math.min(1, xEnd / LIP_FULL_WIDTH)
    const rSide = 0.45 * this.hm0
    // Tall enough that the pad's roll-off stays gentle (its tightest radius is about 11 mm).
    // (By the height that sets the pad's width, see LIP_PUFF_FIT.)
    const ampFoot = Math.min(amp, LIP_PUFF_FIT * LIP_PUFF_MM * Math.min(1, xEnd / LIP_FULL_WIDTH))
    const rFront = Math.max(12, Math.sqrt(54 * ampFoot))
    let x1 = 0
    let y0 = Infinity
    let y1 = -Infinity
    for (const q of params) {
      const pt = this.hull(q.z, q.theta)
      x1 = Math.max(x1, pt[0])
      y0 = Math.min(y0, pt[1])
      y1 = Math.max(y1, pt[1])
    }
    // The nose's lower edge seen from the front, as a rounded V that stays below the real edge:
    // the pads stop short of it.
    let xWide = 0
    let iWide = NOSE_RIM_N
    const rimPt = (i: number) => this.hull(this.noseRim[i], (Math.PI * i) / NOSE_RIM_N)
    for (let i = NOSE_RIM_N; i >= 0; i--) {
      const q = rimPt(i)
      if (q[0] > xWide) {
        xWide = q[0]
        iWide = i
      }
    }
    let noseSlope = Infinity
    for (let i = NOSE_RIM_N - 1; i >= iWide; i--) {
      const q = rimPt(i)
      if (q[0] > 0.35 * xWide) noseSlope = Math.min(noseSlope, (q[1] - yNose) / q[0])
    }
    const reach = Math.max(rSide, rFront)
    const tuckOf = (a: number) => 0.18 * a + 0.36 * Math.min(1, a)
    const tuck = tuckOf(amp)
    const roll = Math.max(LIP_ROLL, LIP_ROLL_WIDE * (amp + tuck))
    this.lipShape =
      amp > 0.05
        ? {
            ...curve,
            yCorner: ySide,
            zCorner: zMC,
            zJoin: zEase,
            zFront: this.hull(join.z, join.theta)[2],
            rSide,
            rFront,
            amp,
            ampFoot,
            tuckFoot: tuckOf(ampFoot),
            tuck,
            roll,
            yTip: yNose,
            philtrum: more,
            noseSlope: Number.isFinite(noseSlope) ? clamp(noseSlope, 0.15, 4) : 1,
            noseRound: Math.max(1, 0.3 * xWide),
            yTop: this.yLean,
            box: { x1: x1 + reach, y0: y0 - 24, y1: y1 + reach + roll, z0: zMC - 4 },
          }
        : null
    return this.steadyLip(lipLine)
  }

  /**
   * Leaves out the samples of a lip line that step back: seen from the side its back part must
   * run steadily forward, and seen from the front its front part steadily inward. On a well
   * formed head nothing is left out; at a slider's extreme the surface can fold where the snout
   * meets the face, and a line that zigzags across the fold would cut the pieces along it to
   * shreds.
   */
  private steadyLip(line: LipLine): LipLine {
    const { params, frontStart, lobe } = line
    const n = params.length
    const keep: number[] = [0]
    let zLast = this.point(params[0].z, params[0].theta)[2]
    let xLast = Infinity
    for (let i = 1; i < n; i++) {
      const q = this.point(params[i].z, params[i].theta)
      if (i < frontStart) {
        if (q[2] <= zLast + 1e-3) continue
        zLast = q[2]
      } else if (i < n - 1) {
        if (q[0] >= xLast - 1e-3 || q[0] <= 1e-3) continue
        xLast = q[0]
      }
      keep.push(i)
    }
    if (keep.length === n || keep.length < 8) return line
    // Indices of the first kept sample at or after the old ones.
    const at = (old: number) => {
      let k = 0
      while (k < keep.length - 1 && keep[k] < old) k++
      return k
    }
    const m = keep.length
    const fs = clamp(at(frontStart), 1, m - 3)
    return { params: keep.map((i) => params[i]), frontStart: fs, lobe: clamp(at(lobe), fs + 1, m - 2) }
  }

  /**
   * Upper lip shape at a point of the sculpted volume, as a height along its normal.
   *
   * Everything is a smooth function of the height b above the lip line. Each pad is a plump
   * lobe: from the line it rounds up and out along an arc of a circle to its fullest some way
   * above the line, then rolls off evenly higher up ((1 - u^2)^3, no jump in curvature where it
   * meets the snout). Under the line the lower lip sits in a little and eases back out below, so
   * the line itself is the one sharp crease, tucked in under the lobes. Where the nose is close
   * above (between the two curves, under its tip) the pad is scaled down as a whole, lower and
   * shorter alike, which leaves the philtrum as a soft groove. Lower along the side of the
   * muzzle, fading out at the mouth corner.
   */
  private lipDisp(q: Vec3): number {
    const L = this.lipShape
    if (!L) return 0
    const x = Math.abs(q[0])
    const { box } = L
    if (x > box.x1 || q[1] < box.y0 || q[1] > box.y1 || q[2] < box.z0) return 0
    const z = q[2]
    let fade = smoothstep(L.zCorner, Math.max(lerp(L.zCorner, L.zFront, 0.6) + 6, L.zCorner + 20), z)
    if (fade <= 0) return 0
    const yLine = lipFrontY(L, x) - (L.yJoin - L.yCorner) * lipSweep(L.zCorner, L.zJoin, z)
    const b = q[1] - yLine
    const toFront = smoothstep(L.zCorner, Math.max(L.zFront, L.zCorner + 20), z)
    const reach = lerp(L.rSide, L.rFront, toFront)
    if (b >= reach + L.roll || b <= -24) return 0
    // Never onto the nose itself: everything fades out toward its edge.
    const g = this.noseGaugeAt(q[0], q[1], z, 1.5)
    if (g < 1.3) fade *= smoothstep(1, 1.3, g)
    const tuck = L.tuck * (0.35 + 0.65 * smoothstep(0, L.xLobe, x)) * fade
    if (b <= 0) {
      const v = b / 9
      return -tuck * Math.exp(-v * v)
    }
    // Room up to the nose: with less than the pad's full height, the whole pad shrinks.
    const along = lerp(0.45, 1, toFront)
    const full = L.amp * along
    // (Beside the nose the room is up to where the front of the snout turns over into its top.)
    // (Under a philtrum made longer the pads still part at the middle as they do under a short
    // one, and fill the room up to the nose from each curve's lowest point outward.)
    const gq = x < L.xLobe ? 1 - (x * x) / (L.xLobe * L.xLobe) : 0
    const room = smin(0.9 * (L.yTip - L.philtrum * gq * gq + L.noseSlope * (Math.sqrt(x * x + L.noseRound * L.noseRound) - L.noseRound) - yLine), L.yTop - yLine, 6)
    // (How wide the pad is goes by its height up to LIP_PUFF_FIT; a fuller pad than that is only higher.)
    const size = Math.max(0, smin(room / (reach + Math.max(LIP_ROLL, LIP_ROLL_WIDE * (L.ampFoot * along + L.tuckFoot))), 1, 0.3))
    const pad = full * size * size * fade
    // The roll: an arc of a circle that leaves the line at LIP_ROLL_ANGLE and is level at the
    // top (stretched wider where the pad is low; steeper than that angle beyond LIP_PUFF_FIT).
    const h = pad + tuck
    const w = Math.max(LIP_ROLL * size, LIP_ROLL_WIDE * (h * (L.ampFoot / L.amp)))
    if (b < w) {
      const t = 1 - b / w
      return h * (1 - (1 - Math.sqrt(1 - LIP_ROLL_SIN2 * t * t)) / LIP_ROLL_VERSIN) - tuck
    }
    if (size < 1e-3) return 0
    const u = (b - w) / (reach * size)
    if (u >= 1) return 0
    const f = 1 - u * u
    return pad * f * f * f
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
    // The core of the nose pad: the snout itself, moved out along the nose's axis.
    const lift = this.noseLift(x, y, z, true)
    if (lift > 0) {
      y -= lift * this.noseSin
      z -= lift * this.noseCos
    }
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
    let box = this.muzBox
    // (Flatter on top under a wide nose: see NOSE_DROOP.)
    if (this.shelf > 0 && dy > 0 && z > this.shelfZ0) box += (1 - box) * this.shelf * ease(this.shelfZ0, this.shelfZ1, z) * smoothstep(0, 0.6 * hhT, dy)
    if (box > 0) {
      const R = 0.5 * Math.min(hw, hh)
      const qx = Math.abs(x) - hw + R
      const qy = Math.abs(dy) - hh + R
      const dR = h2(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - R
      d += (dR - d) * box
    }
    // Front face: upright at the nose corner, leaning back through the upper lip below it, then
    // sloping back for the chin. Divided by its own steepness so it stays a distance.
    let off = this.lean * softplusD(this.yLean - y, LEAN_SOFT)
    let slope = this.lean * spSlope
    off -= this.lean * softplusD(this.yStop - y, LEAN_SOFT)
    slope -= this.lean * spSlope
    off += this.recede * softplusD(this.yRecede - y, 8)
    slope += this.recede * spSlope
    const bx = 2 * this.bow * x
    const dF = (z - this.zTipF + off + this.bow * x * x) / Math.sqrt(1 + slope * slope + bx * bx)
    d = roundMax(d, dF, this.tipRadius(x, y))
    d = roundMax(d, this.zM0 - z, 0.4 * this.C)
    return d
  }

  /** Fillet radius of the snout's front edge: rTip, tighter on the top corner under the nose. */
  private tipRadius(x: number, y: number): number {
    const k = this.seat
    if (!k) return this.rTip
    const ax = x < 0 ? -x : x
    if (ax >= k.x1 || y <= k.y0) return this.rTip
    return this.rTip - k.cut * (1 - ease(k.x0, k.x1, ax)) * ease(k.y0, k.y1, y)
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
      const dz = (z - b.cz) / (b.rzBack !== undefined && z < b.cz ? b.rzBack : b.rz)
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

  /**
   * The sculpted volume plus the small features (brow, sockets, lip pads) along its normal, and
   * the nose pad along the nose's own axis.
   */
  private featured(z: number, theta: number, carved = false): Vec3 {
    const b = this.hull(z, theta)
    // The rest of the nose pad over its sculpted core, along the nose's axis. (The carved snout
    // has neither the nose nor the lip pads: the core comes off instead.)
    const lift = carved ? -this.noseLift(b[0], b[1], b[2], true) : this.noseLift(b[0], b[1], b[2], false)
    let disp = this.bumpAt(b[0], b[1], b[2]) + (lift !== 0 || carved ? 0 : this.lipDisp(b))
    if (disp === 0) {
      if (lift !== 0) {
        b[1] += lift * this.noseSin
        b[2] += lift * this.noseCos
      }
      return b
    }
    const dz = z - this.zBack > 1 ? -0.4 : 0.4
    const pz = this.hull(z + dz, theta)
    const pt = this.hull(z, theta + 0.01)
    const Fz = scale(sub(pz, b), 1 / dz)
    const Ft = scale(sub(pt, b), 100)
    if (h3(Ft[0], Ft[1], Ft[2]) < 1e-6) return b
    const n = normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
    // The nose stays the front of the head: whatever stands out from the snout beside and below
    // it (lip pads, whisker pads) is pressed back, the more the nearer it comes to the nose's front.
    if (disp > 0 && n[2] > 0 && lift === 0) {
      const room = (this.zCap - b[2]) / Math.max(n[2], 0.3)
      if (room <= 0) disp = 0
      else if (room < 4 * disp) {
        const r = disp / room
        disp /= Math.sqrt(Math.sqrt(1 + r * r * r * r))
      }
    }
    return [b[0] + n[0] * disp, b[1] + n[1] * disp + lift * this.noseSin, b[2] + n[2] * disp + lift * this.noseCos]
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
    const depth = dev + 8
    // The blend stops short of the nose. On a snout tipped up toward the eyes the bed would
    // otherwise reach across the bridge and press the nose's top corners flat.
    if (this.nosePad) {
      const N = this.noseRim.length - 1
      const binOf = (2 * Math.PI) / EYE_BED_FALL_BINS
      let capped = false
      for (let i = 0; i <= N; i++) {
        const q = this.hull(this.noseRim[i], (Math.PI * i) / N)
        const d = sub(q, c)
        if (Math.abs(dot(d, n)) >= depth + EYE_BED_DEPTH_FADE) continue
        const x = dot(d, e1)
        const y = dot(d, e2)
        const phi = Math.atan2(y, x)
        const room = Math.max(EYE_BED_NOSE_FALL_MIN, h2(x, y) - this.bedLookup(rOut, phi) - margin - EYE_BED_NOSE_CLEAR)
        const f = ((phi / (2 * Math.PI) + 1) % 1) * EYE_BED_FALL_BINS
        for (const k of [Math.floor(f) % EYE_BED_FALL_BINS, (Math.floor(f) + 1) % EYE_BED_FALL_BINS]) {
          if (fall[k] > room) {
            fall[k] = room
            capped = true
          }
        }
      }
      // Either side of the nose the blend widens again gradually, so its edge has no notch.
      if (capped) {
        for (let pass = 0; pass < 2; pass++) {
          for (let k = 0; k < 2 * EYE_BED_FALL_BINS; k++) {
            const a = k % EYE_BED_FALL_BINS
            const b = (k + 1) % EYE_BED_FALL_BINS
            const step = 0.5 * binOf * (this.bedLookup(rOut, a * binOf) + margin + Math.min(fall[a], fall[b]))
            if (fall[b] > fall[a] + step) fall[b] = fall[a] + step
            else if (fall[a] > fall[b] + step) fall[a] = fall[b] + step
          }
        }
      }
    }
    const fallMax = Math.max(...fall)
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
    return this.bareParamOf(q)
  }

  /** Surface parameters of a point of the head as it is before a flat eye's bed is pressed into it. */
  private bareParamOf(q: Vec3): SurfaceParam {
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
    return this.normalOf(false, z, theta)
  }

  private normalOf(carved: boolean, z: number, theta: number): Vec3 {
    const at = (a: number, b: number) => {
      if (!carved) return this.point(a, b)
      const q = this.featured(a, b, true)
      return this.bed ? this.flatten(q, this.bed) : q
    }
    const p0 = at(z, theta)
    const dz = z - this.zBack > 1.5 ? -0.6 : 0.6
    const pz = at(z + dz, theta)
    const pt = at(z, theta + 0.012)
    const Fz = scale(sub(pz, p0), 1 / dz)
    const Ft = sub(pt, p0)
    if (h3(Ft[0], Ft[1], Ft[2]) < 1e-7) return z > 0 ? [0, 0, 1] : [0, 0, -1]
    return normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
  }

  /**
   * The surface the foam base is cut to: the head without the nose, which is a piece of its own
   * glued onto the snout's top front corner. (The nose pad is the snout moved out along the
   * nose's axis, so taking its thickness off again leaves the snout under it.)
   */
  foamPoint(z: number, theta: number): Vec3 {
    const q = this.featured(z, theta, true)
    return this.bed ? this.flatten(q, this.bed) : q
  }

  /**
   * The direction the foam's thickness lies in: square to the snout as carved, without the nose
   * and without the upper lip's pads. A foam sheet cannot follow the tight roll of a lip pad down
   * to the lip line (that is cut into its edge as a bevel), so its thickness does not turn with
   * the roll either.
   */
  foamNormal(z: number, theta: number): Vec3 {
    return this.normalOf(true, z, theta)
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
   * `bare` asks for the head before a flat eye's bed is pressed into it.
   */
  frontLocate(x: number, y: number, bare = false): SurfaceParam {
    const z0 = this.zFront + 40
    const t = this.march((a, b, c) => this.field(a, b, c), x, y, z0, 0, 0, -1, z0 - this.zBack + 40)
    if (t !== null) return bare ? this.bareParamOf([x, y, z0 - t]) : this.paramOf([x, y, z0 - t])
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
      // (Read on the carved snout: with the nose pad on the line, the search could take the pad's back edge for the stop.)
      ys.push(this.foamPoint(z, 0)[1])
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
    return { width: maxX - minX, height: maxY - minY, length: this.zNose - this.zBack }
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
