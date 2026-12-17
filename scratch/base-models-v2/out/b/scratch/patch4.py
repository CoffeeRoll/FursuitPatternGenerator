p='src/model/headModel.ts'
s=open(p,encoding='utf-8').read()
def rep(old,new):
    global s
    assert s.count(old)==1, ('count %d: ' % s.count(old))+old[:90]
    s=s.replace(old,new)

rep("""  private muz(x: number, y: number, z: number): number {
    // The nose pad is the snout itself, moved out along the nose's axis by the pad's thickness.
    const lift = this.noseLift(x, y, z)
    if (lift > 0) {
      y -= lift * this.noseSin
      z -= lift * this.noseCos
    }
    const s = z - this.zFace""","""  private muz(x: number, y: number, z: number): number {
    const s = z - this.zFace""")
rep("""  /** The sculpted volume plus the small features (brow, sockets, pads) along its normal. */
  private featured(z: number, theta: number): Vec3 {
    const b = this.hull(z, theta)
    const disp = this.bumpAt(b[0], b[1], b[2]) + this.lipDisp(b)
    if (disp === 0) return b
    const dz = z - this.zBack > 1 ? -0.4 : 0.4
    const pz = this.hull(z + dz, theta)
    const pt = this.hull(z, theta + 0.01)
    const Fz = scale(sub(pz, b), 1 / dz)
    const Ft = scale(sub(pt, b), 100)
    if (h3(Ft[0], Ft[1], Ft[2]) < 1e-6) return b
    const n = normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
    return [b[0] + n[0] * disp, b[1] + n[1] * disp, b[2] + n[2] * disp]
  }""","""  /**
   * The sculpted volume plus the small features (brow, sockets, lip pads) along its normal, and
   * the nose pad along the nose's own axis.
   */
  private featured(z: number, theta: number): Vec3 {
    const b = this.hull(z, theta)
    const lift = this.noseLift(b[0], b[1], b[2])
    // The nose pad is the snout's own surface moved out along the nose's axis by the pad's thickness.
    if (lift > 0) return [b[0], b[1] + lift * this.noseSin, b[2] + lift * this.noseCos]
    const disp = this.bumpAt(b[0], b[1], b[2]) + this.lipDisp(b)
    if (disp === 0) return b
    const dz = z - this.zBack > 1 ? -0.4 : 0.4
    const pz = this.hull(z + dz, theta)
    const pt = this.hull(z, theta + 0.01)
    const Fz = scale(sub(pz, b), 1 / dz)
    const Ft = scale(sub(pt, b), 100)
    if (h3(Ft[0], Ft[1], Ft[2]) < 1e-6) return b
    const n = normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
    return [b[0] + n[0] * disp, b[1] + n[1] * disp, b[2] + n[2] * disp]
  }""")
rep("""    return { width: maxX - minX, height: maxY - minY, length: this.zFront - this.zBack }""","""    return { width: maxX - minX, height: maxY - minY, length: this.zNose - this.zBack }""")
rep("""  readonly noseRim: Float64Array
""","""  readonly noseRim: Float64Array
  /** The very front of the head: the nose's frontmost point (it stands out from the sculpted volume, whose front is zFront). */
  readonly zNose: number
""")
rep("""    this.noseRim = this.traceNoseRim()
""","""    this.noseRim = this.traceNoseRim()
    let zNose = this.zFront
    for (let k = 0; k <= 40; k++) {
      const z = this.zFront - (k / 40) * (k / 40) * (this.zFront - Math.min(this.noseRim[0], this.noseRim[NOSE_RIM_N]))
      zNose = Math.max(zNose, this.featured(z, 0)[2], this.featured(z, Math.PI)[2])
    }
    this.zNose = zNose
""")
rep("""            zCap: this.zFront - 2.5,""","""            zCap: this.zNose - 2.5,""")
open(p,'w',encoding='utf-8').write(s)
print('ok')
