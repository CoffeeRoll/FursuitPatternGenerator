import type { HeadOptions, HeadTables } from '../../model/headModel'
import type { HeadParams } from '../../model/params'
import { TableSurface } from '../../model/tableSurface'
import { clamp, lerp } from '../../geometry/vec'

// The stand-in head: a template for a base built on TableSurface, not a design. The volume is
// an ellipsoid skull, a rounded-box snout, two round cheeks and an oval nose, merged by a smooth
// union. TableSurface ray-marches it into slice tables and does the rest.

/** Signed distance (approximate) to an ellipsoid with radii rx, ry, rz at the origin. */
function ellipsoid(x: number, y: number, z: number, rx: number, ry: number, rz: number): number {
  const k0 = Math.hypot(x / rx, y / ry, z / rz)
  const k1 = Math.hypot(x / (rx * rx), y / (ry * ry), z / (rz * rz))
  return k1 < 1e-12 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1
}

/** Signed distance to a box with half sizes bx, by, bz at the origin, its edges rounded by r. */
function roundBox(x: number, y: number, z: number, bx: number, by: number, bz: number, r: number): number {
  const qx = Math.abs(x) - bx + r
  const qy = Math.abs(y) - by + r
  const qz = Math.abs(z) - bz + r
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r
}

/** Smooth union of two distances, blending over about k mm. */
function smin(a: number, b: number, k: number): number {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - (h * h * k) / 4
}

/**
 * The stub's own slider for the blend between the parts (see `ownKey` in the base module), in mm
 * (scale to fit scales it with the head, as it should). Params from outside the base (without
 * it) get its default.
 */
function blendOf(p: HeadParams): number {
  return (p as unknown as Record<string, number | undefined>).blend ?? BLEND_DEFAULT
}

/** The default of the stub's `blend` slider (index.ts uses it for the slider definition). */
export const BLEND_DEFAULT = 40

export class StubHead extends TableSurface {
  readonly base = 'stub'
  /** Snout: centre height, half width and height, front and back. */
  private readonly snout: { y: number; hw: number; hh: number; zTip: number; zBack: number; r: number }
  private readonly cheek: { x: number; y: number; z: number; r: number }
  private readonly nose: { y: number; z: number; rx: number; ry: number; rz: number }

  constructor(p: HeadParams, opts: HeadOptions = {}, tables?: HeadTables) {
    super(p, opts)
    // Layout scale and the face line (the front of the skull at the snout's height).
    this.A = p.headWidth / 2
    this.B = p.headHeight / 2
    this.C = p.headLength / 2
    const yMuzzle = p.muzzleVertical
    this.zFace = this.C * Math.sqrt(Math.max(0.05, 1 - (yMuzzle / this.B) ** 2))

    const hw = p.muzzleWidth / 2
    const hh = p.muzzleHeight / 2
    // The snout reaches past the forehead even when short, so that the nose is the head's
    // frontmost point (the front pole must lie inside the nose outline).
    const zTip = Math.max(this.zFace + p.muzzleLength, this.C + 0.25 * p.noseHeight)
    const zBack = this.zFace - 0.5 * this.C
    this.snout = { y: yMuzzle, hw, hh, zTip, zBack, r: 0.8 * Math.min(hw, hh, (zTip - zBack) / 2) }
    // The cheeks stay behind the snout tip: seen from the front, the nose and the lips must lie
    // on the snout, not on a cheek in front of it (the generic locators take the first hit; a
    // base whose cheeks stand in front can pass them a part of its volume to search instead).
    const rCheek = 0.3 * p.cheekSpread + p.cheekSize
    const zCheek = Math.min(lerp(this.zFace - 0.6 * this.C, this.zFace + 0.05 * this.C, p.cheekForward), zTip - rCheek - 10)
    this.cheek = { x: 0.55 * this.A, y: p.cheekHeight, z: zCheek, r: rCheek }
    // The nose caps the snout's top front edge, its front a quarter of its height ahead of the snout.
    const noseY = yMuzzle + hh - 0.6 * p.noseHeight
    this.nose = { y: noseY, z: zTip - 0.25 * p.noseHeight, rx: p.noseWidth / 2, ry: p.noseHeight / 2, rz: p.noseHeight / 2 }

    // Tables: from the head worker when given, else ray-marched from `field`.
    if (tables) this.useTables(tables)
    else this.marchTables(zTip + 80, -this.C - 80, noseY, this.B + 160)
    this.buildArcLength()

    // Landmarks, in this order (the eyes need the tables, the mouth needs the eyes).
    this.placeCheek(zCheek, p.cheekHeight)
    this.placeEyes()
    this.placeEar()
    this.placeMouth(zTip - 0.45 * p.muzzleLength)
    const xLobe = 0.2 * p.muzzleWidth * p.lipWidth
    const xJoin = Math.max(xLobe + 5, Math.min(hw - 5, 2 * xLobe))
    this.lip = this.traceLip(noseY - p.noseHeight / 2 - p.philtrumLength, p.lipCurve, xLobe, xJoin)
  }

  field(x: number, y: number, z: number): number {
    const k = clamp(blendOf(this.p), 1, 200)
    const s = this.snout
    const c = this.cheek
    const n = this.nose
    const skull = ellipsoid(x, y, z, this.A, this.B, this.C)
    const snout = roundBox(x, y - s.y, z - (s.zTip + s.zBack) / 2, s.hw, s.hh, (s.zTip - s.zBack) / 2, s.r)
    const cheeks = ellipsoid(Math.abs(x) - c.x, y - c.y, z - c.z, c.r, c.r, c.r)
    const nose = ellipsoid(x, y - n.y, z - n.z, n.rx, n.ry, n.rz)
    return smin(smin(smin(skull, snout, k), cheeks, k), nose, 8)
  }

  noseOutline(): [number, number][] {
    const p = this.p
    return this.noseOutlineAround(this.nose.y, p.noseWidth / 2, p.noseHeight / 2, p.noseShape)
  }
}
