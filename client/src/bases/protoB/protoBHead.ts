import { THETA_MOUTH, type HeadOptions, type HeadTables, type LipLine, type SurfaceParam } from '../../model/headModel'
import type { HeadParams } from '../../model/params'
import { TableSurface } from '../../model/tableSurface'
import { buildCage, NOSE_RING, type CageLayout } from './cage'
import { limitPositions, sliceTables, smoothMesh } from './subdiv'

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
  readonly base = 'protoB'
  /** Where the cage put its features (snout, nose, cheek), for the landmarks. */
  readonly cage: CageLayout
  /** Limit points of the cage's nose ring, right half, top centre to bottom centre. */
  private readonly noseRim: [number, number, number][] = []

  constructor(p: HeadParams, opts: HeadOptions = {}, tables?: HeadTables) {
    super(p, opts)
    const { mesh, layout } = buildCage(p)
    this.cage = layout
    // A cage vertex's limit point depends only on its ring of neighbours, so the cage alone
    // gives the nose rim exactly (also when the tables come from the worker).
    const lim = limitPositions(mesh)
    for (let k = 0; k <= 8; k++) this.noseRim.push([lim[(NOSE_RING + k) * 3], lim[(NOSE_RING + k) * 3 + 1], lim[(NOSE_RING + k) * 3 + 2]])
    this.A = layout.A
    this.B = layout.B
    this.C = layout.C
    this.zFace = layout.zFace
    this.useTables(tables ?? sliceTables(smoothMesh(mesh, LEVELS), NW, NT, TIP_DEPTH))
    this.buildArcLength()

    this.placeCheek(layout.cheek[2], layout.cheek[1])
    this.placeEyes()
    this.placeEar()
    this.placeMouth(layout.zSnoutTip - 0.5 * layout.snoutLength)
    // Each lip pad about as wide as half the nose (lipWidth scales it), within the snout's front.
    const xLobe = Math.min(0.55 * layout.hw, 0.9 * layout.noseW * p.lipWidth)
    const xJoin = Math.max(xLobe + 5, Math.min(layout.hw - 5, 1.7 * xLobe))
    this.lip = this.lipLine(layout.noseBottom - p.philtrumLength, p.lipCurve, xLobe, xJoin)
  }

  /**
   * The :3 lip line: one smooth curve per side through a few key points, from the mouth corner
   * forward along the side of the snout, up round the outer side of the lip pad, down under it
   * to its lowest point and up into the split under the philtrum (a clean point where the two
   * sides meet). Catmull-Rom in (z, theta), so there is no corner where the side meets the front.
   * Seen from the front: the split at height ySplit, the pad's lowest point `drop` below it at
   * xLobe, its outer side rising to xJoin.
   */
  private lipLine(ySplit: number, drop: number, xLobe: number, xJoin: number): LipLine {
    const thetaMouth = this.layout?.thetaMouth ?? THETA_MOUTH
    const at = (x: number, y: number): SurfaceParam => {
      const loc = this.frontLocate(Math.max(0.01, x), y)
      return { z: loc.z, theta: Math.abs(loc.theta) }
    }
    const join = at(xJoin, ySplit - 0.6 * drop)
    // From the pad back to the corner the line only goes down (theta grows): no bump where the
    // front turns into the side.
    const corner: SurfaceParam = { z: this.zMouthCorner, theta: Math.max(thetaMouth, join.theta + 0.1) }
    const keys: SurfaceParam[] = [
      corner,
      { z: corner.z + 0.55 * (join.z - corner.z), theta: corner.theta + 0.45 * (join.theta - corner.theta) },
      join,
      at(0.5 * (xLobe + xJoin), ySplit - 0.9 * drop),
      at(xLobe, ySplit - drop),
      at(0.45 * xLobe, ySplit - 0.7 * drop),
      { z: this.frontLocate(0.01, ySplit).z, theta: Math.PI },
    ]
    const n = keys.length - 1
    // Before the corner: straight on; past the split: straight on too, so the mirrored halves
    // meet in a clean point.
    const key = (i: number): SurfaceParam =>
      i < 0 ? { z: 2 * keys[0].z - keys[1].z, theta: 2 * keys[0].theta - keys[1].theta } : i > n ? { z: 2 * keys[n].z - keys[n - 1].z, theta: 2 * keys[n].theta - keys[n - 1].theta } : keys[i]
    const steps = 6
    const params: SurfaceParam[] = []
    const cr = (a: number, b: number, c: number, d: number, t: number) =>
      0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
    for (let i = 0; i < n; i++) {
      const [k0, k1, k2, k3] = [key(i - 1), key(i), key(i + 1), key(i + 2)]
      for (let s = 0; s < steps; s++) {
        const t = s / steps
        params.push({ z: cr(k0.z, k1.z, k2.z, k3.z, t), theta: Math.min(Math.PI, cr(k0.theta, k1.theta, k2.theta, k3.theta, t)) })
      }
    }
    params.push(keys[n])
    return { params, frontStart: 2 * steps, lobe: 4 * steps }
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
