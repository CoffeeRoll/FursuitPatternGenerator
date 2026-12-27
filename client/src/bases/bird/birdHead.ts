import type { HeadOptions, HeadTables } from '../../model/headModel'
import type { HeadParams } from '../../model/params'
import { TableSurface } from '../../model/tableSurface'
import { Beak, BURY, type BeakShape } from '../../model/beak'
import { clamp, lerp, type Vec3 } from '../../geometry/vec'

// Toony bird heads (prototypes): a domed skull with a beak instead of a snout and nose.
//
// The head is drawn in slice form from profile curves, like the profile toony base (protoC):
// a side outline and a top outline (the skull, plus a short mount where the beak sits, merged by a
// C2 smooth union), a superellipse cross-section per slice, and smooth bumps for the cheeks, the
// brows and the eye sockets. The beak (model/beak.ts) is its own part: it starts just inside the
// mount and carries straight on into the head, and the head's "nose" region is where the beak
// meets the head (the beak's base seen along its axis), so the fur stops at the beak.
//
// Three styles share this code, so they can be compared like for like:
// - round: a ball of a head with the beak set on a small mount on the front of the face;
// - sleek: the forehead slopes down into the top of the beak and the face narrows into it (a
//   crow's lines), with brows over the eyes;
// - face: a cartoon bird's big beak that spans the lower face, set straight into a round head,
//   with puffy cheeks around its corners;
// - sleekFace: Sleek's head and tapered face with Beak face's wide beak and cheeks.

export type BirdStyle = 'round' | 'sleek' | 'face' | 'sleekFace'

/** What the styles change in the shape. */
interface StyleShape {
  /** Cross-section exponent of the face (front of the skull). */
  faceExp: number
  /** Top-view squareness of the face. */
  nFace: number
  /**
   * How the mount widens going back from the beak (mm per mm): its top climbs into the forehead,
   * its bottom drops to the chin, its sides spread. Never steeper than the line from the beak's
   * base that just touches the skull (the skull "shrink-wrapped" round the beak's base), so the
   * mount never stands out of the skull behind the face: a large value means that tangent.
   */
  topSlope: number
  botSlope: number
  sideSlope: number
  /** Blend between the skull and the mount, relative to the default. */
  stop: number
  /** Brow bumps, relative to the Brow ridge slider. */
  brow: number
}

const STYLES: Record<BirdStyle, StyleShape> = {
  round: { faceExp: 2.2, nFace: 2.4, topSlope: 0.15, botSlope: 0.1, sideSlope: 0.08, stop: 1, brow: 0.6 },
  sleek: { faceExp: 2.6, nFace: 2.9, topSlope: 9, botSlope: 9, sideSlope: 9, stop: 1.2, brow: 2.0 },
  face: { faceExp: 2.4, nFace: 2.6, topSlope: 0.1, botSlope: 0.08, sideSlope: 0.05, stop: 0.8, brow: 0.8 },
  // Sleek's tapered face carrying Beak face's wide beak (the designs give it the wide beak and cheeks).
  sleekFace: { faceExp: 2.5, nFace: 2.75, topSlope: 9, botSlope: 9, sideSlope: 9, stop: 1.0, brow: 1.6 },
}

/** Slices and rays of the tables (as in TableSurface). */
const NW = 220
const NT = 121
/** Mount margin around the beak's base (mm): the mount's front face is this much bigger. */
const MOUNT_MARGIN = 7
/** The beak starts this far behind the mount's front (mm). */
const MOUNT_INSET = 5
/** Length (mm) over which the front pole's width cap fades out behind the face. */
const CAP_FADE = 70
const CAP_OFF = 1e4
/** Vertical reach of the cheek above its centre, relative to its radius. */
const CHEEK_UP = 0.5

/**
 * A line back from the mount's front edge at (z0, h0) (h is height in the side view, half width in
 * the top view) toward the skull: its slope (the wanted one, but no steeper than the tangent to the
 * skull) and the depth where it ends inside the skull, or touches it. `rise` is how far a skull
 * point is beyond the edge (up for the top, down for the bottom, out for the side); `inside` is the
 * skull's field at a point (z, h) of the line.
 */
