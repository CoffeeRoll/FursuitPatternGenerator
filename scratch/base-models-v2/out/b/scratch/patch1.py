import sys
p='src/model/headModel.ts'
s=open(p,encoding='utf-8').read()
def rep(old,new,count=1):
    global s
    assert s.count(old)>=1, 'missing: '+old[:80]
    assert count!=1 or s.count(old)==1, 'ambiguous: '+old[:80]
    s=s.replace(old,new)

rep("""import { TEMPLATE_RADII, headSdf } from './mannequin'
""","""import { TEMPLATE_RADII, headSdf } from './mannequin'
import { type NosePlan, nosePlan, seatNose } from './noseShape'
""")
rep("""import { type Vec3, DEG, add, clamp, cross, dot, lerp, normalize, scale, smin, smoothstep, sub } from '../geometry/vec'""",
"""import { type Vec3, DEG, add, clamp, cross, dot, lerp, normalize, scale, smin, smoothstep, sub } from '../geometry/vec'""")

rep(""" * The head is sculpted as a smooth volume: a rounded cranium, a tapered muzzle
 * with the lower jaw, cheek masses and a nose, joined with generous fillets
 * (smooth unions of signed distance fields). Small features (forehead dome,
 * brow ridge, eye sockets, whisker pads) are smooth displacements of that
 * field. Nothing is stuck on: every transition is rounded.
""",""" * The head is sculpted as a smooth volume: a rounded cranium, a tapered muzzle
 * with the lower jaw and cheek masses, joined with generous fillets (smooth
 * unions of signed distance fields), and a nose pad seated on the top front
 * corner of the muzzle. Small features (forehead dome, brow ridge, eye sockets,
 * whisker pads, the upper lip) are smooth displacements of that field. Nothing
 * is stuck on: every transition is rounded.
""")

# ---- LipShape
i0=s.index("/** The lip line's pads and crease (see `lipDisp`). */")
i1=s.index("/** Options that change the head's shape beyond its parameters. */")
s=s[:i0]+"""/** The upper lip line seen from the front (see `lipFrontY`). */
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
  /** Along the side the line climbs from yCorner at zCorner to yJoin at zJoin. */
  yCorner: number
  zCorner: number
  zJoin: number
  /** z of the end of the front curve: the pads are fullest from here forward. */
  zFront: number
  /** How far the pads reach above the line along the side and in front. */
  rSide: number
  rFront: number
  amp: number
  /** How far the lower lip sits in under the line. */
  tuck: number
  /** The nose's lower edge seen from the front: yTip at the centre, climbing by noseSlope per mm outward. */
  yTip: number
  noseSlope: number
  noseRound: number
  /** Nothing of the lip comes further forward than this, so the nose stays in front. */
  zCap: number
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
}

"""+s[i1:]

# ---- lipCurveY -> lipFrontY
i0=s.index("/**\n * The upper lip's front curve seen from the front, for 0 <= x <= xJoin")
i1=s.index("/** Smooth displacement: amplitude * (1 - d^2)^3 inside an ellipsoid.")
s=s[:i0]+"""/**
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
  const t = (x - c.xLobe) / (c.xJoin - c.xLobe)
  return c.ySplit - c.drop + (c.yJoin - c.ySplit + c.drop) * t * t * (3 - 2 * t)
}

"""+s[i1:]

rep("""const softplus = (a: number, k: number) => (a > 8 * k ? a : a < -8 * k ? k * Math.exp(a / k) : k * Math.log1p(Math.exp(a / k)))
""","""const softplus = (a: number, k: number) => (a > 8 * k ? a : a < -8 * k ? k * Math.exp(a / k) : k * Math.log1p(Math.exp(a / k)))

/** Slope (0..1) of the last `softplusD` call. */
let spSlope = 0
/** softplus(a, k), leaving its slope in `spSlope`. */
function softplusD(a: number, k: number): number {
  if (a > 8 * k) {
    spSlope = 1
    return a
  }
  const e = Math.exp(a / k)
  spSlope = e / (1 + e)
  return a < -8 * k ? k * e : k * Math.log1p(e)
}
""")

