import re, sys
root = '/tmp/claude-0/s/720324897355/scratchpad/v2/wt/b/client/src/model/'

def rep(s, old, new, count=1):
    assert s.count(old) == count, (s.count(old), old[:80])
    return s.replace(old, new)

def between(s, start, end, new):
    i = s.index(start)
    j = s.index(end, i)
    assert s.count(start) == 1, start[:60]
    return s[:i] + new + s[j:]

# ---------------------------------------------------------------- noseShape.ts
p = root + 'noseShape.ts'
s = open(p).read()
s = rep(s, """  /** 1 on the outline, less inside, more outside. Smooth, and it grows steadily outward. */
  gauge: (X: number, Y: number) => number
""", """  /** 1 on the outline, less inside, more outside. Smooth, and it grows steadily outward. */
  gauge: (X: number, Y: number) => number
  /**
   * The same measure on rounder contours, for the point `gauge` was last asked about: never
   * less than the gauge, so its contours lie inside the outline's. A dome shaped on it has no
   * ridges running in from the outline's corners.
   */
  inner: number
""")
s = rep(s, """function rawGauge(share: number, X: number, Y: number): number {
  const round = Math.sqrt(X * X + Y * Y)
  if (share <= 0) return round
""", """function rawGauge(share: number, X: number, Y: number): number {
  const round = Math.sqrt(X * X + Y * Y)
  if (share <= 0) {
    rawInner = round
    return round
  }
""")
s = rep(s, """  const tri = Math.cbrt(Math.sqrt(a * a * a + b * b * b + c * c * c))
  return (1 - share) * round + share * tri
}
""", """  const tri = Math.cbrt(Math.sqrt(a * a * a + b * b * b + c * c * c))
  // The plain sum rounds the corners far more than the 6-norm and is never smaller.
  rawInner = (1 - share) * round + share * Math.sqrt(a + b + c)
  return (1 - share) * round + share * tri
}
""")
s = rep(s, """function rawGauge(share: number, X: number, Y: number): number {""", """let rawInner = 0
function rawGauge(share: number, X: number, Y: number): number {""")
s = rep(s, """  const plan: NosePlan = {
    gauge: (X, Y) => rawGauge(share, X * xMax, yMid + Y * yHalf),
    outline: raw.map((q) => [q[0] / xMax, (q[1] - yMid) / yHalf]),
  }
""", """  const plan: NosePlan = {
    gauge: (X, Y) => {
      const g = rawGauge(share, X * xMax, yMid + Y * yHalf)
      plan.inner = rawInner
      return g
    },
    inner: 0,
    outline: raw.map((q) => [q[0] / xMax, (q[1] - yMid) / yHalf]),
  }
""")
s = rep(s, """  /** Height of the middle of the nose and of its bottom tip on the snout. */
  yCentre: number
  yTip: number
}
""", """  /** Height of the middle of the nose and of its bottom tip on the snout. */
  yCentre: number
  yTip: number
  /** How far the snout lies behind the tilted plane, `up` mm up that plane from (qz, qy). */
  depth: (up: number) => number
}
""")
s = rep(s, """yCentre: yAt(c), yTip: yAt(c - H) }""", """yCentre: yAt(c), yTip: yAt(c - H), depth: prof.depth }""")
open(p, 'w').write(s)

# ---------------------------------------------------------------- headModel.ts
p = root + 'headModel.ts'
s = open(p).read()

s = between(s, """/**
 * Thickness of the nose pad by its gauge g""", """/** How far the nose's top corners follow""", """/**
 * Thickness of the nose pad, as a fraction of its greatest: full up to PAD_RIM of the way out to
 * the edge, then an S-curve down to nothing at the edge (it meets the snout without a step and
 * rounds over at the top), all under a low dome that is PAD_DOME lower at the edge than in the
 * middle. The dome follows rounder contours than the outline, so no ridges run in from the corners.
 */
const PAD_RIM = 0.6
const PAD_DOME = 0.35
/** Share of the pad's thickness that is sculpted into the volume as a soft dome (see `noseLift`). */
const PAD_CORE = 0.6
/** The nose leads everything else on the front of the head by at least this (mm). */
const NOSE_LEAD = 2.5
/** Most the nose corner is carved forward of the snout's front to make room for the pads under it (mm). */
const BOSS_MAX = 14
""")
s = rep(s, """/** Half-height of the band along the lip line where the pad drops to the lower lip (mm). */
const LIP_STEP = 2.5
""", """/** Half-height of the band along the lip line where the pad drops to the lower lip (mm). */
const LIP_STEP = 1.75
""")
s = rep(s, """function softplusD(a: number, k: number): number {
  if (a > 8 * k) {
    spSlope = 1
    return a
  }
  const e = Math.exp(a / k)
  spSlope = e / (1 + e)
  return a < -8 * k ? k * e : k * Math.log1p(e)
}
""", """function softplusD(a: number, k: number): number {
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
""")