function fitLine(
  z0: number,
  h0: number,
  want: number,
  pts: [number, number][],
  rise: (q: [number, number]) => number,
  inside: (z: number, h: number) => number,
): { slope: number; end: number } {
  let tan = 0
  let zTan = z0
  for (const q of pts) {
    if (q[0] >= z0 - 1) continue
    const sl = rise(q) / (z0 - q[0])
    if (sl > tan) {
      tan = sl
      zTan = q[0]
    }
  }
  const slope = Math.min(want, tan)
  // Walk back along the line until it is well inside the skull (up to the tangent point).
  const dir = rise([z0, h0 + 1]) > 0 ? 1 : -1
  let end = zTan
  for (let z = z0; z > zTan; z -= 1) {
    if (inside(z, h0 + dir * slope * (z0 - z)) < -3) {
      end = z
      break
    }
  }
  return { slope, end }
}

/** A slider value of a bird base (its own keys are not in HeadParams). */
export function birdParam(p: HeadParams, key: string): number {
  return (p as unknown as Record<string, number>)[key]
}

/** The beak's shape from the sliders. */
export function beakShapeOf(p: HeadParams): BeakShape {
  const q = (k: string) => birdParam(p, k)
  return {
    length: q('beakLength'),
    depth: q('beakDepth'),
    width: q('beakWidth'),
    upper: q('beakUpper'),
    angle: q('beakAngle'),
    curve: q('beakCurve'),
    hook: q('beakHook'),
    taper: q('beakTaper'),
    tip: q('beakTip'),
    ridge: q('beakRidge'),
    lowerLength: q('beakLowerLength'),
    squeeze: q('beakSqueeze'),
  }
}

function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - (h * h * h * k) / 6
}

function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k)
}

function step2(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * t * (t * (6 * t - 15) + 10)
}

function bump(s: number, m: number): number {
  if (s >= 1) return 0
  const u = 1 - Math.pow(s, m)
  return u * u * u
}

function ellipse(u: number, v: number, a: number, b: number): number {
  const k0 = Math.hypot(u / a, v / b)
  const k1 = Math.hypot(u / (a * a), v / (b * b))
  return k1 < 1e-12 ? -Math.min(a, b) : (k0 * (k0 - 1)) / k1
}

export class BirdHead extends TableSurface {
  readonly base: string
  readonly style: BirdStyle
  /** Birds have no ears. */
  readonly earless = true
  readonly beak: Beak
  private readonly st: StyleShape
  /** The mount in the side and top outlines. */
  private readonly mt: {
    yT: number
    yB: number
    zT: number
    /** Slopes of the top, bottom and sides, and where the mount ends in the side and top views. */
    ts: number
    bs: number
    ss: number
    zRs: number
    zRt: number
    rTop: number
    rChin: number
    hw: number
    lean: number
  }
  /** Skull: dome bump and blend widths. */
  private readonly sk: { bulge: number; fz: number; fy: number; fr: number; kStop: number; kSide: number }
  cheek!: { c: [number, number, number]; h: number; rho: number; up: number; m: number }
  eyeBumps!: { brow: [number, number, number]; socket: [number, number, number]; browR: [number, number, number]; socketR: [number, number, number] }
  private outline: [number, number][] = []

