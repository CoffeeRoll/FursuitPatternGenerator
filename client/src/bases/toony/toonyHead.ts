import { THETA_MOUTH, type HeadOptions, type HeadTables, type SurfaceParam } from '../../model/headModel'
import type { HeadParams } from '../../model/params'
import { TableSurface } from '../../model/tableSurface'
import type { Vec3 } from '../../geometry/vec'
import { ProtoBHead } from '../protoB/protoBHead'
import { buildCage, own, type QuadCage } from '../protoB/cage'
import type { QuadMesh } from '../protoB/subdiv'

// The Toony head: the cage head's surface (protoB), with the seam landmarks placed as the
// profile head (protoC) places them.

export class ToonyHead extends ProtoBHead {
  readonly base: string = 'toony'

  constructor(p: HeadParams, opts: HeadOptions = {}, tables?: HeadTables, cage: (p: HeadParams) => QuadCage = toonyCage, finish?: (fine: QuadMesh) => void) {
    super(p, opts, tables, cage, finish)
  }

  /** The stop, mouth corner and seam corner as on any table base (the profile head's rule). */
  protected placeMouth(zHigh: number): void {
    TableSurface.prototype['placeMouth'].call(this, zHigh)
  }

  /** The mouth corner stays where placeMouth put it, at the usual angle. */
  protected cornerTheta0(_join: SurfaceParam, _pj: Vec3): number {
    return this.layout?.thetaMouth ?? THETA_MOUTH
  }
}

const smooth = (e0: number, e1: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)))
  return t * t * (3 - 2 * t)
}

/**
 * The cage head's cage with the Toony head's own morphs: Crown width widens (or narrows) the
 * skull above the eyes, evenly on both sides, fading out towards the snout.
 */
export function toonyCage(p: HeadParams): QuadCage {
  const cage = buildCage(p)
  const { v } = cage.mesh
  const { B, zFace } = cage.layout
  const crown = own(p, 'upperHeadWidth', 1) - 1
  if (crown !== 0) {
    for (let i = 0; i < v.length; i += 3) {
      const w = smooth(-0.25 * B, 0.55 * B, v[i + 1]) * (1 - smooth(zFace - 40, zFace + 10, v[i + 2]))
      v[i] *= 1 + crown * w
    }
  }
  return cage
}