# fields
s = rep(s, """  /** Below this height the front of the snout recedes toward the chin (the bottom of the upper lip). */
  private readonly yRecede: number
  /** Least depth of the lower jaw below the tip's centre line near the front, to leave a chin under the lip. */
  private readonly hhChin: number
  private readonly recede: number
  /** The front of the snout leans back this much per mm down, below the nose corner (height yLean). */
  private readonly lean: number
  private readonly yLean: number
  private readonly rTip: number
""", """  /** Below this height the front of the snout recedes toward the chin (the bottom of the upper lip). */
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
  private zTipF = 0
  private readonly rTip: number
""")
s = rep(s, """  /** Height of the middle of the nose. */
  readonly noseY: number
""", """  private noseMid = 0
""")
s = rep(s, """  /** Height on the nose's outline (-1 tip .. 1 top) of the last point `noseGaugeAt` measured. */
  private padY = 0
""", """  /** Height on the nose's outline (-1 tip .. 1 top) of the last point `noseGaugeAt` measured, and its gauge on rounder contours. */
  private padY = 0
  private padIn = 0
  /** Nothing but the nose comes further forward than this (see `featured`). */
  private zCap = Infinity
""")

# constructor nose block
s = between(s, """    // ----- Nose: a pad seated on the top front corner of the snout -----""", """    // ----- Cheeks and tufts: placed on the cranium + muzzle -----""", """    // ----- Nose: a pad seated on the top front corner of the snout -----
    // Made like the real thing: the nose is its own piece with its own outline (a rounded
    // triangle seen square on), pressed onto the corner where the bridge turns down into the
    // front of the snout, and facing up and forward. Worked out from the parameters alone,
    // before anything is ray-marched, because the chin and the lips are set out from it.
    // The corner stands a little forward of the mouth, so the upper lip under the nose leans
    // back; a nose on the front of the snout keeps a nearly upright front.
    const boss0 = lerp(1, clamp(0.17 * (0.5 * p.noseHeight + p.philtrumLength + 0.5 * p.lipCurve), 2, 7), smoothstep(0, 0.45, p.nosePosition))
    const placed = this.seatNosePad(boss0)

""")

# room for the pads: after the whisker pads / forehead dome
s = rep(s, """    this.bumps.push({ cx: 0, cy: 0.55 * this.B, cz: 0.5 * this.C, rx: 0.66 * this.A, ry: 0.52 * this.B, rz: 0.6 * this.C, a: p.foreheadBulge, mirror: false })
""", """    this.bumps.push({ cx: 0, cy: 0.55 * this.B, cz: 0.5 * this.C, rx: 0.66 * this.A, ry: 0.52 * this.B, rz: 0.6 * this.C, a: p.foreheadBulge, mirror: false })

    // ----- Room for the pads under the nose -----
    // The nose is the front of the head. Where the lip and whisker pads would come further
    // forward than it, the nose corner is carved further forward instead (the mouth stays where
    // it is and the upper lip leans back more), the way a maker builds up the snout under a nose
    // so the pads glued on below do not hide it.
    {
      const amp = p.lipPuff * 10
      const reach = Math.max(12, 1.3 * (p.philtrumLength + p.lipCurve) + 4, Math.sqrt(54 * amp))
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
""")
s = rep(s, """    // ----- Whisker pads and forehead dome -----
    const preEye: Field = (x, y, z) => this.volume(x, y, z)
""", """    // ----- Whisker pads and forehead dome -----
    const preEye: Field = (x, y, z) => this.volume(x, y, z)
""")