  constructor(style: BirdStyle, base: string, p: HeadParams, opts: HeadOptions = {}, tables?: HeadTables) {
    super(p, opts)
    this.style = style
    this.base = base
    this.st = STYLES[style]
    this.A = p.headWidth / 2
    this.B = p.headHeight / 2
    this.C = p.headLength / 2
    const shape = beakShapeOf(p)
    const yG = p.muzzleVertical
    this.zFace = this.C * Math.sqrt(Math.max(0.05, 1 - (yG / this.B) ** 2))
    const du = shape.depth * clamp(shape.upper, 0.2, 0.9)
    const dl = shape.depth - du
    const yT = yG + du + MOUNT_MARGIN
    const yB = yG - dl - MOUNT_MARGIN
    const hh = (yT - yB) / 2
    this.sk = {
      bulge: p.foreheadBulge,
      fz: 0.7 * this.C,
      fy: 0.5 * this.B,
      fr: 0.95 * this.C,
      // A narrow blend: a wide one bulged the whole front of the skull and left a crest where the
      // mount ended.
      kStop: lerp(70, 22, p.stopSharpness) * this.st.stop,
      kSide: 50,
    }
    // The mount stands out of the face (at the mouth line's height) by the Mount slider, and always
    // a little in front of the skull's frontmost point (a bulging forehead over a low beak): the
    // front pole must be on the mount, inside the beak's base.
    const zFaceAt = this.skullFront((yT + yB) / 2)
    let zDome = 0
    for (let i = 0; i <= 40; i++) zDome = Math.max(zDome, this.skullFront(-0.9 * this.B + (1.8 * this.B * i) / 40))
    const zT = Math.max(zFaceAt + birdParam(p, 'beakMount'), zDome + 5)
    const hw = shape.width / 2 + MOUNT_MARGIN
    // The side and top lines from the front of the mount back into the skull: no steeper than the
    // tangent to the skull, and the mount ends a little behind where they meet it.
    const skullPts: [number, number][] = []
    for (let i = 0; i <= 120; i++) {
      const y = -this.B + (2 * this.B * i) / 120
      skullPts.push([this.skullFront(y), y])
    }
    const top = fitLine(zT, yT, this.st.topSlope, skullPts, (q) => q[1] - yT, (z, y) => this.dome(z, y))
    const bot = fitLine(zT, yB, this.st.botSlope, skullPts, (q) => yB - q[1], (z, y) => this.dome(z, y))
    const topPts: [number, number][] = []
    for (let i = 0; i <= 120; i++) {
      const z = (this.C * i) / 120
      topPts.push([z, this.skullHalfWidth(z)])
    }
    const sideL = fitLine(zT, hw, this.st.sideSlope, topPts, (q) => q[1] - hw, (z, x) => this.skullTop(z, x))
    this.mt = {
      yT,
      yB,
      zT,
      ts: top.slope,
      bs: bot.slope,
      ss: sideL.slope,
      zRs: Math.min(top.end, bot.end) - 12,
      zRt: sideL.end - 12,
      rTop: clamp(0.45 * hh, 8, 40),
      rChin: clamp(0.6 * hh, 10, 50),
      hw,
      // The mount's front leans back a little toward the top when the beak points down.
      lean: 0.5 * Math.tan((clamp(shape.angle, -20, 50) * Math.PI) / 180),
    }

    if (tables) {
      this.useTables(tables)
      this.computeCheek()
    } else this.writeTables()
    this.buildArcLength()

    this.beak = new Beak(shape, { z: this.zFront - MOUNT_INSET, y: yG })
    this.outline = this.traceBeakBase()

    this.placeCheek(this.cheek.c[2], p.cheekHeight)
    this.placeEyes()
    this.placeEar()
    this.placeMouth(this.zFront - 0.6 * (this.zFront - this.zFace))
    // The "lip" runs along the bottom of the beak's base (the head has no lips of its own).
    const xJoin = this.mt.hw
    this.lip = this.traceLip(yB - 2, 2, 0.35 * xJoin, xJoin)
  }

  // ------------------------------------------------------------ outlines
  /** The skull alone in the side view (negative inside): ellipse and forehead dome. */
  private dome(z: number, y: number): number {
    const k = this.sk
    return ellipse(z, y, this.C, this.B) - k.bulge * bump(Math.hypot(z - k.fz, y - k.fy) / k.fr, 2)
  }

  /** Front of the skull alone at height y (bisection). */
  private skullFront(y: number): number {
    let a = 0
    let b = this.C + Math.abs(this.sk.bulge) + 40
    for (let i = 0; i < 44; i++) {
      const m = (a + b) / 2
      if (this.dome(m, y) <= 0) a = m
      else b = m
    }
    return a
  }

  /** Side outline (z, y): negative inside. */
  private side(z: number, y: number): number {
    const s = this.mt
    const back0 = Math.max(0, s.zT - z)
    const top = (y - s.yT - back0 * s.ts) / Math.hypot(1, s.ts)
    const bottom = (s.yB - back0 * s.bs - y) / Math.hypot(1, s.bs)
    const back = s.zRs - z
    // The front bulges (a parabola across its height) so its frontmost point, the front pole, is
    // near the middle of the beak's base whatever the beak's angle.
    const hh = (s.yT - s.yB) / 2
    const u = (y - (s.yT + s.yB) / 2) / hh
    const front = z - s.zT + s.lean * hh * u + 0.45 * hh * u * u
    let mount = smax(top, front, s.rTop)
    mount = smax(mount, bottom, s.rChin)
    mount = smax(mount, back, 30)
    return smin(this.dome(z, y), mount, this.sk.kStop)
  }

