import type { HeadOptions, HeadTables, LipLine } from '../../model/headModel'
import type { HeadParams } from '../../model/params'
import { TableSurface, type Field } from '../../model/tableSurface'
import { clamp, lerp } from '../../geometry/vec'

// "Soft clay": a toony head sculpted as one signed-distance volume. A domed skull, a soft snout
// (its lower front is the chin), a rounded-triangle nose on the snout's top front edge, two
// plump upper lip pads (the :3) and two cheeks, joined by smooth unions whose curvature is
// continuous (a cubic smooth minimum, C2) and whose blend widths grow with the parts they join.
// Cheeks are volumes that inflate from a seed inside the face: their size, depth and blend all
// grow together with Fullness, so they swell gently from nothing and their rim stays soft.
//
// The face is anchored: the front of the skull stays at FACE_Z, so the skull grows backwards
// with Length and the snout, nose and eyes keep their place when the skull is resized.

/** z of the front of the skull on the centre line (the face plane), mm. */
export const FACE_Z = 128

/** The face shell: radius, width and height factors, centre height, rim blend (mm). */
const FACE_SHELL = { r: 250, sx: 1.25, sy: 1.3, y: 20, k: 150 }

/** Length factor of the skull ellipsoid before the face shell cuts its front. */
const SKULL_STRETCH = 1.5
/** How much the snout root widens into the face (share of the snout's width and height). */
const SNOUT_FLARE = 0.55

/** The base's own sliders (see index.ts), read from the params by name. */
export function own(p: HeadParams, key: string, fallback: number): number {
  const v = (p as unknown as Record<string, number | undefined>)[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback
}

/** Smooth union with continuous curvature (cubic polynomial smooth minimum), blending over k mm. */
export function smin3(a: number, b: number, k: number): number {
  if (k <= 1e-6) return Math.min(a, b)
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - (h * h * h * k) / 6
}

/** Smooth intersection with continuous curvature (the mirror of smin3). */
export function smax3(a: number, b: number, k: number): number {
  return -smin3(-a, -b, k)
}

/** C2 step from 0 to 1 over [0, 1] (smootherstep), clamped. */
function step5(t: number): number {
  const u = clamp(t, 0, 1)
  return u * u * u * (u * (u * 6 - 15) + 10)
}

/** Approximate signed distance to an ellipsoid with radii a, b, c at the origin. */
function ellipsoid(x: number, y: number, z: number, a: number, b: number, c: number): number {
  const k0 = Math.hypot(x / a, y / b, z / c)
  const k1 = Math.hypot(x / (a * a), y / (b * b), z / (c * c))
  return k1 < 1e-12 ? -Math.min(a, b, c) : (k0 * (k0 - 1)) / k1
}

type V3 = [number, number, number]
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const norm = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1
  return [a[0] / l, a[1] / l, a[2] / l]
}

/** Smooth max(0, e) over a width w (C-infinity; w / 2 at e = 0, ~w^2 / 4|e| well below). */
const softPlus = (e: number, w: number) => 0.5 * (e + Math.sqrt(e * e + w * w))

/** A cheek: an ellipsoid in a frame on the face (n out of the face, t1 forward, t2 up). */
interface Cheek {
  seed: V3
  n: V3
  t1: V3
  t2: V3
  rn: number
  r1: number
  r2: number
  k: number
  /** Bounding radius around the seed, for skipping the cheek far away. */
  bound: number
  /**
   * Guard over the nose and lip pads: in front of zG0..zG1 and inside |x| < xG0..xG1 the
   * cheek's blend width fades to 0 (C2), so a full cheek cannot swell the nose, the pads or
   * the centre line (whose top and bottom set the slice centres the nose outline is read in).
   */
  xG0: number
  xG1: number
  zG0: number
  zG1: number
  yG0: number
  yG1: number
}

export class ProtoAHead extends TableSurface {
  readonly base = 'protoA'
  /** Skull ellipsoid centre z and half length (before the face cuts it), lower (jowl) width factor. */
  private readonly zc: number
  private readonly CL: number
  private readonly jowl: number
  private readonly dome: { y: number; z: number; rx: number; ry: number; rz: number; k: number } | null
  /** Snout: centre height, half sizes at the root, length, tip, exponent, taper, recede. */
  private readonly sn: { y: number; hw: number; hh: number; zSc: number; hl: number; zTip: number; zRoot: number; n: number; taper: number; flare: number; zF0: number; recede: number; kStop: number; bound: number }
  private readonly nose: { y: number; z: number; w: number; h: number; d: number; tri: number; k: number }
  private readonly pad: { x: number; y: number; z: number; rx: number; ry: number; rz: number; k: number; kPair: number }
  private readonly cheekL: Cheek | null
  private readonly cheekR: Cheek | null
  readonly noseY: number
  readonly zTip: number