rep("""/** Table resolution: levels along the head (w) and ray angles over one half (theta 0..PI). */""",
"""/** Tilt of the nose's axis above straight ahead at nose position 1 (on top of the snout). */
const NOSE_TILT_MAX = 80 * DEG
/**
 * Thickness of the nose pad by its gauge g (0 in the middle, 1 on the edge), as a fraction of the
 * greatest thickness: a full cushion (1 - q (g / g1)^2.5) that meets the snout in a small fillet
 * (k (1 - g)^2 from g1 out). q and k make the two join smoothly.
 */
const PAD_G1 = 0.84
const PAD_Q = (2 * PAD_G1) / (2.5 * (1 - PAD_G1) + 2 * PAD_G1)
const PAD_K = (1 - PAD_Q) / ((1 - PAD_G1) * (1 - PAD_G1))
/** Meridians the nose's edge is traced on (over theta 0..PI). */
const NOSE_RIM_N = 120
/** The upper lip's lean starts over about this height below the nose corner (mm). */
const LEAN_SOFT = 4
/** Half-height of the band along the lip line where the pad drops to the lower lip (mm). */
const LIP_STEP = 2.5

/** Table resolution: levels along the head (w) and ray angles over one half (theta 0..PI). */""")

rep("""  private readonly recede: number
  private readonly rTip: number
""","""  private readonly recede: number
  /** The front of the snout leans back this much per mm down, below the nose corner (height yLean). */
  private readonly lean: number
  private readonly yLean: number
  private readonly rTip: number
  /** Where the snout's top front corner is cut tighter than rTip, for the nose to wrap it. */
  private seat: { cut: number; x0: number; x1: number; y0: number; y1: number } | null = null
""")
rep("""  readonly noseY: number
  private readonly zM0: number""","""  /** Height of the middle of the nose. */
  readonly noseY: number
  private readonly zM0: number""")
rep("""  private nose: Ellipsoid | null = null
  private noseTri = 0
""","""  private nosePad: NosePad | null = null
  private noseSin = 0
  private noseCos = 1
  /**
   * The nose's edge: the z at which it crosses each meridian theta = PI * i / (length - 1),
   * walking back from the front pole. The nose is everything in front of it.
   */
  readonly noseRim: Float64Array
""")

