import type { Beak, BeakPart } from '../model/beak'
import { buildBeakMesh, mandibleEnd } from '../model/beak'
import type { BeakSettings } from '../model/design'
import type { MeshArrays } from './headGeometry'

/** One coloured piece of the beak in the 3D view. */
export interface BeakPiece {
  mesh: MeshArrays
  color: string
  part: BeakPart
  /** The tip band (a toucan's black tip) rather than the mandible's own colour. */
  tip: boolean
}

/**
 * The beak in the 3D view: each half in its colour, with the tip band in its own colour, and the
 * lower half opened by `open` degrees about the hinge.
 */
export function buildBeakPieces(beak: Beak, settings: BeakSettings, open = 0): BeakPiece[] {
  const out: BeakPiece[] = []
  for (const part of ['upper', 'lower'] as const) {
    const color = part === 'upper' ? settings.upper : settings.lower
    // The tip band reaches the same share of the beak's length back from each half's end.
    const cut = settings.tipLength > 0 ? mandibleEnd(beak, part) - settings.tipLength : null
    const { mesh, along } = buildBeakMesh(beak, part, part === 'lower' ? open : 0, 64, 56, cut === null ? [] : [cut])
    if (cut === null || cut <= 0) {
      out.push({ mesh, color: cut === null ? color : settings.tip, part, tip: cut !== null })
      continue
    }
    // Split the triangles at the band's edge (a ring), sharing the vertices.
    const body: number[] = []
    const band: number[] = []
    const idx = mesh.indices
    for (let i = 0; i < idx.length; i += 3) {
      const t = (along[idx[i]] + along[idx[i + 1]] + along[idx[i + 2]]) / 3
      ;(t > cut ? band : body).push(idx[i], idx[i + 1], idx[i + 2])
    }
    out.push({ mesh: { ...mesh, indices: new Uint32Array(body) }, color, part, tip: false })
    out.push({ mesh: { ...mesh, indices: new Uint32Array(band) }, color: settings.tip, part, tip: true })
  }
  return out
}