  constructor(p: HeadParams, opts: HeadOptions = {}, tables?: HeadTables) {
    super(p, opts)
    this.A = p.headWidth / 2
    this.B = p.headHeight / 2
    this.C = p.headLength / 2
    this.CL = SKULL_STRETCH * this.C
    this.zc = FACE_Z - 2 * this.C + this.CL
    this.jowl = p.lowerHeadWidth
    const yM = p.muzzleVertical
    this.zFace = FACE_Z - (yM - FACE_SHELL.y) ** 2 / (2 * FACE_SHELL.r * FACE_SHELL.sy)

    // Forehead dome: an inflating volume high on the forehead, between the ears and above the eyes.
    const domeH = Math.max(0, p.foreheadBulge)
    if (domeH > 0.01) {
      const D = 0.32 * this.B
      const rn = D + domeH
      this.dome = { y: 0.6 * this.B, z: FACE_Z - 0.75 * this.C, rx: 1.5 * rn, ry: rn, rz: 1.3 * rn, k: 1.2 * domeH + 4 }
    } else this.dome = null

    // Snout: a soft box (superellipsoid) from deep in the face to the tip; its lower front
    // recedes into a small chin, its top line descends towards the tip when it tapers.
    const hw = p.muzzleWidth / 2
    const hh = p.muzzleHeight / 2
    const zTip = FACE_Z - 8 + p.muzzleLength
    const zRoot = FACE_Z - 60 - 0.5 * hh
    const n = 2 + 1.1 * clamp(p.muzzleBoxiness, 0, 1)
    const kStop = lerp(2.0, 0.45, clamp(p.stopSharpness, 0, 1)) * hh
    // The root flares (sideways and downwards) like a cone into the face, so the snout reads as a
    // soft, full muzzle flowing into the cheeks rather than a tube stuck on a flat face.
    const flare = SNOUT_FLARE
    this.sn = { y: yM, hw, hh, zSc: (zTip + zRoot) / 2, hl: (zTip - zRoot) / 2, zTip, zRoot, n, taper: p.muzzleTaper, flare, zF0: FACE_Z - 30, recede: clamp(p.chinRecede, 0, 1), kStop, bound: Math.hypot(hw * (1 + flare), hh * (1 + flare), (zTip - zRoot) / 2) + kStop }
    this.zTip = zTip
    const tipTau = p.muzzleTaper
    const secTip = this.snoutSection(zTip)
    const yTopTip = secTip.c + secTip.hh

    // Nose: a rounded triangle (wide top, narrower rounded apex) sitting on the snout's top
    // front edge, its top a little above the bridge, its front the frontmost point of the head.
    const nw = p.noseWidth / 2
    const nh = p.noseHeight / 2
    const nd = 0.55 * (nw + nh)
    const noseY = yTopTip + 0.12 * nh - nh
    const noseFront = zTip + 3 + 0.15 * hw * tipTau + p.noseProtrusion
    this.nose = { y: noseY, z: noseFront - nd, w: nw, h: nh, d: nd, tri: clamp(p.noseShape, 0, 1), k: 0.35 * nh + 2 }
    this.noseY = noseY

    // Upper lip pads: two plump lobes under the philtrum, meeting on the centre line.
    const ySplit = noseY - nh - p.philtrumLength
    const yLow = ySplit - p.lipCurve
    const hwTip = hw * tipTau
    const rp = clamp(0.5 * p.noseWidth * p.lipWidth, 10, 0.55 * hwTip)
    const ryP = 0.7 * rp + 0.35 * p.lipCurve
    const yP = yLow + 0.75 * ryP
    const rzP = 0.75 * rp
    const zP = this.snoutFrontZ(yP) - rzP + (0.1 + 0.3 * clamp(p.lipPuff, 0, 1)) * rp
    this.pad = { x: 0.78 * rp, y: yP, z: zP, rx: rp, ry: ryP, rz: rzP, k: 0.85 * rp, kPair: 0.45 * rp }

    // Cheeks: seeds inside the face, beside the snout root and under the eyes.
    this.cheekL = this.makeCheek(1)
    this.cheekR = this.makeCheek(-1)

    if (tables) this.useTables(tables)
    else this.marchTables(noseFront + 60, FACE_Z - 2 * this.C - 80, noseY, this.B + 160)
    this.buildArcLength()

    const c = this.cheekL
    const peak: V3 = c ? [c.seed[0] + c.n[0] * c.rn, c.seed[1] + c.n[1] * c.rn, c.seed[2] + c.n[2] * c.rn] : [this.A, p.cheekHeight, FACE_Z - 60]
    this.placeCheek(clamp(peak[2], this.zBack + 5, this.zFront - 5), peak[1])
    const noCheeks: Field = (x, y, z) => this.headField(x, y, z)
    this.placeEyes(noCheeks)
    this.placeEar()
    this.placeMouthA(p)
    const xLobe = this.pad.x
    const xJoin = Math.min(this.pad.x + 0.9 * rp, hwTip - 4)
    this.lip = this.levelSideRun(this.traceLip(ySplit, p.lipCurve, xLobe, Math.max(xLobe + 4, xJoin), noCheeks))
  }

