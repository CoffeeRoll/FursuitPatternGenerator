import type { HeadOptions, HeadTables } from '../../model/headModel'
import type { HeadParams } from '../../model/params'
import { TableSurface } from '../../model/tableSurface'
import { clamp, lerp } from '../../geometry/vec'

// The "profiles" toony head: drawn directly in slice form, without ray-marching.
//
// 1. Side outline (the head seen from the side, in z and y) and top outline (seen from above,
//    in z and x): each a small 2D shape (a domed skull, a snout with a rounded front, merged by a
//    C2 smooth union). Per slice z they give the top and bottom line and the half width.
// 2. Cross-section: in each slice a superellipse around the slice centre, its exponent going
//    smoothly from the round skull (2) to the softer box of the snout.
// 3. Features (cheeks, brow, eye sockets) are smooth bumps added to the slice radii, with a compact C2 falloff
//    whose width grows with their height.
// The radii are written straight into the slice tables, so every slice is star-shaped by
// construction, the front pole is the one frontmost point, and the build is fast.

/** Slices and rays of the tables (as in TableSurface; useTables checks the sizes). */
const NW = 220
const NT = 121

/** Cross-section exponent of the face (front half of the skull). */
const FACE_EXP = 2.5
/** Vertical reach of the cheek above its centre, relative to its radius. */
const CHEEK_UP = 0.45
/** Snout length at muzzleLength 0, in snout heights (in front of the skull at the snout's top). */
const MIN_SNOUT = 0.3
/** Forward lean (mm per mm, going down) of the face below the forehead's front, over a low snout. */
const WALL_LEAN = 0.3
/** How far behind the forehead's frontmost point the face's lean starts (mm). */
const WALL_SET = 8

/** Length (mm) over which the front pole's width cap fades out behind the face. */
const CAP_FADE = 70
/** Added to a pole cap where it is off (far above any width). */
const CAP_OFF = 1e4

/** C2 smooth minimum (cubic): blends a and b over about k. */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - (h * h * h * k) / 6
}

/** C2 smooth maximum. */
function smax(a: number, b: number, k: number): number {
  return -smin(-a, -b, k)
}

/** C2 step from 0 at e0 to 1 at e1 (smootherstep). */
function step2(e0: number, e1: number, x: number): number {
  const t = clamp((x - e0) / (e1 - e0), 0, 1)
  return t * t * t * (t * (6 * t - 15) + 10)
}

/** Compact C2 bump: 1 at s = 0, 0 for s >= 1, flatter-topped as m grows (m >= 2). */
function bump(s: number, m: number): number {
  if (s >= 1) return 0
  const u = 1 - Math.pow(s, m)
  return u * u * u
}

/** Approximate signed distance to a 2D ellipse with radii a (first axis) and b. */
function ellipse(u: number, v: number, a: number, b: number): number {
  const k0 = Math.hypot(u / a, v / b)
  const k1 = Math.hypot(u / (a * a), v / (b * b))
  return k1 < 1e-12 ? -Math.min(a, b) : (k0 * (k0 - 1)) / k1
}

export class ProfileHead extends TableSurface {
  readonly base = 'protoC'
  /** Snout in the side and top outlines. */
  private readonly sn: { yT: number; yB: number; zR: number; zT: number; slope: number; rTop: number; rChin: number; hwR: number; hwT: number }
  /** Skull: dome bump (forehead) and blend widths. */
  private readonly sk: { bulge: number; fz: number; fy: number; fr: number; kStop: number; kSide: number; nFace: number; zF: number; yF: number; yLow: number }
  /** Cheek bump: centre (left side), height, radius, falloff exponent. */
  cheek!: { c: [number, number, number]; h: number; rho: number; up: number; m: number }
  /** Brow and eye-socket bumps (right side; mirrored): centres and radii. */
  eyeBumps!: { brow: [number, number, number]; socket: [number, number, number]; browR: [number, number, number]; socketR: [number, number, number] }
  /** Front pole height (the nose). */
  yPole = 0
  /** Widest nose the snout's tip has room for (the Nose width slider's maximum). */
  noseRoom = 0
  noseY = 0
  /** Nose width used for the outline: the slider, softly kept within the snout's tip. */
  noseW = 0

