import type { HeadOptions, HeadTables } from '../../model/headModel'
import type { HeadParams } from '../../model/params'
import type { ShellEdge } from '../../model/headBase'
import { EYES_BELOW_OPENING, TEMPLATE_EYE, TEMPLATE_RADII, headSdf, hoodSdf } from '../../model/mannequin'
import type { Vec3 } from '../../geometry/vec'
import { own, type QuadCage } from '../protoB/cage'
import { smoothMesh, type QuadMesh } from '../protoB/subdiv'
import { ToonyHead, toonyCage } from '../toony/toonyHead'

// A mask head: the base is a shell over the face (and, on some, the crown) that is worn against
// the face, and the back of the head is a fabric hood. The head stays one closed surface for the
// fur: in front of the shell's edge it is the cage head's surface (the shell), behind the edge it
// is drawn in to the wearer's head (the hood, a little outside the head), with a smooth band
// between the two. The foam and the print stop at the edge (`shellEdge`); the fur covers both.
//
// The wearer does not hang from the top of the foam as in a helmet: their eyes sit behind the
// eye openings, and the face rests a padding's width behind the inside of the shell.

/** Width (mm) of the band behind the shell's edge over which the surface eases in to the hood. */
const BAND = 46
/** Where the wearer's face is in front of the middle of their head, template mm (the brow). */
const FACE_FRONT = 90
/** Heights (template mm from the middle of the head) of the edge's top and jaw ends. */
const EDGE_TOP = 85
const EDGE_JAW = -85

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t))
  return c * c * (3 - 2 * c)
}

/** Where a mask's wearer sits: the middle of their head, its half-sizes, and its scale over the template head. */
export interface MaskSeat {
  center: Vec3
  radii: Vec3
  k: number
}

/**
 * The wearer's place behind a mask, from the parameters and the cage alone (so the worker that
 * builds the tables and the page that reads them agree): level with the eye openings, and as far
 * forward as the face goes with `facePad` between it and the inside of the shell.
 */
export function maskSeat(p: HeadParams, cage: QuadCage): MaskSeat {
  const W = p.wearerCircumference / 3.5452
  const radii: Vec3 = [W / 2, (1.45 * W) / 2, (1.25 * W) / 2]
  const k = radii[0] / TEMPLATE_RADII[0]
  const cy = p.eyeHeight - EYES_BELOW_OPENING - TEMPLATE_EYE[1] * k
  const pad = own(p, 'facePad', 12) + p.foamThickness
  // Points of the smooth surface in front of the face: the front of the cage, as wide and as
  // tall as the face (a coarse copy is plenty).
  const V = smoothMesh(cage.mesh, 2).v
  const front: number[] = []
  const zMin = 0.3 * cage.layout.zFace
  for (let i = 0; i < V.length; i += 3) {
    const ly = (V[i + 1] - cy) / k
    if (V[i + 2] < zMin || V[i] < -1e-6 || Math.abs(V[i]) / k > 78 || ly < -112 || ly > 92) continue
    front.push(V[i] / k, ly, V[i + 2])
  }
  // The gap from the face to the shell's outside, over the points ahead of the head's middle.
  const room = (cz: number) => {
    let g = Infinity
    for (let i = 0; i < front.length; i += 3) {
      const lz = (front[i + 2] - cz) / k
      if (lz < 0.45 * Math.hypot(front[i], front[i + 1], lz)) continue
      g = Math.min(g, headSdf(front[i], front[i + 1], lz) * k)
    }
    return g
  }
  // Moving forward from the back of the cage (the face well behind those points), the first
  // place where only `pad` is left (the gap is not monotone further on: a face pushed through
  // the shell has room again in the snout).
  let lo = -cage.layout.C
  let hi = lo
  while (hi < cage.layout.zFace && room(hi) > pad) {
    lo = hi
    hi += 3
  }
  for (let it = 0; it < 12; it++) {
    const mid = (lo + hi) / 2
    if (room(mid) > pad) lo = mid
    else hi = mid
  }
  return { center: [0, cy + p.wearerOffsetY, lo + p.wearerOffsetZ], radii, k }
}