# ---- constructor: nose placement
i0=s.index("    const tipCenter = this.ycm + this.slope * p.muzzleLength\n")
i1=s.index("    // ----- Cheeks, tufts and nose: placed on the cranium + muzzle -----")
s=s[:i0]+"""    const tipCenter = this.ycm + this.slope * p.muzzleLength
    // The snout always sticks out a little from the face, measured part-way up its front.
    const zCranAtTip = this.marchZ(cranOnly, 0, tipCenter + this.hm0 * this.taper * 0.45, this.C + 50, -1) ?? this.zFace
    this.zTip0 = Math.max(this.zFace + p.muzzleLength, zCranAtTip + 14 + p.noseProtrusion * 0.3)
    this.muzLen = Math.max(1, this.zTip0 - this.zFace)
    this.ycTip = this.ycm + this.slope * this.muzLen
    this.zM0 = this.zFace - 0.55 * this.C
    this.recede = p.chinRecede * 1.25
    const tipHalf = Math.min(this.wm0, this.hm0) * this.taper
    this.rTip = clamp(lerp(6, 0.95 * tipHalf, p.muzzleTipRound), 3, Math.max(3, 0.8 * this.muzLen + 6))

    // ----- Nose: a pad seated on the top front corner of the snout -----
    // Made like the real thing: the nose is its own piece with its own outline (a rounded
    // triangle seen square on), pressed onto the corner where the bridge turns down into the
    // front of the snout, and facing up and forward. Worked out from the parameters alone,
    // before anything is ray-marched, because the chin and the lips are set out from it.
    {
      const pos = p.nosePosition
      // Below the nose the front of the snout leans back a little (the upper lip), so the nose
      // leads and the lip pads have room; a nose on the front of the snout keeps an upright front.
      this.lean = lerp(0.03, 0.17, smoothstep(0, 0.45, pos))
      const hhTip = this.hm0 * lerp(1, this.taper, 0.45)
      const yTop = this.ycm + this.slope * softplus(this.muzLen, 12) + hhTip
      const rise = (this.hm0 * 0.45 * (1 - this.taper)) / this.muzLen - this.slope / (1 + Math.exp(-this.muzLen / 12))
      const plan = nosePlan(p.noseShape)
      const W = Math.min(p.noseWidth / 2, 0.92 * this.wm0 * this.taper)
      const seat = seatNose(
        { zFront: this.zTip0, yTop, rise, lean: this.lean, radius: this.rTip, bridgeRoom: Math.max(4, 0.75 * (this.muzLen - this.rTip)), faceRoom: Math.max(6, hhTip + 0.35 * this.hm0 - this.rTip) },
        plan,
        p.noseHeight / 2,
        NOSE_TILT_MAX * pos,
      )
      const H = seat.H
      // A pad much thicker than it is wide would be a spike: the protrusion stops at about its half-size.
      const T = Math.min(2 + 0.9 * p.noseProtrusion, 0.7 * Math.min(W, H) + 2)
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
      }
      this.noseY = seat.yCentre
      const cut = this.rTip - seat.radius
      if (cut > 0.3) this.seat = { cut, x0: 0.7 * W, x1: Math.max(1.8 * W, W + 10), y0: yTop - 1.7 * this.rTip, y1: yTop - 0.9 * this.rTip }
      this.yLean = yTop - seat.radius * (1 - rise) - 1.5 * LEAN_SOFT

      // The front of the snout stays fairly upright down past the upper lip (the nose, the
      // philtrum and the lip's curves); the lower lip and chin are below that, receding, so the
      // lower jaw reaches down far enough near the tip to leave room for them.
      const lipLow = seat.yTip - p.philtrumLength - p.lipCurve
      this.hhChin = clamp(this.ycTip - (lipLow - 0.4 * p.noseHeight), 0, 1.1 * this.hm0)
      const hhB = Math.max(this.hm0 * this.taper, this.hhChin)
      this.yRecede = Math.min(this.ycTip, Math.max(lipLow, this.ycTip - 0.8 * hhB))
    }

"""+s[i1:]
rep("    // ----- Cheeks, tufts and nose: placed on the cranium + muzzle -----","    // ----- Cheeks and tufts: placed on the cranium + muzzle -----")
rep("""    this.cheekCenter = cheekBase
    {
      const W = p.noseWidth / 2
      const H = p.noseHeight / 2
      const muzOnly: Field = (x, y, z) => this.muz(x, y, z)
      const zn = this.marchZ(muzOnly, 0, this.noseY, this.zTip0 + 60, -1) ?? this.zTip0
      const rz = Math.max(W, H) * 0.75 + 4
      this.nose = { cx: 0, cy: this.noseY, cz: zn - rz + 2 + p.noseProtrusion * 0.9, rx: W * 1.05, ry: H * 1.05, rz }
      this.noseTri = p.noseShape
    }
""","""    this.cheekCenter = cheekBase
""")
rep("""    this.meridianLength = acc
    for (let i = 0; i <= N; i++) this.vTable[i] /= acc
""","""    this.meridianLength = acc
    for (let i = 0; i <= N; i++) this.vTable[i] /= acc
    this.noseRim = this.traceNoseRim()
""")
open(p,'w',encoding='utf-8').write(s)
print('ok')
