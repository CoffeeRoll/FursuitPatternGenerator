import type { HeadOptions, HeadTables } from '../../model/headModel'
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
    const xLobe = 0.6 * layout.noseW * p.lipWidth
    const xJoin = Math.max(xLobe + 5, Math.min(layout.hw - 5, 2 * xLobe))
    this.lip = this.traceLip(layout.noseBottom - p.philtrumLength, p.lipCurve, xLobe, xJoin)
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
