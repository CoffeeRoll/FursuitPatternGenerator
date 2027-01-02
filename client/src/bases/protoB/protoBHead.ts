import { THETA_MOUTH, type HeadOptions, type HeadTables, type LipLine, type SurfaceParam } from '../../model/headModel'
import type { HeadParams } from '../../model/params'
import { TableSurface } from '../../model/tableSurface'
import type { Vec3 } from '../../geometry/vec'
import { buildCage, NOSE_RING, type CageLayout, type QuadCage } from './cage'
import { limitPositions, sliceTables, smoothMesh, type QuadMesh } from './subdiv'

// The cage head: a control cage (cage.ts) moved by the sliders, its Catmull-Clark limit surface
// sliced into the scaffold's tables (subdiv.ts). The tables are the surface: `field` reads them
// (TableSurface's default), so the generic locators and the tables always agree.

/** Table size; must match TableSurface's (useTables throws otherwise). */
const NW = 220
const NT = 121
/** Catmull-Clark steps before the limit push: 4 gives mesh edges of about 1 to 4 mm. */
const LEVELS = 4
/** Depth (mm) within which the cuts near the two poles follow a rounded tip (see sliceTables). */
const TIP_DEPTH = 3
/** Where the mouth corner sits along the snout (0 = its root at zFace, 1 = the nose tip). */
const MOUTH_ALONG = 0.4

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x))

export class ProtoBHead extends TableSurface {
  readonly base: string = 'protoB'
  /** Where the cage put its features (snout, nose, cheek), for the landmarks. */
  readonly cage: CageLayout
  /** Limit points of the cage's nose ring, right half, top centre to bottom centre. */
  private readonly noseRim: [number, number, number][] = []

  /**
   * `cage` builds the control cage. `finish` may reshape the dense mesh on the smooth surface
   * before it is sliced into the tables (a mask head draws its back in to the wearer's head); it
   * only runs when the tables are not given, so it must depend on the parameters alone.
   */
  constructor(
    p: HeadParams,
    opts: HeadOptions = {},
    tables?: HeadTables,
    cage: (p: HeadParams) => QuadCage = buildCage,
    finish?: (fine: QuadMesh) => void,
  ) {
    super(p, opts)
    const { mesh, layout } = cage(p)
    this.cage = layout
    // A cage vertex's limit point depends only on its ring of neighbours, so the cage alone
    // gives the nose rim exactly (also when the tables come from the worker).
    const lim = limitPositions(mesh)
    for (let k = 0; k <= 8; k++) this.noseRim.push([lim[(NOSE_RING + k) * 3], lim[(NOSE_RING + k) * 3 + 1], lim[(NOSE_RING + k) * 3 + 2]])
    this.A = layout.A
    this.B = layout.B
    this.C = layout.C
    this.zFace = layout.zFace
    if (tables) this.useTables(tables)
    else {
      const fine = smoothMesh(mesh, LEVELS)
      finish?.(fine)
      this.useTables(sliceTables(fine, NW, NT, TIP_DEPTH))
    }
    this.buildArcLength()

    this.placeCheek(layout.cheek[2], layout.cheek[1])
    // Eyes on the surface (generic). Tried in review leg 1: finding them on a skull ellipsoid
    // (cage.eyeGuess) cut the snout-slider eye moves (muzzleVertical 41 -> 9 mm) but doubled
    // the head-width and cheek ones; see NOTES.md.
    this.placeEyes()
    this.placeEar()
    this.placeMouth(layout.zSnoutTip - 0.5 * layout.snoutLength)
    // Each lip pad about as wide as half the nose (lipWidth scales it), within the snout's front.
    const xLobe = Math.min(0.55 * layout.hw, 0.9 * layout.noseW * p.lipWidth)
    const xJoin = Math.max(xLobe + 5, Math.min(layout.hw - 5, 1.7 * xLobe))
    // The philtrum starts at the nose outline's apex: the lowest point of the outline as drawn
    // (its bottom end lies on the surface a little under the rim's bottom limit point; from the
    // limit point the split sat inside the drawn nose at philtrum 0, review leg 2).
    let yApex = Math.min(layout.noseBottom, this.noseRim[8][1])
    for (const [t, v] of this.noseOutline()) yApex = Math.min(yApex, this.evalUV(t, v)[1])
    this.lip = this.lipLine(yApex - p.philtrumLength, p.lipCurve, xLobe, xJoin)
  }