# nose rim and zNose before the arc length table
s = rep(s, """    this.noseRim = this.traceNoseRim()
    let zNose = this.zFront
    for (let k = 0; k <= 40; k++) {
      const z = this.zFront - (k / 40) * (k / 40) * (this.zFront - Math.min(this.noseRim[0], this.noseRim[NOSE_RIM_N]))
      zNose = Math.max(zNose, this.featured(z, 0)[2], this.featured(z, Math.PI)[2])
    }
    this.zNose = zNose

""", """
""")
s = rep(s, """    // ----- Arc length table -----
""", """    // ----- The nose's edge and its front -----
    this.noseRim = this.traceNoseRim()
    let zNose = this.zFront
    for (let k = 0; k <= 40; k++) {
      const z = this.zFront - (k / 40) * (k / 40) * (this.zFront - Math.min(this.noseRim[0], this.noseRim[NOSE_RIM_N]))
      zNose = Math.max(zNose, this.featured(z, 0)[2], this.featured(z, Math.PI)[2])
    }
    this.zNose = zNose
    this.zCap = zNose - NOSE_LEAD

    // ----- Arc length table -----
""")

# nose methods
s = between(s, """  /**
   * Thickness of the nose pad along the nose's axis at a point in space (mm; 0 off the nose).""", """  /** 1 on the nose's edge, less on the nose, more off it (9 well away), for a point on the surface. */""", """  /** Greatest thickness of the pad at height Y on its outline: thinner toward the bottom tip, which runs out into the philtrum rather than ending in a beak. */
  private padTop(Y: number): number {
    const n = this.nosePad!
    return n.thin > 0 ? n.T * (1 - n.thin * (1 - smoothstep(-1, 0.3, Y))) : n.T
  }

  /** Thickness of the nose pad (mm) by its gauge g, its gauge on rounder contours gi, and the height Y on its outline (see PAD_RIM). */
  private padThick(g: number, gi: number, Y: number): number {
    if (g >= 1) return 0
    const s = (1 - g) / (1 - PAD_RIM)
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

""")
s = rep(s, """    let g = n.plan.gauge(X, this.padY)
    const deep = -(dz * n.cos + dy * n.sin) - n.deep
    if (deep > 0 || y < n.yLow) {
      const a = Math.max(0, deep) / n.fade
      const b = Math.max(0, n.yLow - y) / 10
      g = Math.sqrt(g * g + a * a + b * b)
    }
    return g
  }
""", """    let g = n.plan.gauge(X, this.padY)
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
    const p = this.p
    const hhTip = this.hm0 * lerp(1, this.taper, 0.45)
    const len = this.muzLen + boss
    const yTop = this.ycm + this.slope * softplus(len, 12) + hhTip
    const rise = (this.hm0 * 0.45 * (1 - this.taper)) / this.muzLen - this.slope / (1 + Math.exp(-len / 12))
    const plan = nosePlan(p.noseShape)
    const W = Math.min(p.noseWidth / 2, 0.92 * this.wm0 * this.taper)
    const zTipF = this.zTip0 + boss
    const seat = seatNose(
      {
        zFront: zTipF,
        yTop,
        rise,
        lean: boss / Math.max(12, 0.5 * p.noseHeight + p.philtrumLength + p.lipCurve),
        radius: this.rTip,
        bridgeRoom: Math.max(4, 0.75 * (len - this.rTip)),
        faceRoom: Math.max(6, hhTip + 0.35 * this.hm0 - this.rTip),
      },
      plan,
      p.noseHeight / 2,
      NOSE_TILT_MAX * p.nosePosition,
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
      wrap: (NOSE_WRAP * hhTip * (1 - 0.6 * this.muzBox) * this.noseCos) / H,
      wrapW: this.wm0 * this.taper,
      yFace: (-seat.radius * this.noseSin - seat.offset) / H,
      yBridge: (seat.radius * Math.cos(seat.tilt + Math.atan(rise)) - seat.offset) / H,
      thin: 0.6 * triangleShare(p.noseShape),
    }
    this.noseMid = seat.yCentre
    const cut = this.rTip - seat.radius
    this.seat = cut > 0.3 ? { cut, x0: 0.7 * W, x1: Math.max(2.2 * W, W + 14), y0: yTop - 1.7 * this.rTip, y1: yTop - 0.9 * this.rTip } : null

    // The front of the snout leans back from the nose corner down past the upper lip (the
    // philtrum and the lip's curves); the lower lip and chin are below that, receding, so the
    // lower jaw reaches down far enough near the tip to leave room for them.
    const lipLow = seat.yTip - p.philtrumLength - p.lipCurve
    this.hhChin = clamp(this.ycTip - (lipLow - 0.4 * p.noseHeight), 0, 1.1 * this.hm0)
    const hhB = Math.max(this.hm0 * this.taper, this.hhChin)
    this.yRecede = Math.min(this.ycTip, Math.max(lipLow, this.ycTip - 0.8 * hhB))
    this.yLean = yTop - seat.radius * (1 - rise) - 1.5 * LEAN_SOFT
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
    return { lead, lipLow }
  }

  /** Height of the middle of the nose. */
  get noseY(): number {
    return this.noseMid
  }
""")

