import type { HeadModel } from './headModel'
import type { HeadRegions } from './regions'
import { pointInPoly } from './regions'

export interface FitReport {
  status: 'ok' | 'tight' | 'collision'
  /** Smallest gap between the inside of the foam and the wearer's head (mm, negative = overlap). */
  minClearance: number
  /** Where the tightest spot is, in words. */
  tightest: string
  wearer: { width: number; length: number; height: number }
  opening: { width: number; length: number }
  head: { width: number; height: number; length: number }
  /** True when the neck opening is big enough for the head to pass through. */
  openingOk: boolean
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

export function computeFit(model: HeadModel, regions: HeadRegions): FitReport {
  const p = model.p
  const wh = model.wearerHead()
  const [cx, cy, cz] = wh.center
  const [rx, ry, rz] = wh.radii
  let minC = Infinity
  let where = ''
  const nu = 72
  const nv = 60
  const holes = [regions.eyes.L, regions.eyes.R]
  for (let j = 1; j < nv; j++) {
    const v = j / nv
    const z = model.zOfV(v)
    for (let i = 0; i < nu; i++) {
      const u = -Math.PI + (2 * Math.PI * i) / nu
      if (holes.some((r) => pointInPoly(u, v, [r]))) continue
      if (regions.neck.some((poly) => pointInPoly(u, v, poly))) continue
      const q = model.point(z, u)
      const n = model.normal(z, u)
      const ix = q[0] - n[0] * p.foamThickness
      const iy = q[1] - n[1] * p.foamThickness
      const iz = q[2] - n[2] * p.foamThickness
      const dx = ix - cx
      const dy = iy - cy
      const dz = iz - cz
      const rho = Math.sqrt((dx / rx) ** 2 + (dy / ry) ** 2 + (dz / rz) ** 2)
      if (rho < 1e-6) continue
      const d = Math.hypot(dx, dy, dz) * (1 - 1 / rho)
      // Only consider the shell around the wearer (ignore the muzzle out front).
      if (iz > cz + rz + 40) continue
      if (d < minC) {
        minC = d
        where = describe(ix, iy, iz, cy, cz)
      }
    }
  }
  const aN = rx + p.neckOpeningExtra / 2
  const bN = rz + p.neckOpeningExtra / 2
  const dims = model.dimensions()
  return {
    status: minC < 0 ? 'collision' : minC < 8 ? 'tight' : 'ok',
    minClearance: minC,
    tightest: where,
    wearer: { width: 2 * rx, length: 2 * rz, height: 2 * ry },
    opening: { width: 2 * aN, length: 2 * bN },
    head: dims,
    openingOk: 2 * aN >= 2 * rx + 6 && 2 * bN >= 2 * rz + 6,
  }
}