  constructor(p: HeadParams, opts: HeadOptions = {}, tables?: HeadTables) {
    super(p, opts)
    this.A = p.headWidth / 2
    this.B = p.headHeight / 2
    this.C = p.headLength / 2
    const yMuz = p.muzzleVertical
    this.zFace = this.C * Math.sqrt(Math.max(0.05, 1 - (yMuz / this.B) ** 2))

    const hh = p.muzzleHeight / 2
    const hwR = p.muzzleWidth / 2
    const hwT = hwR * p.muzzleTaper
    const yT = yMuz + hh
    const yB = yMuz - hh
    // The snout reaches out of the face by its length, counted from a minimum snout: at length 0
    // the snout still stands MIN_SNOUT snout heights in front of the skull's front at the snout's
    // top line, so the nose stays in front of the eye areas (no dead zone: linear in the length).
    this.sk = {
      bulge: p.foreheadBulge,
      fz: 0.72 * this.C,
      fy: 0.55 * this.B,
      fr: 0.95 * this.C,
      // The stop's blend shrinks a little on short snouts (they stand out by MIN_SNOUT anyway); it
      // stays wide enough to fill the pocket under the forehead's front, so the top line has no jump.
      kStop: lerp(130, 50, p.stopSharpness) * clamp((p.muzzleLength + 85) / 120, 0.7, 1),
      kSide: 95,
      nFace: 3,
      zF: 0,
      yF: 0,
      yLow: yT - 0.5 * hh,
    }
    ;[this.sk.zF, this.sk.yF] = this.domeFront()
    const zDomeTop = this.C * Math.sqrt(Math.max(0.05, 1 - (yT / this.B) ** 2))
    // Over a low snout the face leans forward from the forehead's front down to the snout (no
    // pocket under the forehead), so the snout is counted from that face where it is further out.
    const zWall = this.sk.zF - WALL_SET + WALL_LEAN * (this.sk.yF - yT)
    const zT = smax(Math.max(this.zFace, zDomeTop), zWall, 10) + MIN_SNOUT * p.muzzleHeight + p.muzzleLength
    const zR = this.zFace - 1.2 * hh
    // The front pole sits on the rounded top-front edge, about 0.4 nose heights below the top
    // line, so that the nose outline's top edge is the top of the snout from the front.
    const rTop = clamp(0.45 * p.noseHeight, 8, 0.8 * hh)
    const rChin = lerp(0.6, 1.2, p.chinRecede) * hh
    // The nose stays within the snout's tip (a nose wider than the tip put the front pole outside
    // the nose outline). Letting a wide nose widen the tip instead was tried: on short snouts
    // (rabbit) the wide outline then wraps off the tip's front and the pole falls outside it. So
    // the slider spans the room the tip gives, evenly: 20 mm at its minimum, 1.5 x the tip's half
    // width at its maximum (a cap in mm left most of the range dead on narrow snouts), and never
    // more than about 90 mm (a nose that wide wraps off the front of a wide, short snout).
    this.noseRoom = smin(1.5 * hwT, 90, 20)
    this.noseW = 20 + ((p.noseWidth - 20) * (this.noseRoom - 20)) / 100
    this.sn = { yT, yB, zR, zT, slope: lerp(0.15, 0.4, p.chinRecede), rTop, rChin, hwR, hwT }

    if (tables) {
      this.useTables(tables)
      this.placeNose()
      this.computeCheek()
    } else this.writeTables()
    this.buildArcLength()

    this.placeCheek(this.cheek.c[2], p.cheekHeight)
    this.placeEyes()
    this.placeEar()
    this.placeMouth(zT - 0.45 * (zT - this.zFace))
    const xLobe = 0.2 * p.muzzleWidth * p.lipWidth
    const xJoin = Math.max(xLobe + 5, Math.min(hwR - 5, 2 * xLobe))
    this.lip = this.traceLip(this.noseY - p.noseHeight / 2 - p.philtrumLength, p.lipCurve, xLobe, xJoin)
  }