# lipDisp
s = rep(s, """      const size = smin((0.9 * room) / reach, 1, 0.3)
      if (size > 0.02) {
        const u = (b - LIP_STEP) / (size * reach)
        if (u < 1) {
          const c = u <= 0 ? 1 : Math.cos((Math.PI / 2) * u)
          let pad = L.amp * lerp(0.45, 1, toFront) * size * size * c * c * step * fade
          // Never onto the nose itself.
          const g = this.noseGaugeAt(q[0], q[1], z, 1.5)
          if (g < 1.15) pad *= smoothstep(1, 1.15, g)
          // The nose stays the front of the head: the pads stop short of it.
          const cap = Math.max(0, L.zCap - z)
          if (pad > cap - 6) pad -= softplus(pad - cap, 0.8) - softplus(-cap, 0.8)
          disp += pad
        }
      }
""", """      const size = smin((0.9 * room - LIP_STEP) / reach, 1, 0.3)
      if (size > 0.02) {
        const u = (b - LIP_STEP) / (size * reach)
        if (u < 1) {
          const c = u <= 0 ? 1 : (1 - u * u) * (1 - u * u) * (1 - u * u)
          let pad = L.amp * lerp(0.45, 1, toFront) * size * size * c * step * fade
          // Never onto the nose itself.
          const g = this.noseGaugeAt(q[0], q[1], z, 1.5)
          if (g < 1.3) pad *= smoothstep(1, 1.3, g)
          disp += pad
        }
      }
""")
s = rep(s, """   * a little and eases back out below. Where the nose is close above (between the two curves,
   * under its tip) the pad is scaled down as a whole, lower and shorter alike, which leaves the
   * philtrum as a soft groove. Lower along the side of the muzzle, fading out at the mouth corner.
""", """   * a little and eases back out below. Where the nose is close above (between the two curves,
   * under its tip) the pad is scaled down as a whole, lower and shorter alike, which leaves the
   * philtrum as a soft groove. Lower along the side of the muzzle, fading out at the mouth corner.
   * The pad rolls off as (1 - u^2)^3, which has no jump in curvature where it meets the snout.
""")
s = rep(s, """            noseRound: Math.max(1, 0.3 * xWide),
            zCap: this.zNose - 2.5,
""", """            noseRound: Math.max(1, 0.3 * xWide),
""")
s = rep(s, """  noseRound: number
  /** Nothing of the lip comes further forward than this, so the nose stays in front. */
  zCap: number
""", """  noseRound: number
""")

# muz front face
s = between(s, """    // Front face: upright at the nose corner, leaning back a little below it (the upper lip),""", """    d = roundMax(d, dF, this.tipRadius(x, y))""", """    // Front face: upright at the nose corner, leaning back through the upper lip below it, then
    // sloping back for the chin. Divided by its own steepness so it stays a distance.
    let off = this.lean * softplusD(this.yLean - y, LEAN_SOFT)
    let slope = this.lean * spSlope
    off -= this.lean * softplusD(this.yStop - y, LEAN_SOFT)
    slope -= this.lean * spSlope
    off += this.recede * softplusD(this.yRecede - y, 8)
    slope += this.recede * spSlope
    const dF = (z - this.zTipF + off) / Math.sqrt(1 + slope * slope)
""")
s = rep(s, """    return this.rTip - k.cut * (1 - smoothstep(k.x0, k.x1, ax)) * smoothstep(k.y0, k.y1, y)""", """    return this.rTip - k.cut * (1 - ease(k.x0, k.x1, ax)) * ease(k.y0, k.y1, y)""")

# featured: ceiling
s = rep(s, """    const n = normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
    return [b[0] + n[0] * disp, b[1] + n[1] * disp + lift * this.noseSin, b[2] + n[2] * disp + lift * this.noseCos]
""", """    const n = normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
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
""")
open(p, 'w').write(s)
print('ok')