  /**
   * The :3 lip line: one smooth curve per side through a few key points, from the mouth corner
   * forward along the side of the snout, up round the outer side of the lip pad, down under it
   * to its lowest point and up into the split under the philtrum (a clean point where the two
   * sides meet). Catmull-Rom in (z, theta), so there is no corner where the side meets the front.
   * Seen from the front: the split at height ySplit, the pad's lowest point `drop` below it at
   * xLobe, its outer side rising to xJoin.
   */
  protected lipLine(ySplit: number, drop: number, xLobe: number, xJoin: number): LipLine {
    const at = (x: number, y: number): SurfaceParam => {
      const loc = this.frontLocate(Math.max(0.01, x), y)
      return { z: loc.z, theta: Math.abs(loc.theta) }
    }
    const join = at(xJoin, ySplit - 0.6 * drop)
    // From the pad back to the corner the line descends gently (theta grows a little): the
    // outer end of each lobe runs back along the snout into the mouth corner, no peak and no
    // steep drop. The mouth corner's angle follows (the seams and panels read it from layout).
    // The corner sits at the join's height (LIP_SIDE_DROP lower) on the snout's side: found by
    // height, not by angle, as the slice centre behind a short snout lies lower (on a tall
    // face an equal angle put the corner far down the face).
    const pj = this.point(join.z, join.theta)
    const thCorner = this.cornerTheta0(join, pj)
    const thetaMouth = Math.min(this.layout?.thetaMouth ?? THETA_MOUTH, thCorner)
    this.layout = { ...this.layout, thetaMouth }
    const corner: SurfaceParam = { z: this.zMouthCorner, theta: thetaMouth }
    const pc = this.point(corner.z, corner.theta)
    const mid = this.paramOf([pc[0] + 0.55 * (pj[0] - pc[0]), pc[1] + 0.55 * (pj[1] - pc[1]), pc[2] + 0.55 * (pj[2] - pc[2])])
    const keys: SurfaceParam[] = [
      corner,
      { z: mid.z, theta: Math.abs(mid.theta) },
      join,
      at(0.5 * (xLobe + xJoin), ySplit - 0.9 * drop),
      at(xLobe, ySplit - drop),
      at(0.45 * xLobe, ySplit - 0.7 * drop),
      { z: this.frontLocate(0.01, ySplit).z, theta: Math.PI },
    ]
    // The curve runs through the keys' surface points in space (centripetal Catmull-Rom, so no
    // overshoot between unevenly spaced keys), and each sample goes back onto the surface. In
    // (z, theta) the snout's flat front squeezes many heights into a few slices, and a curve
    // drawn there wobbles when seen from the front.
    const n = keys.length - 1
    const P = keys.map((k) => this.point(k.z, k.theta))
    const ext = (a: Vec3, b: Vec3): Vec3 => [2 * a[0] - b[0], 2 * a[1] - b[1], 2 * a[2] - b[2]]
    // Before the corner: straight on; past the split: its mirror image (the halves meet in a
    // clean point).
    const pt = (i: number): Vec3 => (i < 0 ? ext(P[0], P[1]) : i > n ? [-P[n - 1][0], P[n - 1][1], P[n - 1][2]] : P[i])
    const steps = 6
    const params: SurfaceParam[] = []
    for (let i = 0; i < n; i++) {
      const seg = catmullRom(pt(i - 1), pt(i), pt(i + 1), pt(i + 2), steps)
      for (const q of seg) {
        const s = this.paramOf(q)
        params.push({ z: s.z, theta: Math.min(Math.PI, Math.abs(s.theta)) })
      }
    }
    params.push(keys[n])
    return { params, frontStart: 2 * steps, lobe: 4 * steps }
  }

  /**
   * The mouth corner's angle on the snout's side, level with the join of the lip pad (pj); may
   * move the mouth corner (and the seam corner) forward along the snout to find the side there.
   */
  protected cornerTheta0(join: SurfaceParam, pj: Vec3): number {
    // On a short or tall snout the side at that depth can be the cheek's (far out): the corner
    // then moves forward along the snout until it is on the snout's side, and only if that
    // fails falls back to a fixed angle below the join.
    // The search starts a fixed share forward (CORNER_FORWARD), not at the mouth depth itself:
    // there the side was the snout's on some settings and the cheek's on others, so the cheek
    // and head sliders flipped the corner between depths (8-11 mm moves, review leg 2).
    let thCorner = join.theta + 0.18
    const z0 = this.zMouthCorner
    for (const t of [CORNER_FORWARD, 0.6, 0.8]) {
      const z = z0 + t * (join.z - z0)
      const th = this.cornerTheta(z, pj[1] - LIP_SIDE_DROP)
      const qc = this.point(z, th)
      if (Math.abs(qc[0]) <= 1.1 * this.cage.hw && Math.abs(qc[1] - pj[1]) <= 10) {
        thCorner = th
        this.zMouthCorner = z
        this.zSeamCorner = Math.min(this.zSeamCorner, z)
        break
      }
    }
    return thCorner
  }

