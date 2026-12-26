import type { HeadOptions, HeadTables } from '../../model/headModel'
import type { HeadParams } from '../../model/params'
import { TableSurface } from '../../model/tableSurface'
import { buildCage, type CageLayout } from './cage'
import { sliceTables, smoothMesh } from './subdiv'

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

export class ProtoBHead extends TableSurface {
  readonly base = 'protoB'
  /** Where the cage put its features (snout, nose, cheek), for the landmarks. */
  readonly cage: CageLayout

  constructor(p: HeadParams, opts: HeadOptions = {}, tables?: HeadTables) {
    super(p, opts)
    const { mesh, layout } = buildCage(p)
    this.cage = layout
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

  noseOutline(): [number, number][] {
    const l = this.cage
    return this.noseOutlineAround(l.noseY, l.noseW, l.noseH, this.p.noseShape)
  }
}