  // ------------------------------------------------------------ outlines
  /** Side outline (z, y): negative inside. */
  private side(z: number, y: number): number {
    const s = this.sn
    const k = this.sk
    // The face below the forehead's front: a wedge leaning forward going down to just under the
    // snout's top line (inside the skull wherever the skull already reaches further forward).
    let wall = (z - k.zF + WALL_SET - WALL_LEAN * (k.yF - y)) / Math.hypot(1, WALL_LEAN)
    wall = smax(wall, y - k.yF - 0.15 * this.B, 15)
    wall = smax(wall, k.yLow - y, 15)
    wall = smax(wall, 0.5 * this.C - z, 15)
    const dome = smin(this.dome(z, y), wall, WALL_SET)
    const top = (y - s.yT - Math.max(0, s.zT - z) * 0.18) / Math.hypot(1, 0.18)
    const bottom = s.yB - y
    const back = s.zR - z
    const front = (z - s.zT + (s.yT - y) * s.slope) / Math.hypot(1, s.slope)
    let snout = smax(top, front, s.rTop)
    snout = smax(snout, bottom, s.rChin)
    snout = smax(snout, back, 20)
    return smin(dome, snout, k.kStop)
  }

  /** The skull seen from the side: an ellipse with the forehead bump (negative inside). */
  private dome(z: number, y: number): number {
    const k = this.sk
    return ellipse(z, y, this.C, this.B) - k.bulge * bump(Math.hypot(z - k.fz, y - k.fy) / k.fr, 2)
  }

  /** The skull's frontmost point (z, y) in the side outline (scan, bisection, parabola). */
  private domeFront(): [number, number] {
    const n = 80
    const y0 = -0.9 * this.B
    const dy = (1.8 * this.B) / n
    const zs: number[] = []
    for (let i = 0; i <= n; i++) {
      const y = y0 + i * dy
      let a = 0
      let b = this.C + Math.abs(this.sk.bulge) + 20
      for (let k = 0; k < 40; k++) {
        const m = (a + b) / 2
        if (this.dome(m, y) <= 0) a = m
        else b = m
      }
      zs.push(a)
    }
    let i = 1
    for (let j = 1; j < n; j++) if (zs[j] > zs[i]) i = j
    const [za, zb, zc] = [zs[i - 1], zs[i], zs[i + 1]]
    const den = za - 2 * zb + zc
    const t = den < -1e-9 ? clamp((0.5 * (za - zc)) / den, -0.5, 0.5) : 0
    return [zb - 0.25 * (za - zc) * t, y0 + (i + t) * dy]
  }

  /** Top outline (z, x >= 0): negative inside. */
  private topView(z: number, x: number, zFront: number): number {
    const s = this.sn
    // Squarer in front (a broad face), round behind; the exponent changes smoothly (C2) around z = 0.
    const n = lerp(2, this.sk.nFace, step2(-0.3 * this.C, 0.3 * this.C, z))
    const C = this.C * 1.02
    const skull = (Math.pow(Math.pow(Math.abs(z) / C, n) + Math.pow(x / this.A, n), 1 / n) - 1) * Math.min(this.A, C)
    const t = clamp((z - s.zR) / Math.max(1, s.zT - s.zR), 0, 1)
    const hw = lerp(s.hwR, s.hwT, t)
    const sideD = x - hw
    const front = z - (zFront + 0.6 * s.hwT)
    // A fixed front corner: the width near the tip is set by the nose cap (W = smin(topWidth, aFront H)),
    // so a tip-roundness slider here moved nothing; it was dropped.
    let snout = smax(sideD, front, Math.max(8, 0.5 * s.hwT))
    snout = smax(snout, s.zR - z, 20)
    return smin(skull, snout, this.sk.kSide)
  }