  /** The skull alone in the top view (z, x >= 0): negative inside. */
  private skullTop(z: number, x: number): number {
    const n = lerp(2, this.st.nFace, step2(-0.3 * this.C, 0.3 * this.C, z))
    const C = this.C * 1.02
    return (Math.pow(Math.pow(Math.abs(z) / C, n) + Math.pow(Math.abs(x) / this.A, n), 1 / n) - 1) * Math.min(this.A, C)
  }

  /** The skull's half width at z in the top view (bisection). */
  private skullHalfWidth(z: number): number {
    if (this.skullTop(z, 0) > 0) return 0
    let a = 0
    let b = this.A + 50
    for (let i = 0; i < 40; i++) {
      const m = (a + b) / 2
      if (this.skullTop(z, m) > 0) b = m
      else a = m
    }
    return a
  }

  /** Top outline (z, x >= 0): negative inside. */
  private topView(z: number, x: number): number {
    const s = this.mt
    const skull = this.skullTop(z, x)
    const sideD = (x - s.hw - Math.max(0, s.zT - z) * s.ss) / Math.hypot(1, s.ss)
    let mount = smax(sideD, z - (s.zT + 0.5 * s.hw), Math.max(8, 0.5 * s.hw))
    mount = smax(mount, s.zRt - z, 30)
    return smin(skull, mount, this.sk.kSide)
  }

  private sideExtreme(z: number, dir: 1 | -1): number | null {
    const yHi = this.B + Math.abs(this.sk.bulge) + 60
    const yLo = -this.B - 80
    const n = 160
    let prevY = dir > 0 ? yHi : yLo
    let prevF = this.side(z, prevY)
    for (let i = 1; i <= n; i++) {
      const y = dir > 0 ? lerp(yHi, yLo, i / n) : lerp(yLo, yHi, i / n)
      const f = this.side(z, y)
      if (f <= 0 && prevF > 0) {
        let a = prevY
        let b = y
        for (let it = 0; it < 40; it++) {
          const m = (a + b) / 2
          if (this.side(z, m) > 0) a = m
          else b = m
        }
        return (a + b) / 2
      }
      prevY = y
      prevF = f
    }
    return null
  }

  private topWidth(z: number): number {
    if (this.topView(z, 0) > 0) return 0
    let a = 0
    let b = this.A * 2 + 100
    for (let it = 0; it < 44; it++) {
      const m = (a + b) / 2
      if (this.topView(z, m) > 0) b = m
      else a = m
    }
    return a
  }

  private sideEnd(dir: 1 | -1): number {
    let inZ = dir > 0 ? this.zFace - 20 : 0
    let outZ = dir > 0 ? this.mt.zT + 200 : -this.C - 200
    for (let it = 0; it < 46; it++) {
      const m = (inZ + outZ) / 2
      if (this.sideExtreme(m, 1) !== null) inZ = m
      else outZ = m
    }
    return inZ
  }

