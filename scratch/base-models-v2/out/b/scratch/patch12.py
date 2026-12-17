import sys
base = '/tmp/claude-0/s/720324897355/scratchpad/v2/wt/b/client/src/'
def sub(path, old, new, count=1):
    s = open(path).read()
    if s.count(old) != count:
        print('MISMATCH', path, repr(old[:70]), s.count(old)); sys.exit(1)
    s = s.replace(old, new)
    open(path, 'w').write(s)
hm = base + 'model/headModel.ts'
sub(hm, """  /** Outward normal of the final surface. */
  normal(z: number, theta: number): Vec3 {
    const p0 = this.point(z, theta)
    const dz = z - this.zBack > 1.5 ? -0.6 : 0.6
    const pz = this.point(z + dz, theta)
    const pt = this.point(z, theta + 0.012)
    const Fz = scale(sub(pz, p0), 1 / dz)
    const Ft = sub(pt, p0)
    if (h3(Ft[0], Ft[1], Ft[2]) < 1e-7) return z > 0 ? [0, 0, 1] : [0, 0, -1]
    return normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
  }
""", """  /** Outward normal of the final surface. */
  normal(z: number, theta: number): Vec3 {
    return this.normalOf(false, z, theta)
  }

  private normalOf(foam: boolean, z: number, theta: number): Vec3 {
    const at = (a: number, b: number) => (foam ? this.foamPoint(a, b) : this.point(a, b))
    const p0 = at(z, theta)
    const dz = z - this.zBack > 1.5 ? -0.6 : 0.6
    const pz = at(z + dz, theta)
    const pt = at(z, theta + 0.012)
    const Fz = scale(sub(pz, p0), 1 / dz)
    const Ft = sub(pt, p0)
    if (h3(Ft[0], Ft[1], Ft[2]) < 1e-7) return z > 0 ? [0, 0, 1] : [0, 0, -1]
    return normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
  }

  /**
   * The surface the foam base is cut to: the head without the nose, which is a piece of its own
   * glued onto the snout's top front corner. (The nose pad is the snout moved out along the
   * nose's axis, so taking its thickness off again leaves the snout under it.)
   */
  foamPoint(z: number, theta: number): Vec3 {
    const q = this.point(z, theta)
    const g = this.noseGaugeAt(q[0], q[1], q[2], 1)
    if (g >= 1) return q
    const t = this.padThick(g, this.padIn, this.padY)
    return [q[0], q[1] - t * this.noseSin, q[2] - t * this.noseCos]
  }

  /** Outward normal of the foam base's surface (see `foamPoint`). */
  foamNormal(z: number, theta: number): Vec3 {
    return this.normalOf(true, z, theta)
  }
""")
bp = base + 'pattern/buildPattern.ts'
sub(bp, """ * The middle of the foam wall: the head surface is the outside of the foam, so
 * this lies half the foam thickness inside it. Bent foam keeps its length along
 * the middle (the outside stretches, the inside squashes), so foam pieces are
 * flattened from here.
 */
function foamMidSurface(model: HeadModel, thickness: number): ParamSurface {
  const h = thickness / 2
  return {
    eval: (u, v) => {
      const z = model.zOfV(v)
      const p = model.point(z, u)
      const n = model.normal(z, u)
      return [p[0] - n[0] * h, p[1] - n[1] * h, p[2] - n[2] * h]
    },""", """ * The middle of the foam wall: the head surface is the outside of the foam, so
 * this lies half the foam thickness inside it. Bent foam keeps its length along
 * the middle (the outside stretches, the inside squashes), so foam pieces are
 * flattened from here. The nose is not foam (it is glued onto the snout), so
 * under it the foam follows the snout, not the nose.
 */
function foamMidSurface(model: HeadModel, thickness: number): ParamSurface {
  const h = thickness / 2
  return {
    eval: (u, v) => {
      const z = model.zOfV(v)
      const p = model.foamPoint(z, u)
      const n = model.foamNormal(z, u)
      return [p[0] - n[0] * h, p[1] - n[1] * h, p[2] - n[2] * h]
    },""")
print('ok')
