import type { HeadBase } from '../src/model/headBase'
import type { Vec3 } from '../src/geometry/vec'

// Checks of the invariants every head base must keep for the code downstream (the scout's
// contract, I4 to I8): mirror symmetry, the front pole inside the nose outline, star-shaped
// slices (the base's own volume and the slice tables agree about inside and outside) and
// normals that follow the surface without folds. For base tests and the base tools.

export interface InvariantReport {
  /** Largest gap (mm) between point(z, −θ) and the mirror image of point(z, θ), away from the poles (I4). */
  mirror: number
  /** Largest difference between normal(z, −θ) and the mirrored normal(z, θ) (unit vectors), away from the poles. */
  mirrorNormal: number
  /**
   * v × meridianLength (mm) at the nose outline's point nearest the front pole: the pole must lie
   * inside the outline with margin (I7). v is the meridian-length fraction, so on a flat front
   * face this grows fast and reads larger than the arc along the surface.
   */
  noseMargin: number
  /** The same at the outline's point farthest from the pole. */
  noseReach: number
  /**
   * The surface point straight in front of the nose's centre lies inside the nose outline: false
   * when the front pole is not on the nose (the outline then rings the pole far away).
   */
  noseCentreInside: boolean
  /**
   * Samples 3 mm off the surface where the base's volume (`field`) and the slice tables
   * (`radialOffset`) disagree about inside (I6): a slice that is not star-shaped around its centre,
   * so the tables bridge or cut a part of the volume. A displacement (classic's lips, eye
   * sockets) also counts, so classic is not zero. 0 when the base has no `field`.
   */
  fieldSign: number
  /** Samples where normal() and the normal of the point() mesh differ by more than 60° (folds, creases: I8). */
  folds: number
  /** Samples taken for `folds` (for `fieldSign`, twice as many). */
  samples: number
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a: Vec3) => Math.sqrt(dot(a, a))

/** The outline's v at angle theta (linear between its points; theta in 0..pi). */
function outlineV(outline: [number, number][], theta: number): number {
  for (let i = 1; i < outline.length; i++) {
    const [t0, v0] = outline[i - 1]
    const [t1, v1] = outline[i]
    if (theta <= t1) return v0 + ((v1 - v0) * (theta - t0)) / Math.max(1e-12, t1 - t0)
  }
  return outline[outline.length - 1][1]
}

export function checkBaseInvariants(head: HeadBase, nz = 60, nt = 72): InvariantReport {
  // Away from the poles (v from 0.03 to 0.97), where one-sided differences make normals noisy.
  let mirror = 0
  let mirrorNormal = 0
  let folds = 0
  let fieldSign = 0
  let samples = 0
  const field = (head as unknown as { field?: (x: number, y: number, z: number) => number }).field
  for (let i = 0; i <= nz; i++) {
    const z = head.zOfV(0.03 + (0.94 * i) / nz)
    for (let k = 1; k < nt; k++) {
      const t = (Math.PI * k) / nt
      const a = head.point(z, t)
      const b = head.point(z, -t)
      mirror = Math.max(mirror, Math.hypot(a[0] + b[0], a[1] - b[1], a[2] - b[2]))
      const na = head.normal(z, t)
      const nb = head.normal(z, -t)
      mirrorNormal = Math.max(mirrorNormal, Math.hypot(na[0] + nb[0], na[1] - nb[1], na[2] - nb[2]))
      // The normal of the point() mesh, oriented like the outward radial direction of the slice.
      for (const [th, q, n] of [[t, a, na], [-t, b, nb]] as [number, Vec3, Vec3][]) {
        samples++
        const dt = 0.004
        const dz = 0.4
        const m = cross(sub(head.point(z + dz, th), head.point(z - dz, th)), sub(head.point(z, th + dt), head.point(z, th - dt)))
        const l = len(m)
        if (l < 1e-9 || dot(m, n) / l < 0.5) folds++
        if (field) {
          for (const s of [3, -3]) {
            const o: Vec3 = [q[0] + s * n[0], q[1] + s * n[1], q[2] + s * n[2]]
            if (Math.sign(field.call(head, o[0], o[1], o[2])) !== Math.sign(head.radialOffset(o))) fieldSign++
          }
        }
      }
    }
  }
  const outline = head.noseOutline()
  let vMin = Infinity
  let vMax = -Infinity
  let yLo = Infinity
  let yHi = -Infinity
  for (const [t, v] of outline) {
    vMin = Math.min(vMin, v)
    vMax = Math.max(vMax, v)
    const y = head.point(head.zOfV(v), t)[1]
    yLo = Math.min(yLo, y)
    yHi = Math.max(yHi, y)
  }
  const c = head.frontLocate(0.01, (yLo + yHi) / 2)
  const noseCentreInside = head.vOfZ(c.z) < outlineV(outline, Math.abs(c.theta))
  return {
    mirror,
    mirrorNormal,
    noseMargin: vMin * head.meridianLength,
    noseReach: vMax * head.meridianLength,
    noseCentreInside,
    fieldSign,
    folds,
    samples,
  }
}

/** One line for tools and test messages. */
export function formatInvariants(r: InvariantReport): string {
  return `mirror ${r.mirror.toExponential(1)} mm, normals ${r.mirrorNormal.toFixed(2)}, nose ${r.noseMargin.toFixed(1)}-${r.noseReach.toFixed(1)} mm${r.noseCentreInside ? '' : ' (pole off the nose)'}, field/table ${r.fieldSign}/${2 * r.samples}, folds ${r.folds}/${r.samples}`
}