  // -------------------------------------------------------------- tables
  private writeTables(): void {
    const p = this.p
    this.zFront = this.sideEnd(1)
    this.zBack = this.sideEnd(-1)
    const rT = new Float64Array(NW * NT)
    const cyT = new Float64Array(NW)
    const gwT = new Float64Array(NW)
    const ghT = new Float64Array(NW)
    // Pole caps (as protoC): the front cap keeps the mount's front about as wide as it is high.
    const aFront = smax(0.8, this.mt.hw / Math.max(10, 0.5 * (this.mt.yT - this.mt.yB)), 0.3)
    const aBack = (1.1 * this.A) / this.B
    const fOff = Math.max(0.15 * this.C, this.zFace - CAP_FADE)
    const fOn = Math.max(fOff + 0.6 * CAP_FADE, this.zFace)
    const bOn = this.zBack + 0.45 * this.C
    const bOff = this.zBack + 0.85 * this.C
    // The front cap fades in gradually (dividing by a smooth step rather than switching a huge
    // offset off): on a wide face (Sleek) it trims the width, and a sudden switch left a crease.
    const cap = (z: number, H: number) =>
      z > 0 ? (aFront * H) / Math.max(1e-4, step2(fOff, fOn, z)) : aBack * H + CAP_OFF * step2(bOn, bOff, z)
    for (let i = 1; i < NW - 1; i++) {
      const z = this.zOfW(i / (NW - 1))
      const top = this.sideExtreme(z, 1)
      const bot = this.sideExtreme(z, -1)
      if (top === null || bot === null || top - bot < 1e-3) {
        cyT[i] = cyT[i - 1]
        gwT[i] = ghT[i] = 0.01
        continue
      }
      const H = (top - bot) / 2
      cyT[i] = (top + bot) / 2
      ghT[i] = H
      gwT[i] = Math.max(0.01, smin(this.topWidth(z), cap(z, H), 12))
    }
    for (const [i, n] of [
      [0, 1],
      [NW - 1, NW - 2],
    ]) {
      cyT[i] = cyT[n]
      gwT[i] = gwT[n]
      ghT[i] = ghT[n]
    }
    this.cyT = cyT
    this.gwT = gwT
    this.ghT = ghT
    this.computeCheek()
    for (let i = 1; i < NW - 1; i++) {
      const z = this.zOfW(i / (NW - 1))
      const gw = gwT[i]
      const gh = ghT[i]
      const n = this.exponent(z)
      // Features fade out on the mount, so its front (where the beak sits) stays clean.
      const fade = 1 - step2(this.zFront - 25 - 1.2 * this.cheek.h, this.zFront - 6, z)
      for (let j = 0; j < NT; j++) {
        const th = (Math.PI * j) / (NT - 1)
        let dx = gw * Math.sin(th)
        let dy = gh * Math.cos(th)
        const l = Math.hypot(dx, dy)
        dx /= l
        dy /= l
        const r0 = 1 / Math.pow(Math.pow(Math.abs(dx) / gw, n) + Math.pow(Math.abs(dy) / gh, n), 1 / n)
        const q: [number, number, number] = [r0 * dx, cyT[i] + r0 * dy, z]
        rT[i * NT + j] = r0 + fade * this.bumps(q)
      }
    }
    void p
    this.useTables({ zFront: this.zFront, zBack: this.zBack, rT, cyT, gwT, ghT })
  }

  private exponent(z: number): number {
    const face = lerp(2, this.st.faceExp, step2(-0.4 * this.C, 0.4 * this.C, z))
    return lerp(face, 2.6, step2(this.zFront - 40, this.zFront - 5, z))
  }

  private computeCheek(): void {
    const p = this.p
    const zc = this.zFace + lerp(-70, 20, p.cheekForward)
    const gi = clamp(Math.round(this.wOfZ(zc) * (NW - 1)), 1, NW - 2)
    const n = this.exponent(zc)
    const v = clamp((p.cheekHeight - this.cyT[gi]) / this.ghT[gi], -0.95, 0.95)
    const xSide = this.gwT[gi] * Math.pow(1 - Math.pow(Math.abs(v), n), 1 / n)
    const xc = Math.max(0.5 * xSide, Math.min(xSide, this.mt.hw + 0.4 * (xSide - this.mt.hw)))
    const h = 0.8 * p.cheekSize
    const rho = 0.5 * p.cheekSpread + 0.9 * h + 15
    this.cheek = { c: [xc, p.cheekHeight - 0.25 * h, zc], h, rho, up: CHEEK_UP * rho + 0.6 * h, m: 2 + 2 * p.cheekDefinition }

    const ex = p.eyeSpacing / 2
    const ey = p.eyeHeight
    const outside = (i: number) => {
      const nn = this.exponent(this.zOfW(i / (NW - 1)))
      return Math.pow(ex / Math.max(0.01, this.gwT[i]), nn) + Math.pow(Math.abs(ey - this.cyT[i]) / Math.max(0.01, this.ghT[i]), nn) - 1
    }
    // The frontmost slice whose cross-section holds the eye's (x, y): slice 0 is the front.
    let ez = this.zFace
    for (let i = 2; i < NW - 1; i++) {
      const f1 = outside(i)
      if (f1 > 0) continue
      const f0 = outside(i - 1)
      ez = f0 > 0 ? lerp(this.zOfW((i - 1) / (NW - 1)), this.zOfW(i / (NW - 1)), f0 / (f0 - f1)) : this.zOfW(i / (NW - 1))
      break
    }
    const es = p.eyeSize
    const eh = (es * p.eyeAspect) / 2
    this.eyeBumps = {
      brow: [ex, ey + eh + 0.12 * es, ez - 0.1 * es],
      browR: [0.8 * es, 0.42 * es, 0.62 * es],
      socket: [ex, ey, ez],
      socketR: [0.8 * es, Math.max(1.5 * eh, 0.3 * es), 0.6 * es],
    }
  }

