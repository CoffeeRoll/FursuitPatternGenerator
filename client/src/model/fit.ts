import type { HeadBase } from './headBase'
import type { HeadRegions } from './regions'
import { pointInPoly } from './regions'
import type { Polygon } from 'polygon-clipping'
import { TEMPLATE_RADII, headSdf, wearerFrame } from './mannequin'
import type { Design } from './design'
import { FUR_LOFT, TRIM, pileAt, trimmedPileAt } from './fur'
import { computeVision, type VisionReport } from './vision'

/** Fur around the eyes longer than this (mm) gets in the way of the wearer's view. */
export const EYE_RIM_LIMIT = 8

/** Less room than this (mm) between the foam and the wearer counts as tight. */
export const TIGHT = 8

export interface FitReport {
  status: 'ok' | 'tight' | 'collision'
  /** Smallest gap between the inside of the foam and the wearer's head (mm, negative = overlap). */
  minClearance: number
  /** Where the tightest spot is, in words. */
  tightest: string
  /** Gap samples on the inside of the foam (see `Clearance.samples`). */
  samples: Float32Array
  wearer: { width: number; length: number; height: number }
  opening: { width: number; length: number }
  head: { width: number; height: number; length: number }
  /** True when the neck opening is big enough for the head to pass through. */
  openingOk: boolean
  /** What the wearer can see through the eye openings. */
  vision: VisionReport
  /** Fur allowance; absent when no design was given. */
  fur?: {
    /** Base pile (mm). */
    pile: number
    /** Finished outside size with the fur combed down. */
    finished: { width: number; height: number; length: number }
    /** Longest fur at the edge of an eye opening (mm, after trimming). */
    eyeRim: number
    /** True when the fur around the eyes may block the wearer's view. */
    visionBlocked: boolean
  }
}

function describe(x: number, y: number, z: number, cy: number, cz: number): string {
  const parts: string[] = []
  if (y > cy + 60) parts.push('top')
  else if (y < cy - 60) parts.push('lower')
  if (z > cz + 60) parts.push('front')
  else if (z < cz - 60) parts.push('back')
  if (Math.abs(x) > 50) parts.push('side')
  return parts.length ? parts.join(' / ') : 'around the face'
}

/**
 * Gaps between the inside of the foam and the wearer (the mannequin's head),
 * sampled over the shell. `holes` are skipped (eye openings, neck opening).
 */
export interface Clearance {
  /** Smallest gap (mm, negative = overlap). */
  min: number
  /** Where it is, in words. */
  where: string
  /** Samples near the wearer: x, y, z, outward normal x, y, z, gap — for shading the mannequin. */
  samples: Float32Array
}

/** Gaps further than this are not kept as samples. */
const SAMPLE_REACH = 45

export function measureClearance(model: HeadBase, holes: Polygon[], nu = 72, nv = 60): Clearance {
  const p = model.p
  const frame = wearerFrame(model)
  const [cx, cy, cz] = frame.center
  const k = frame.scale
  const front = cz + (TEMPLATE_RADII[2] + 40) * k
  let minC = Infinity
  let where = ''
  const out: number[] = []
  for (let j = 1; j < nv; j++) {
    const v = j / nv
    const z = model.zOfV(v)
    for (let i = 0; i < nu; i++) {
      const u = -Math.PI + (2 * Math.PI * i) / nu
      if (holes.some((poly) => pointInPoly(u, v, poly))) continue
      const q = model.point(z, u)
      const n = model.normal(z, u)
      const ix = q[0] - n[0] * p.foamThickness
      const iy = q[1] - n[1] * p.foamThickness
      const iz = q[2] - n[2] * p.foamThickness
      // Only consider the shell around the wearer (ignore the muzzle out front).
      if (iz > front) continue
      const d = headSdf((ix - cx) / k, (iy - cy) / k, (iz - cz) / k) * k
      if (d < SAMPLE_REACH) out.push(ix, iy, iz, n[0], n[1], n[2], d)
      if (d < minC) {
        minC = d
        where = describe(ix, iy, iz, cy, cz)
      }
    }
  }
  return { min: minC, where, samples: new Float32Array(out) }
}

/** Where the fit is not measured: the openings, and a mask's hood (fabric, not the base). */
export function fitHoles(regions: Pick<HeadRegions, 'eyes' | 'neck' | 'hood'>): Polygon[] {
  return [[regions.eyes.L], [regions.eyes.R], ...regions.neck, ...regions.hood]
}

export function fitStatus(minClearance: number): FitReport['status'] {
  return minClearance < 0 ? 'collision' : minClearance < TIGHT ? 'tight' : 'ok'
}

export function computeFit(model: HeadBase, regions: HeadRegions, design?: Design): FitReport {
  const p = model.p
  const wh = model.wearerHead()
  const [rx, ry, rz] = wh.radii
  const c = measureClearance(model, fitHoles(regions))
  const aN = rx + p.neckOpeningExtra / 2
  const bN = rz + p.neckOpeningExtra / 2
  const dims = model.dimensions()
  return {
    status: fitStatus(c.min),
    minClearance: c.min,
    tightest: c.where,
    samples: c.samples,
    wearer: { width: 2 * rx, length: 2 * rz, height: 2 * ry },
    opening: { width: 2 * aN, length: 2 * bN },
    head: dims,
    openingOk: 2 * aN >= 2 * rx + 6 && 2 * bN >= 2 * rz + 6,
    vision: computeVision(model),
    fur: design ? furAllowance(model, regions, design) : undefined,
  }
}

/**
 * Outside size with the fur on, and the fur length around the eye openings.
 * Fur does not change the inside fit: it goes on the outside of the base.
 */
function furAllowance(model: HeadBase, regions: HeadRegions, design: Design): NonNullable<FitReport['fur']> {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  const nu = 64
  const nv = 64
  for (let j = 0; j <= nv; j++) {
    const v = j / nv
    const z = model.zOfV(v)
    for (let i = 0; i < nu; i++) {
      const u = -Math.PI + (2 * Math.PI * i) / nu
      const q = model.point(z, u)
      const n = model.normal(z, u)
      const open = regions.neck.some((poly) => pointInPoly(u, v, poly))
      const t = open ? 0 : trimmedPileAt(design, regions, u, v) * FUR_LOFT
      const x = q[0] + n[0] * t
      const y = q[1] + n[1] * t
      const w = q[2] + n[2] * t
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
      minZ = Math.min(minZ, w)
      maxZ = Math.max(maxZ, w)
    }
  }
  // Fur just outside each eye opening.
  let eyeRim = 0
  for (const ring of [regions.eyes.L, regions.eyes.R]) {
    let cu = 0
    let cv = 0
    for (const [u, v] of ring) {
      cu += u
      cv += v
    }
    cu /= ring.length
    cv /= ring.length
    for (const [u, v] of ring) {
      const du = u - cu
      const dv = v - cv
      const l = Math.hypot(du, dv) || 1
      const pu = u + (du / l) * 0.01
      const pv = v + (dv / l) * 0.01
      const pile = pileAt(design, regions, pu, pv) * (design.fur.trim ? TRIM.eyeRim : 1)
      eyeRim = Math.max(eyeRim, pile)
    }
  }
  return {
    pile: design.fur.pile,
    finished: { width: maxX - minX, height: maxY - minY, length: maxZ - minZ },
    eyeRim,
    visionBlocked: eyeRim > EYE_RIM_LIMIT,
  }
}