  /**
   * The lip's side run (from the end of the :3 back to the mouth corner) at a steady height,
   * descending gently, instead of straight in (z, theta): on short snouts the mouth corner is on
   * the face, where a fixed theta lies far up the cheek and the straight run zig-zags.
   */
  private levelSideRun(lip: LipLine): LipLine {
    const join = lip.params[lip.frontStart]
    const yJoin = this.point(join.z, join.theta)[1]
    const side = lip.params.slice(0, lip.frontStart).map((q) => {
      const yT = yJoin - Math.min(12, 0.1 * Math.max(0, join.z - q.z))
      let lo = 0.05
      let hi = Math.PI - 0.05
      for (let i = 0; i < 40; i++) {
        const m = (lo + hi) / 2
        if (this.point(q.z, m)[1] > yT) lo = m
        else hi = m
      }
      return { z: q.z, theta: (lo + hi) / 2 }
    })
    return { ...lip, params: [...side, ...lip.params.slice(lip.frontStart)] }
  }

  /**
   * Snout cross-section at z: centre height, half width and half height. Towards the tip it
   * scales by Taper and its top line descends; towards the face it flares (sideways and mostly
   * downwards) into the face and cheeks. Both profiles are C2 (smootherstep).
   */
  private snoutSection(z: number): { c: number; hw: number; hh: number } {
    const s = this.sn
    const tau = 1 + (s.taper - 1) * step5((z - s.zRoot) / (s.zTip - s.zRoot))
    const f = s.flare * (1 - step5((z - s.zF0) / Math.max(20, s.zTip - s.zF0)))
    const top = s.y + s.hh * (tau - 0.55 * (1 - tau)) + 0.2 * f * s.hh
    const bot = s.y - s.hh * (tau + 0.55 * (1 - tau)) - 1.1 * f * s.hh
    return { c: (top + bot) / 2, hw: s.hw * tau * (1 + 0.9 * f), hh: (top - bot) / 2 }
  }

  /** z of the snout's front surface at height y on the centre line (bisection on the snout alone). */
  private snoutFrontZ(y: number): number {
    let lo = this.sn.zRoot
    let hi = this.sn.zTip + 40
    if (this.snout(0, y, lo) > 0) return this.sn.zTip
    for (let i = 0; i < 40; i++) {
      const m = (lo + hi) / 2
      if (this.snout(0, y, m) > 0) hi = m
      else lo = m
    }
    return lo
  }