  private bumps(q: [number, number, number]): number {
    const c = this.cheek
    const dx = Math.abs(q[0]) - c.c[0]
    const dy = ((q[1] - c.c[1]) * c.rho) / (q[1] > c.c[1] ? c.up : 0.9 * c.rho)
    const dz = (q[2] - c.c[2]) / 1.3
    const e = this.eyeBumps
    const pair = (cc: [number, number, number], r: [number, number, number]) => {
      const sy = (q[1] - cc[1]) / r[1]
      const sz = (q[2] - cc[2]) / r[2]
      return bump(Math.hypot((q[0] - cc[0]) / r[0], sy, sz), 2) + bump(Math.hypot((q[0] + cc[0]) / r[0], sy, sz), 2)
    }
    return c.h * bump(Math.hypot(dx, dy, dz) / c.rho, c.m) + this.st.brow * this.p.browRidge * pair(e.brow, e.browR) - this.p.eyeDepth * pair(e.socket, e.socketR)
  }

  // ----------------------------------------------------------- the beak
  /**
   * Where the beak meets the head, on the left half: each point of the beak's base (its outer
   * arches at the mount, top centre to the gape corner to the bottom centre) followed back along
   * the beak's axis to the head's surface, as (theta, v) with theta strictly increasing.
   */
  private traceBeakBase(): [number, number][] {
    const b = this.beak
    const ax = b.axis
    const n = 24
    const pts: Vec3[] = []
    // Upper arch from the top centre (psi = pi / 2) to the left edge (psi = 0), then the lower
    // arch from the left edge (psi = 0) to its bottom centre (psi = pi / 2).
    for (let i = 0; i <= n; i++) pts.push(b.section('upper', 0, (Math.PI / 2) * (1 - i / n)))
    for (let i = 1; i <= n; i++) pts.push(b.section('lower', 0, (Math.PI / 2) * (i / n)))
    const out: [number, number][] = []
    let deepest = 0
    for (const s of pts) {
      const at = (lam: number): Vec3 => [s[0], s[1] - lam * ax.y, s[2] - lam * ax.z]
      const inside = (lam: number) => this.field(...at(lam)) <= 0
      let lo = -90
      let hi = lo
      // March back from in front of the head until inside, then bisect.
      for (let lam = -90; lam <= BURY + 160; lam += 2) {
        if (inside(lam)) {
          hi = lam
          break
        }
        lo = lam
      }
      for (let it = 0; it < 30; it++) {
        const m = (lo + hi) / 2
        if (inside(m)) hi = m
        else lo = m
      }
      const q = this.paramOf(at(hi))
      out.push([Math.abs(q.theta), this.vOfZ(q.z)])
      deepest = Math.max(deepest, hi)
    }
    // The beak carries on into the head far enough to reach the surface everywhere around its base
    // (a wide beak meets a round head well behind its middle at the corners).
    b.bury = Math.max(BURY, deepest + MOUNT_INSET + 10)
    out[0][0] = 0
    out[out.length - 1][0] = Math.PI
    const clean: [number, number][] = []
    for (const q of out) {
      if (clean.length && q[0] - clean[clean.length - 1][0] < 1e-6) continue
      clean.push(q)
    }
    return clean
  }

  noseOutline(): [number, number][] {
    return this.outline
  }

  get cheekRadius(): number {
    return this.p.cheekSpread
  }
}