  /**
   * The angle at depth z where the slice's near side first comes down to height y, scanning
   * from the top (the slice can bulge at the cheeks, so y is not monotone round it; the first
   * crossing is the one on the snout's side). THETA_MOUTH if it never does.
   */
  protected cornerTheta(z: number, y: number): number {
    const n = 48
    let prev = 0.05
    for (let i = 1; i <= n; i++) {
      const th = 0.05 + ((THETA_MOUTH - 0.05) * i) / n
      if (this.point(z, th)[1] <= y) {
        let lo = prev
        let hi = th
        for (let k = 0; k < 20; k++) {
          const mid = 0.5 * (lo + hi)
          if (this.point(z, mid)[1] > y) lo = mid
          else hi = mid
        }
        return 0.5 * (lo + hi)
      }
      prev = th
    }
    return THETA_MOUTH
  }

  /**
   * The mouth corner rides on the snout: a fixed share of the way along it (the mouth corner
   * offset slider moves it), so the cheeks and the skull sliders leave it where it is. The
   * seam corner and the stop as on any table base.
   */
  protected placeMouth(zHigh: number): void {
    const p = this.p
    const c = this.cage
    this.zStop = this.findStop()
    const zLow = this.zBack + 0.35 * (this.zFront - this.zBack)
    zHigh = Math.max(zLow, zHigh)
    this.zMouthCorner = clamp(c.zFace + MOUTH_ALONG * c.snoutLength + p.mouthCornerOffset, zLow, zHigh)
    const zSeam = clamp(this.eye.param.z + 0.04 * this.C, zLow, this.zStop - 12)
    this.zSeamCorner = Math.min(clamp(zSeam + p.mouthCornerOffset, zLow, this.zStop - 12), this.zMouthCorner)
  }

  /**
   * The nose: the limit curve of the cage's nose ring (a rounded triangle on the snout's top
   * front edge), through its 9 limit points on the left half, Catmull-Rom between them.
   */
  noseOutline(): [number, number][] {
    const key = this.noseRim.map((q, k): [number, number] => {
      const s = this.paramOf(q)
      return [k === 0 ? 0 : k === 8 ? Math.PI : Math.abs(s.theta), this.vOfZ(s.z)]
    })
    // Mirrored neighbours beyond both ends keep the curve's tangent across the centre line.
    const at = (i: number): [number, number] => (i < 0 ? [-key[-i][0], key[-i][1]] : i > 8 ? [2 * Math.PI - key[16 - i][0], key[16 - i][1]] : key[i])
    const out: [number, number][] = []
    const steps = 6
    for (let i = 0; i < 8; i++) {
      const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)]
      for (let s = 0; s < steps; s++) {
        const t = s / steps
        const t2 = t * t
        const t3 = t2 * t
        const c = (a: number, b: number, d: number, e: number) => 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t2 + (3 * b - a - 3 * d + e) * t3)
        out.push([c(p0[0], p1[0], p2[0], p3[0]), c(p0[1], p1[1], p2[1], p3[1])])
      }
    }
    out.push(key[8])
    const clean: [number, number][] = []
    for (const q of out) if (!clean.length || q[0] - clean[clean.length - 1][0] > 1e-6) clean.push(q)
    return clean
  }
}

/** How far (mm) the lip line drops from the outer end of a lobe back to the mouth corner. */
const LIP_SIDE_DROP = 1.5
/** Share of the way from the mouth depth to the join where the corner search starts. */
const CORNER_FORWARD = 0.4

/** Centripetal Catmull-Rom from p1 to p2 (p2 excluded), `steps` points. */
function catmullRom(p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, steps: number): Vec3[] {
  const knot = (a: Vec3, b: Vec3) => Math.max(1e-6, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])))
  const t1 = knot(p0, p1)
  const t2 = t1 + knot(p1, p2)
  const t3 = t2 + knot(p2, p3)
  const lerp = (a: Vec3, b: Vec3, ta: number, tb: number, t: number): Vec3 => {
    const u = (t - ta) / (tb - ta)
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u]
  }
  const out: Vec3[] = []
  for (let s = 0; s < steps; s++) {
    const t = t1 + ((t2 - t1) * s) / steps
    const a1 = lerp(p0, p1, 0, t1, t)
    const a2 = lerp(p1, p2, t1, t2, t)
    const a3 = lerp(p2, p3, t2, t3, t)
    const b1 = lerp(a1, a2, 0, t2, t)
    const b2 = lerp(a2, a3, t1, t3, t)
    out.push(lerp(b1, b2, t1, t2, t))
  }
  return out
}
