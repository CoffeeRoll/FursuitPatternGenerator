root = '/tmp/claude-0/s/720324897355/scratchpad/v2/wt/b/client/src/model/'
def rep(s, old, new, count=1):
    assert s.count(old) == count, (s.count(old), old[:80])
    return s.replace(old, new)
def between(s, start, end, new):
    assert s.count(start) == 1, start[:60]
    i = s.index(start)
    j = s.index(end, i)
    return s[:i] + new + s[j:]

p = root + 'headModel.ts'
s = open(p).read()

s = rep(s, """/** Half-height of the band along the lip line where the pad drops to the lower lip (mm). */
const LIP_STEP = 1.75
""", """/** Height above the lip line over which a full pad rolls under to the line (mm). */
const LIP_ROLL = 7
""")
s = rep(s, """  private yStop = 0
  private zTipF = 0
""", """  private yStop = 0
  private zTipF = 0
  /** The front of the snout is rounded seen from above: it falls back by bow * x^2 to the sides. */
  private readonly bow: number
""")
s = rep(s, """    // ----- Nose: a pad seated on the top front corner of the snout -----
""", """    // Seen from above the front of the snout is gently rounded, not cut off square: the nose in
    // the middle is then its one frontmost point, which the surface coordinates centre on.
    this.bow = 1 / (2 * Math.max(60, 2.5 * this.wm0 * this.taper))

    // ----- Nose: a pad seated on the top front corner of the snout -----
""")
s = rep(s, """    const dF = (z - this.zTipF + off) / Math.sqrt(1 + slope * slope)
""", """    const bx = 2 * this.bow * x
    const dF = (z - this.zTipF + off + this.bow * x * x) / Math.sqrt(1 + slope * slope + bx * bx)
""")

# LipShape: roll
s = rep(s, """  amp: number
  /** How far the lower lip sits in under the line. */
  tuck: number
""", """  amp: number
  /** How far the lower lip sits in under the line. */
  tuck: number
  /** Height above the line over which the fullest pad rolls under to it. */
  roll: number
""")
s = rep(s, """            tuck: 0.3 * amp + 0.6 * Math.min(1, amp),
""", """            tuck,
            roll,
""")
s = rep(s, """    const reach = Math.max(rSide, rFront)
    this.lipShape =
""", """    const reach = Math.max(rSide, rFront)
    const tuck = 0.3 * amp + 0.6 * Math.min(1, amp)
    const roll = Math.max(LIP_ROLL, amp + tuck)
    this.lipShape =
""")
s = rep(s, """            box: { x1: x1 + reach, y0: y0 - 24, y1: y1 + reach + LIP_STEP, z0: zMC - 4 },
""", """            box: { x1: x1 + reach, y0: y0 - 24, y1: y1 + reach + roll, z0: zMC - 4 },
""")

# side tracing on the sculpted volume
s = rep(s, """        const over = (th: number) => {
          const q = this.point(z, th)
          return q[1] - lineY(Math.abs(q[0]), z)
        }
""", """        const over = (th: number) => {
          const q = this.hull(z, th)
          return q[1] - lineY(Math.abs(q[0]), q[2])
        }
""")

# lipDisp
s = between(s, """  /**
   * Upper lip shape at a point of the sculpted volume, as a height along its normal.""", """  /** The ray-marched tables, to rebuild this model elsewhere""", """  /**
   * Upper lip shape at a point of the sculpted volume, as a height along its normal.
   *
   * Everything is a smooth function of the height b above the lip line. Each pad is a plump
   * lobe: from the line it rounds up and out like a quarter of a circle to its fullest a little
   * above the line, then rolls off evenly higher up ((1 - u^2)^3, no jump in curvature where it
   * meets the snout). Under the line the lower lip sits in a little and eases back out below, so
   * the line itself is the one sharp crease, tucked in under the lobes. Where the nose is close
   * above (between the two curves, under its tip) the pad is scaled down as a whole, lower and
   * shorter alike, which leaves the philtrum as a soft groove. Lower along the side of the
   * muzzle, fading out at the mouth corner.
   */
  private lipDisp(q: Vec3): number {
    const L = this.lipShape
    if (!L) return 0
    const x = Math.abs(q[0])
    const { box } = L
    if (x > box.x1 || q[1] < box.y0 || q[1] > box.y1 || q[2] < box.z0) return 0
    const z = q[2]
    let fade = smoothstep(L.zCorner, lerp(L.zCorner, L.zFront, 0.6) + 6, z)
    if (fade <= 0) return 0
    const yLine = lipFrontY(L, x) - L.yJoin + lerp(L.yCorner, L.yJoin, smoothstep(L.zCorner, L.zJoin, z))
    const b = q[1] - yLine
    const toFront = smoothstep(L.zCorner, L.zFront, z)
    const reach = lerp(L.rSide, L.rFront, toFront)
    if (b >= reach + L.roll || b <= -24) return 0
    // Never onto the nose itself: everything fades out toward its edge.
    const g = this.noseGaugeAt(q[0], q[1], z, 1.5)
    if (g < 1.3) fade *= smoothstep(1, 1.3, g)
    const tuck = L.tuck * (0.35 + 0.65 * smoothstep(0, L.xLobe, x)) * fade
    if (b <= 0) {
      const v = b / 9
      return -tuck * Math.exp(-v * v)
    }
    // Room up to the nose: with less than the pad's full height, the whole pad shrinks.
    const full = L.amp * lerp(0.45, 1, toFront)
    const room = L.yTip + L.noseSlope * (Math.sqrt(x * x + L.noseRound * L.noseRound) - L.noseRound) - yLine
    const size = Math.max(0, smin((0.9 * room) / (reach + Math.max(LIP_ROLL, full + L.tuck)), 1, 0.3))
    const pad = full * size * size * fade
    // The roll: a quarter circle (an ellipse where the pad is lower than the roll is tall).
    const h = pad + tuck
    const w = Math.max(LIP_ROLL * size, h)
    if (b < w) {
      const t = 1 - b / w
      return h * Math.sqrt(1 - t * t) - tuck
    }
    if (size < 1e-3) return 0
    const u = (b - w) / (reach * size)
    if (u >= 1) return 0
    const f = 1 - u * u
    return pad * f * f * f
  }

""")
open(p, 'w').write(s)
print('ok')