/**
 * The shell's edge seen from the side, in the wearer's template frame: how far forward (z) it is
 * at a height (y), and its slope there. It runs from the top of the head down past the ear to
 * the jaw; everything behind it is hood.
 */
function edgeAt(p: HeadParams, k: number, ly: number): { z: number; dz: number } {
  const top = FACE_FRONT - own(p, 'shellTop', 40) / k
  const side = FACE_FRONT - own(p, 'shellSide', 85) / k
  const jaw = FACE_FRONT - own(p, 'shellJaw', 110) / k
  const [end, span] = ly >= 0 ? [top, EDGE_TOP] : [jaw, EDGE_JAW]
  const t = Math.min(1, Math.max(0, ly / span))
  return { z: side + (end - side) * smooth(t), dz: ((end - side) * 6 * t * (1 - t)) / span }
}

/** How far (mm) a point is behind the shell's edge; negative in front of it (on the shell). */
function behindEdge(p: HeadParams, seat: MaskSeat, x: Vec3): number {
  const ly = (x[1] - seat.center[1]) / seat.k
  const e = edgeAt(p, seat.k, ly)
  return ((e.z - (x[2] - seat.center[2]) / seat.k) * seat.k) / Math.hypot(1, e.dz)
}

/** The point of the hood on the ray from the middle of the wearer's head through `x` (head frame). */
function hoodPoint(seat: MaskSeat, ease: number, x: number, y: number, z: number): Vec3 {
  const { center: c, k } = seat
  const lx = (x - c[0]) / k
  const ly = (y - c[1]) / k
  const lz = (z - c[2]) / k
  const r = Math.hypot(lx, ly, lz) || 1
  const g = ease / k
  let lo = 40
  let hi = 190
  for (let it = 0; it < 14; it++) {
    const mid = (lo + hi) / 2
    if (hoodSdf((lx / r) * mid, (ly / r) * mid, (lz / r) * mid) < g) lo = mid
    else hi = mid
  }
  const t = ((lo + hi) / 2) * k
  return [c[0] + (lx / r) * t, c[1] + (ly / r) * t, c[2] + (lz / r) * t]
}

/** Draws the dense mesh in to the hood behind the shell's edge (in place). */
export function hoodMorph(fine: QuadMesh, p: HeadParams, seat: MaskSeat): void {
  const V = fine.v
  const ease = own(p, 'hoodEase', 8)
  for (let i = 0; i < V.length; i += 3) {
    const s = behindEdge(p, seat, [V[i], V[i + 1], V[i + 2]])
    if (s <= 0) continue
    const w = smooth(s / BAND)
    const h = hoodPoint(seat, ease, V[i], V[i + 1], V[i + 2])
    V[i] += w * (h[0] - V[i])
    V[i + 1] += w * (h[1] - V[i + 1])
    V[i + 2] += w * (h[2] - V[i + 2])
  }
}

export class MaskHead extends ToonyHead {
  readonly base: string
  private readonly seat: MaskSeat

  constructor(id: string, p: HeadParams, opts: HeadOptions = {}, tables?: HeadTables) {
    let seat: MaskSeat | null = null
    super(
      p,
      opts,
      tables,
      (q) => {
        const cage = toonyCage(q)
        seat = maskSeat(q, cage)
        return cage
      },
      (fine) => hoodMorph(fine, p, seat!),
    )
    this.base = id
    this.seat = seat!
  }

  /** The wearer behind the mask: eyes at the openings, face a padding behind the shell. */
  wearerHead(): { center: Vec3; radii: Vec3 } {
    return { center: this.seat.center, radii: this.seat.radii }
  }

  /** The shell stops where the hood begins. */
  get shellEdge(): ShellEdge {
    return { behind: (x) => behindEdge(this.p, this.seat, x), band: BAND }
  }
}