  private makeCheek(side: 1 | -1): Cheek | null {
    const p = this.p
    const h = Math.max(0, p.cheekSize)
    if (h < 0.01) return null
    const s = p.cheekSpread
    // The seed sits under the face, beside the snout (Forward = 1) or out towards the side of
    // the head (0), on the face's outward normal tilted outwards.
    const fwd = clamp(p.cheekForward, 0, 1)
    const def = clamp(p.cheekDefinition, 0, 1)
    const D = 0.35 * s
    const rn = D + h
    let r1 = 1.1 * rn
    let r2 = 0.9 * rn
    // A wide blend (a cubic smooth minimum's fillet is k / 6 deep): the cheek's front flows into
    // the snout side without a crease; Definition only tightens it.
    const k = h * lerp(2.4, 0.9, def)
    // Seeded on the head without cheeks (so beside the snout's flared root), just outside it.
    const head: Field = (a, b, c) => this.headField(a, b, c)
    const xs = this.snoutSection(FACE_Z).hw + 0.2 * s + (1 - fwd) * 0.3 * this.A
    const frame = (yIn: number, dx: number) => {
      const x = Math.min(xs + dx, 0.92 * this.A * this.jowlAt(yIn))
      const z = this.faceZ(x, yIn, head)
      const g = this.faceNormal(x, yIn, z, head)
      const nn = norm([g[0] + 0.15 + 0.4 * (1 - fwd), g[1] - 0.05, g[2]])
      const n: V3 = [side * nn[0], nn[1], nn[2]]
      const t1 = norm([n[2], 0, -n[0]])
      const t1f: V3 = t1[2] < 0 ? [-t1[0], -t1[1], -t1[2]] : t1
      const t2 = norm([n[1] * t1f[2] - n[2] * t1f[1], n[2] * t1f[0] - n[0] * t1f[2], n[0] * t1f[1] - n[1] * t1f[0]])
      const t2u: V3 = t2[1] < 0 ? [-t2[0], -t2[1], -t2[2]] : t2
      const seed: V3 = [side * x - n[0] * D, yIn - n[1] * D, z - n[2] * D]
      return { n, t1: t1f, t2: t2u, seed }
    }
    // Ellipsoid support along world axis i (0 x, 1 y, 2 z) plus the blend's bulge.
    const reach = (f: ReturnType<typeof frame>, i: number) => Math.hypot(r1 * f.t1[i], r2 * f.t2[i], rn * f.n[i]) + k / 6
    // Eye cap: the cheek's top stays below the eye opening, so the eyes and their flat beds never
    // see it (else the eyes moved by up to 30 mm at full cheeks). Past the cap (soft), half the
    // excess moves the seed down and half shrinks the upward radius: Fullness still grows the
    // cheek out and down, and Height still moves its lower edge (no dead zone).
    let y = p.cheekHeight
    let f = frame(y, 0)
    const yCap = p.eyeHeight - 0.22 * p.eyeSize - 8
    const eTop = softPlus(f.seed[1] + reach(f, 1) + k / 6 - yCap, 6)
    if (eTop > 0.01) {
      const t2y = Math.max(0.5, f.t2[1])
      const r2Cut = Math.min((0.5 * eTop) / t2y, r2 - 0.45 * rn)
      r2 -= r2Cut
      y -= eTop - r2Cut * t2y
      f = frame(y, 0)
    }
    // Nose cap (short snouts): the cheek's front (support in +z plus its blend bulge) stays
    // behind the nose's rim, so the nose stays a cap on the front (frontmost point, clean
    // outline): the seed moves back just enough. Tried instead (leg 4): shrinking the forward
    // radius and sliding the seed outwards, which keeps the height growing, but the cheek's
    // rounder front then stood apart from the snout in the slices just behind the nose (folds).
    // Review fix: also behind the backs of the lip pads, so the :3 and the nose stand clear of
    // the cheeks at every Fullness (before, a full cheek reached the pads and swallowed them).
    const g = this.guard()
    const limit = Math.min(this.nose.z + 0.1 * this.nose.d - 4, g.zG0)
    const over = f.seed[2] + reach(f, 2) - limit
    if (over > 0) f.seed[2] -= over
    return { seed: f.seed, n: f.n, t1: f.t1, t2: f.t2, rn, r1, r2, k, bound: Math.max(rn, r1, r2) + k, ...g }
  }

  /** The cheek guard zone (see `Cheek.xG0`): the nose and the pads, with a soft margin. */
  private guard(): { xG0: number; xG1: number; zG0: number; zG1: number; yG0: number; yG1: number } {
    const pd = this.pad
    const n = this.nose
    const xG0 = Math.max(pd.x + pd.rx, n.w * (1 + 0.42 * n.tri)) + 2
    const zG0 = Math.min(pd.z - pd.rz, n.z - 0.3 * n.d)
    // Only above the pads' lower edge: under the chin the cheeks may blend (a crease formed
    // where a fading blend met the chin).
    const yG1 = pd.y - pd.ry + 4
    return { xG0, xG1: xG0 + 36, zG0, zG1: zG0 + 30, yG0: yG1 - 26, yG1 }
  }

