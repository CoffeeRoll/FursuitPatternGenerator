p='src/model/headModel.ts'
s=open(p,encoding='utf-8').read()
def rep(old,new):
    global s
    assert s.count(old)==1, ('count %d: ' % s.count(old))+old[:90]
    s=s.replace(old,new)

rep("""  /** Thickness of the nose pad along the nose's axis at a point in space (mm; 0 off the nose). */
  private noseLift(x: number, y: number, z: number): number {
    const g = this.noseGaugeAt(x, y, z, 1)
    if (g >= 1) return 0
    const n = this.nosePad!
    // Thinner toward the bottom tip, which runs out into the philtrum rather than ending in a beak.
    const T = n.thin > 0 ? n.T * (1 - n.thin * (1 - smoothstep(-1, 0.3, this.padY))) : n.T
    if (g > PAD_G1) return T * PAD_K * (1 - g) * (1 - g)
    const u = g / PAD_G1
    return T * (1 - PAD_Q * u * u * Math.sqrt(u))
  }""","""  /**
   * Thickness of the nose pad along the nose's axis at a point in space (mm; 0 off the nose).
   *
   * The pad is made in two layers that add up to the cushion described at PAD_G1. The `core`
   * is a low, soft dome that is part of the sculpted volume: it gives the front of the head a
   * round tip for the surface coordinates to centre on, and has no edge the ray table could
   * blur. The rest (`core` false) is laid over the sculpted surface point by point, so the
   * pad's edge is exact wherever the surface is evaluated.
   */
  private noseLift(x: number, y: number, z: number, core: boolean): number {
    const g = this.noseGaugeAt(x, y, z, 1)
    if (g >= 1) return 0
    const n = this.nosePad!
    // Thinner toward the bottom tip, which runs out into the philtrum rather than ending in a beak.
    const T = n.thin > 0 ? n.T * (1 - n.thin * (1 - smoothstep(-1, 0.3, this.padY))) : n.T
    const dome = PAD_CORE * (1 - g * g) * (1 - g * g)
    if (core) return T * dome
    if (g > PAD_G1) return T * (PAD_K * (1 - g) * (1 - g) - dome)
    const u = g / PAD_G1
    return T * (1 - PAD_Q * u * u * Math.sqrt(u) - dome)
  }""")
rep("""const PAD_K = (1 - PAD_Q) / ((1 - PAD_G1) * (1 - PAD_G1))
""","""const PAD_K = (1 - PAD_Q) / ((1 - PAD_G1) * (1 - PAD_G1))
/** Share of the pad's thickness that is sculpted into the volume as a soft dome (see `noseLift`). */
const PAD_CORE = 0.6
""")
rep("""  private muz(x: number, y: number, z: number): number {
    const s = z - this.zFace""","""  private muz(x: number, y: number, z: number): number {
    // The core of the nose pad: the snout itself, moved out along the nose's axis.
    const lift = this.noseLift(x, y, z, true)
    if (lift > 0) {
      y -= lift * this.noseSin
      z -= lift * this.noseCos
    }
    const s = z - this.zFace""")
rep("""    const b = this.hull(z, theta)
    // The nose pad is the snout's own surface moved out along the nose's axis by the pad's thickness.
    const lift = this.noseLift(b[0], b[1], b[2])
    if (lift > 0) {
      b[1] += lift * this.noseSin
      b[2] += lift * this.noseCos
    }
    const disp = this.bumpAt(b[0], b[1] - lift * this.noseSin, b[2] - lift * this.noseCos) + (lift > 0 ? 0 : this.lipDisp(b))
    if (disp === 0) return b
    const dz = z - this.zBack > 1 ? -0.4 : 0.4
    const pz = this.hull(z + dz, theta)
    const pt = this.hull(z, theta + 0.01)
    const b0: Vec3 = lift > 0 ? [b[0], b[1] - lift * this.noseSin, b[2] - lift * this.noseCos] : b
    const Fz = scale(sub(pz, b0), 1 / dz)
    const Ft = scale(sub(pt, b0), 100)
    if (h3(Ft[0], Ft[1], Ft[2]) < 1e-6) return b
    const n = normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
    return [b[0] + n[0] * disp, b[1] + n[1] * disp, b[2] + n[2] * disp]
  }""","""    const b = this.hull(z, theta)
    // The rest of the nose pad over its sculpted core, along the nose's axis.
    const lift = this.noseLift(b[0], b[1], b[2], false)
    const disp = this.bumpAt(b[0], b[1], b[2]) + (lift !== 0 ? 0 : this.lipDisp(b))
    if (disp === 0) {
      if (lift !== 0) {
        b[1] += lift * this.noseSin
        b[2] += lift * this.noseCos
      }
      return b
    }
    const dz = z - this.zBack > 1 ? -0.4 : 0.4
    const pz = this.hull(z + dz, theta)
    const pt = this.hull(z, theta + 0.01)
    const Fz = scale(sub(pz, b), 1 / dz)
    const Ft = scale(sub(pt, b), 100)
    if (h3(Ft[0], Ft[1], Ft[2]) < 1e-6) return b
    const n = normalize(cross(Fz, Ft), z > 0 ? [0, 0, 1] : [0, 0, -1])
    return [b[0] + n[0] * disp, b[1] + n[1] * disp + lift * this.noseSin, b[2] + n[2] * disp + lift * this.noseCos]
  }""")
open(p,'w',encoding='utf-8').write(s)
print('ok')