  /** Highest (dir 1) or lowest (dir -1) y inside the side outline at z, or null. */
  private sideExtreme(z: number, dir: 1 | -1): number | null {
    const yHi = this.B + this.sk.bulge + 60
    const yLo = -this.B - 60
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

  /** Half width of the top outline at z. */
  private topWidth(z: number, zFront: number): number {
    if (this.topView(z, 0, zFront) > 0) return 0
    let a = 0
    let b = this.A * 2 + 100
    for (let it = 0; it < 44; it++) {
      const m = (a + b) / 2
      if (this.topView(z, m, zFront) > 0) b = m
      else a = m
    }
    return a
  }

  /** Frontmost (dir 1) or backmost (dir -1) z of the side outline. */
  private sideEnd(dir: 1 | -1): number {
    let inZ = dir > 0 ? this.zFace - 20 : 0
    let outZ = dir > 0 ? this.sn.zT + 200 : -this.C - 200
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
    const zF = this.zFront
    this.placeNose()

    const rT = new Float64Array(NW * NT)
    const cyT = new Float64Array(NW)
    const gwT = new Float64Array(NW)
    const ghT = new Float64Array(NW)
    // Each pole closes with a cap: the half width is at most a fixed ratio of the slice's half
    // height, so both poles are smooth caps whatever the outlines do. The front cap is never
    // narrower than 0.9 x its height (a narrow nose does not pinch the tip). Each cap fades out (C2)
    // away from its pole, so neither narrows the skull: a switch between the two caps at z = 0 made
    // a step ring around the head when the front one reached the skull (a narrow or tall nose).
    // The cap's width ratio follows the nose's (a wide flat nose on a wide flat tip), measured
    // against a blend of the nose's and the snout's height so that it changes evenly with Nose
    // height (1 / height alone made big steps at short noses and none at tall ones), floored softly.
    const aFront = smax(0.9, (0.9 * this.noseW) / (0.5 * p.noseHeight + 0.2 * p.muzzleHeight), 0.3)
    const aBack = (1.1 * this.A) / this.B
    const fOff = Math.max(0.15 * this.C, this.zFace - CAP_FADE)
    const fOn = Math.max(fOff + 0.6 * CAP_FADE, this.zFace)
    const bOn = this.zBack + 0.45 * this.C
    const bOff = this.zBack + 0.85 * this.C
    const cap = (z: number, H: number) =>
      z > 0 ? aFront * H + CAP_OFF * (1 - step2(fOff, fOn, z)) : aBack * H + CAP_OFF * step2(bOn, bOff, z)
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
      const W = Math.max(0.01, smin(this.topWidth(z, zF), cap(z, H), 12))
      cyT[i] = (top + bot) / 2
      ghT[i] = H
      gwT[i] = W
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
      // Features fade out behind the nose, so the front pole and the nose cap stay clean; the fade
      // is longer for a fuller cheek, so it never cuts a steep front into the cheek.
      const fade = 1 - step2(this.zFront - 1.2 * p.noseHeight - 1.2 * this.cheek.h, this.zFront - 0.3 * p.noseHeight, z)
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
    this.useTables({ zFront: this.zFront, zBack: this.zBack, rT, cyT, gwT, ghT })
  }

  /** Front pole height and the nose outline's centre height (from the side outline). */
  private placeNose(): void {
    const p = this.p
    const topF = this.sideExtreme(this.zFront - 0.05, 1)
    const botF = this.sideExtreme(this.zFront - 0.05, -1)
    this.yPole = topF !== null && botF !== null ? (topF + botF) / 2 : this.sn.yT - this.sn.rTop
    // The nose's top edge stays just under the snout's top line a little behind the tip.
    const topNear = this.sideExtreme(this.zFront - 0.6 * p.noseHeight, 1) ?? this.sn.yT
    this.noseY = Math.min(this.yPole - 0.1 * p.noseHeight, topNear - 2 - 0.5 * p.noseHeight)
  }

  /** Cross-section exponent at z: 2 (round) on the skull, a softer box on the snout. */
  private exponent(z: number): number {
    // Round (2) at the back, a squarer face in front (broad, flat enough for big eyes, full jowls),
    // then the snout's own box.
    const face = lerp(2, FACE_EXP, step2(-0.4 * this.C, 0.4 * this.C, z))
    return lerp(face, 2 + 0.9 * this.p.muzzleBoxiness, step2(this.zFace - 30, this.zFace + 20, z))
  }

  /** Cheek bump: centre on the side of the base shape (from the slice guides), size, falloff. */
  private computeCheek(): void {
    const p = this.p
    const zc = this.zFace + lerp(-60, 30, p.cheekForward)
    const gi = clamp(Math.round(this.wOfZ(zc) * (NW - 1)), 1, NW - 2)
    const n = this.exponent(zc)
    const v = clamp((p.cheekHeight - this.cyT[gi]) / this.ghT[gi], -0.95, 0.95)
    const xSide = this.gwT[gi] * Math.pow(1 - Math.pow(Math.abs(v), n), 1 / n)
    const xc = Math.max(0.5 * xSide, Math.min(xSide, this.sn.hwR + 0.35 * (xSide - this.sn.hwR)))
    const h = 0.8 * p.cheekSize
    const rho = 0.5 * p.cheekSpread + 0.9 * h + 15
    // Above its centre the cheek reaches less far (it stays under the eyes), but that reach grows
    // with the height too, and the centre settles a little as it fills, so the upper flank stays
    // soft (slope about 1.3 at most) on a chubby cheek.
    this.cheek = { c: [xc, p.cheekHeight - 0.25 * h, zc], h, rho, up: CHEEK_UP * rho + 0.6 * h, m: 2 + 2 * p.cheekDefinition }

    // Brow ridge and eye socket (as on classic): bumps around where the eye meets the bare shape,
    // the frontmost slice whose cross-section holds the eye's (x, y).
    const ex = p.eyeSpacing / 2
    const ey = p.eyeHeight
    const outside = (i: number) => {
      const n = this.exponent(this.zOfW(i / (NW - 1)))
      return Math.pow(ex / Math.max(0.01, this.gwT[i]), n) + Math.pow(Math.abs(ey - this.cyT[i]) / Math.max(0.01, this.ghT[i]), n) - 1
    }
    let ez = this.zFace
    for (let i = NW - 3; i >= 1; i--) {
      const f0 = outside(i)
      if (f0 > 0) continue
      const f1 = outside(i + 1)
      ez = lerp(this.zOfW(i / (NW - 1)), this.zOfW((i + 1) / (NW - 1)), f0 / (f0 - f1))
      break
    }
    const es = p.eyeSize
    const eh = (es * p.eyeAspect) / 2
    this.eyeBumps = {
      brow: [ex, ey + eh + 0.14 * es, ez - 0.12 * es],
      browR: [0.78 * es, 0.4 * es, 0.6 * es],
      socket: [ex, ey, ez],
      socketR: [0.8 * es, Math.max(1.5 * eh, 0.3 * es), 0.6 * es],
    }
  }

  /** Radial bumps (mm) at a point of the base shape. */
  private bumps(q: [number, number, number]): number {
    const c = this.cheek
    const dx = Math.abs(q[0]) - c.c[0]
    // Shorter above the centre than below: the cheek stays under the eyes.
    const dy = ((q[1] - c.c[1]) * c.rho) / (q[1] > c.c[1] ? c.up : 0.9 * c.rho)
    const dz = (q[2] - c.c[2]) / 1.3
    const e = this.eyeBumps
    // A mirrored pair (a sum, so smooth across the middle where the two overlap).
    const pair = (c: [number, number, number], r: [number, number, number]) => {
      const sy = (q[1] - c[1]) / r[1]
      const sz = (q[2] - c[2]) / r[2]
      return bump(Math.hypot((q[0] - c[0]) / r[0], sy, sz), 2) + bump(Math.hypot((q[0] + c[0]) / r[0], sy, sz), 2)
    }
    return c.h * bump(Math.hypot(dx, dy, dz) / c.rho, c.m) + this.p.browRidge * pair(e.brow, e.browR) - this.p.eyeDepth * pair(e.socket, e.socketR)
  }

  noseOutline(): [number, number][] {
    const p = this.p
    return this.noseOutlineAround(this.noseY, this.noseW / 2, p.noseHeight / 2, p.noseShape)
  }
}