  /** Blend width of a cheek at (x, z): full outside the guard zone, 0 inside it (C2). */
  private cheekK(c: Cheek, x: number, y: number, z: number): number {
    const inX = 1 - step5((Math.abs(x) - c.xG0) / (c.xG1 - c.xG0))
    const inZ = step5((z - c.zG0) / (c.zG1 - c.zG0))
    const inY = step5((y - c.yG0) / (c.yG1 - c.yG0))
    return c.k * (1 - inX * inY * inZ)
  }

  /** z of the face (skull) surface seen from the front at (x, y): march back, then bisect. */
  private faceZ(x: number, y: number, f: Field = (a, b, c) => this.face(a, b, c)): number {
    let hi = FACE_Z + 200
    let lo = hi
    const zEnd = FACE_Z - 2 * this.C
    while (lo > zEnd && f(x, y, lo) > 0) {
      hi = lo
      lo -= 4
    }
    if (lo <= zEnd) return FACE_Z - this.C
    for (let i = 0; i < 30; i++) {
      const m = (lo + hi) / 2
      if (f(x, y, m) > 0) hi = m
      else lo = m
    }
    return lo
  }

  private faceNormal(x: number, y: number, z: number, f: Field = (a, b, c) => this.face(a, b, c)): V3 {
    const e = 0.5
    return norm([f(x + e, y, z) - f(x - e, y, z), f(x, y + e, z) - f(x, y - e, z), f(x, y, z + e) - f(x, y, z - e)])
  }

  private jowlAt(y: number): number {
    return 1 + (this.jowl - 1) * step5(-y / (0.7 * this.B))
  }

  /**
   * The skull and face: a long ellipsoid whose front is cut by a broad, gently curved face
   * shell (smooth intersection), so the face is a big flat-enough area for big eyes with a soft
   * rounded rim; the forehead dome is added on top.
   */
  private skull(x: number, y: number, z: number): number {
    const w = this.jowlAt(y)
    const d1 = ellipsoid(x / w, y, z - this.zc, this.A, this.B, this.CL) * Math.min(1, w)
    const f = FACE_SHELL
    const d2 = ellipsoid(x, y - f.y, z - (FACE_Z - f.r), f.r * f.sx, f.r * f.sy, f.r)
    let d = smax3(d1, d2, f.k)
    const dm = this.dome
    if (dm) d = smin3(d, ellipsoid(x, y - dm.y, z - dm.z, dm.rx, dm.ry, dm.rz), dm.k)
    return d
  }

  /** The skull and face alone (no snout, nose, lips or cheeks): the cheeks are seeded on it. */
  private face(x: number, y: number, z: number): number {
    return this.skull(x, y, z)
  }

  private snout(x: number, y: number, z: number): number {
    const s = this.sn
    const sec = this.snoutSection(z)
    const hw = sec.hw
    const hh = sec.hh
    const Y = (y - sec.c) / hh
    // The lower front recedes into the chin.
    const back = s.recede * (0.35 * s.hh + 0.12 * (s.zTip - s.zRoot)) * step5(0.5 - 0.6 * Y)
    const X = Math.abs(x) / hw
    const Z = Math.abs(z + back - s.zSc) / s.hl
    const q = Math.pow(Math.pow(X, s.n) + Math.pow(Math.abs(Y), s.n) + Math.pow(Z, s.n), 1 / s.n)
    return ((q - 1) * Math.min(hw, hh, s.hl)) / (1 + s.recede * 0.6 + 0.8 * s.flare)
  }

  private noseField(x: number, y: number, z: number): number {
    const n = this.nose
    const t = (y - n.y) / n.h
    const g = 1 + 0.42 * n.tri * ((t * Math.SQRT2) / Math.sqrt(1 + t * t))
    return ellipsoid(x / g, y - n.y, z - n.z, n.w, n.h, n.d) * Math.min(1, 1 - 0.42 * n.tri)
  }

  private pads(x: number, y: number, z: number): number {
    const d = this.pad
    const l = ellipsoid(x - d.x, y - d.y, z - d.z, d.rx, d.ry, d.rz)
    const r = ellipsoid(x + d.x, y - d.y, z - d.z, d.rx, d.ry, d.rz)
    return smin3(l, r, d.kPair)
  }

