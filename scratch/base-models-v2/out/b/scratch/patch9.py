import re, sys
root = '/tmp/claude-0/s/720324897355/scratchpad/v2/wt/b/client/src/model/'
def sub(path, old, new, count=1):
    s = open(path).read()
    if s.count(old) != count:
        print('MISMATCH', path, repr(old[:70]), s.count(old)); sys.exit(1)
    s = s.replace(old, new)
    open(path, 'w').write(s)

ns = root + 'noseShape.ts'
sub(ns, """  /** Room on the bridge behind the corner and on the face below it (mm). */
  bridgeRoom: number
  faceRoom: number
}""", """  /** Room on the bridge behind the corner and on the face below it (mm). */
  bridgeRoom: number
  faceRoom: number
  /** How far below the corner's fillet the snout's frontmost point really is, where the built snout differs from this simple corner (mm). */
  frontDrop?: number
}""")
sub(ns, """  const tipMargin = (H: number) => (0.2 * H) / Math.cos(Math.min(tilt + Math.atan(k.lean), 80 * (Math.PI / 180))) + 1.5
""", """  const tipMargin = (H: number) => (0.2 * H) / Math.cos(Math.min(tilt + Math.atan(k.lean), 80 * (Math.PI / 180))) + 1.5 + (k.frontDrop ?? 0)
""")

hm = root + 'headModel.ts'
# 1. seatNosePad -> placeNose(boss, frontDrop) + wrapper that checks the built snout
sub(hm, """  private seatNosePad(boss: number): { lead: number; lipLow: number } {
    const p = this.p
    const hhTip = this.hm0 * lerp(1, this.taper, 0.45)""", """  private seatNosePad(boss: number): { lead: number; lipLow: number } {
    let placed = this.placeNose(boss, 0)
    // The corner the nose is seated on is a simple one (a face, a bridge and a fillet); the
    // built snout's frontmost point can lie lower, on a strongly sloped muzzle most of all. The
    // nose must cover that point, well inside its edge, so its tip is brought down to it.
    let drop = 0
    for (let pass = 0; pass < 4; pass++) {
      const g = this.frontGauge(placed.yTop)
      if (g <= 0.8) break
      drop += Math.max(1.5, (g - 0.65) * this.nosePad!.H)
      placed = this.placeNose(boss, drop)
    }
    return placed
  }

  /** The nose pad's gauge at the frontmost point of the snout with the pad's core on it, on the centre line. */
  private frontGauge(yTop: number): number {
    const snout: Field = (x, y, z) => this.muz(x, y, z)
    let zBest = -Infinity
    let yBest = yTop
    const look = (y: number) => {
      const z = this.marchZ(snout, 0, y, this.zTipF + 40, -1)
      if (z !== null && z > zBest) {
        zBest = z
        yBest = y
      }
    }
    for (let y = this.yStop; y <= yTop + 2; y += 1) look(y)
    for (const d of [0.5, 0.25]) {
      const y = yBest
      look(y - d)
      look(y + d)
    }
    return zBest > -Infinity ? this.noseGaugeAt(0, yBest, zBest, 1.5) : 0
  }

  private placeNose(boss: number, frontDrop: number): { lead: number; lipLow: number; yTop: number } {
    const p = this.p
    const hhTip = this.hm0 * lerp(1, this.taper, 0.45)""")
sub(hm, """        bridgeRoom: Math.max(4, 0.75 * (len - this.rTip)),
        faceRoom: Math.max(6, hhTip + 0.35 * this.hm0 - this.rTip),
      },""", """        bridgeRoom: Math.max(4, 0.75 * (len - this.rTip)),
        faceRoom: Math.max(6, hhTip + 0.35 * this.hm0 - this.rTip),
        frontDrop,
      },""")
sub(hm, """    return { lead, lipLow }
  }

  /** Height of the middle of the nose. */""", """    return { lead, lipLow, yTop }
  }

  /** Height of the middle of the nose. */""")
# 3. wrap cap
sub(hm, """      wrap: (NOSE_WRAP * hhTip * (1 - 0.6 * this.muzBox) * this.noseCos) / H,
      wrapW: this.wm0 * this.taper,""", """      // (On a very tall, narrow snout the top corners would droop right down the sides: they come down by a quarter of the nose's height at most.)
      wrap: Math.min((NOSE_WRAP * hhTip * (1 - 0.6 * this.muzBox) * this.noseCos) / H, 0.5 / (1 - Math.sqrt(1 - Math.min(0.96, W / (this.wm0 * this.taper)) ** 2))),
      wrapW: this.wm0 * this.taper,""")
print('ok')