  /** The head without its cheeks: the part the eyes, nose outline and lip line are found on. */
  headField(x: number, y: number, z: number): number {
    const s = this.sn
    let d = this.skull(x, y, z)
    const ds = Math.hypot(x, y - s.y, z - s.zSc) - s.bound
    if (ds < d + s.kStop) d = smin3(d, this.snout(x, y, z), s.kStop)
    const pd = this.pad
    const bp = Math.hypot(Math.abs(x) - pd.x, y - pd.y, z - pd.z) - Math.max(pd.rx, pd.ry, pd.rz) - pd.k
    if (bp < d + pd.k) d = smin3(d, this.pads(x, y, z), pd.k)
    const n = this.nose
    const bn = Math.hypot(x, y - n.y, z - n.z) - 1.5 * Math.max(n.w, n.h, n.d) - n.k
    if (bn < d + n.k) d = smin3(d, this.noseField(x, y, z), n.k)
    return d
  }

  private cheekField(c: Cheek, x: number, y: number, z: number): number {
    const q = sub([x, y, z], c.seed)
    return ellipsoid(dot(q, c.t1), dot(q, c.t2), dot(q, c.n), c.r1, c.r2, c.rn)
  }

  field(x: number, y: number, z: number): number {
    let d = this.headField(x, y, z)
    for (const c of [this.cheekL, this.cheekR]) {
      if (!c) continue
      const b = Math.hypot(x - c.seed[0], y - c.seed[1], z - c.seed[2]) - c.bound
      if (b < d + c.k) d = smin3(d, this.cheekField(c, x, y, z), this.cheekK(c, x, y, z))
    }
    return d
  }

  /**
   * The stop, then the mouth corner: on the side of the snout, back from the tip by a share of
   * the snout's visible length (not found by walking on the surface, so that cheek sliders do
   * not move it); the mouth corner slider moves it along the snout.
   */
  private placeMouthA(p: HeadParams): void {
    this.zStop = this.findStop()
    const zLow = Math.max(this.zBack + 0.35 * (this.zFront - this.zBack), Math.min(FACE_Z - 10, this.zTip - 30))
    const zHigh = this.zTip - 8
    const visible = this.zTip - FACE_Z + 45
    this.zMouthCorner = clamp(this.zTip - 0.55 * visible + p.mouthCornerOffset, zLow, zHigh)
    const zSeam = clamp(this.eye.param.z + 0.04 * this.C, zLow, this.zStop - 12)
    this.zSeamCorner = Math.min(clamp(zSeam + p.mouthCornerOffset, zLow, this.zStop - 12), this.zMouthCorner)
  }

  /**
   * The nose outline (left half, theta 0 at the top to pi at the bottom): points on the nose's
   * own silhouette (the rounded triangle, a little inside its rim), each located on the head
   * without cheeks and pulled towards the nose centre until it lands on the nose itself and not
   * on the snout or a lip pad around it.
   */
  noseOutline(): [number, number][] {
    const n = this.nose
    const head: Field = (x, y, z) => this.headField(x, y, z)
    const zMin = n.z - 0.15 * n.d
    const z0 = this.zFront + 40
    const N = 48
    const pts: [number, number][] = []
    for (let i = 0; i <= N; i++) {
      const phi = (Math.PI * i) / N
      const t = Math.cos(phi)
      const g = 1 + 0.42 * n.tri * ((t * Math.SQRT2) / Math.sqrt(1 + t * t))
      // March straight back on the head without cheeks; a miss (off the silhouette) counts as
      // off the nose too (frontLocate's fallback for a miss lands near the front pole).
      let f = 0.92
      let loc = this.frontLocate(0.01, n.y, head)
      for (let k = 0; k < 14; k++) {
        const x = Math.max(0.01, f * n.w * g * Math.sin(phi))
        const y = n.y + f * n.h * t
        const hit = this.march(head, x, y, z0, 0, 0, -1, z0 - this.zBack + 40)
        if (hit !== null && z0 - hit >= zMin) {
          // Parameters of the hit on the head before the flat eye beds: paramOf would first
          // undo the bed, which moves nose points that fall inside a big bed's footprint
          // (snout raised to eye height, a very wide nose under big eyes).
          const bed = this.bed
          this.bed = null
          loc = this.paramOf([x, y, z0 - hit])
          this.bed = bed
          break
        }
        f *= 0.9
      }
      const theta = i === 0 ? 0 : i === N ? Math.PI : Math.abs(loc.theta)
      pts.push([theta, this.vOfZ(loc.z)])
    }
    pts.sort((u, w) => u[0] - w[0])
    const clean: [number, number][] = []
    for (const q of pts) if (!clean.length || q[0] - clean[clean.length - 1][0] > 1e-6) clean.push(q)
    return clean
  }
}
