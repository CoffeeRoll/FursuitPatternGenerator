import re,sys
f='/tmp/claude-0/s/720324897355/scratchpad/v2/wt/b/client/src/model/headModel.ts'
s=open(f).read()
def rep(old,new,count=1):
    global s
    assert s.count(old)==count, (old[:60], s.count(old))
    s=s.replace(old,new)

# 1. LipShape field
rep("""  /** The nose's lower edge seen from the front: yTip at the centre, climbing by noseSlope per mm outward. */
  yTip: number
""","""  /** The nose's lower edge seen from the front: yTip at the centre, climbing by noseSlope per mm outward. */
  yTip: number
  /** How much further below the nose the lip splits than the philtrum slider alone puts it (see `mouthDrop`). */
  philtrum: number
""")

# 2. constants
rep("""/** Height of the upper lip pads at lip puff 1 (mm).""","""/**
 * Seen from the front, the lip line may come down to the mouth corner by about this much (mm)
 * and still read as a level mouth. More reads as a frown, and then the mouth is set lower
 * under the nose instead (see `mouthDrop`).
 */
const LIP_FALL = 4
/** The philtrum length that droop is judged at (mm, the usual setting), so the philtrum slider itself still moves the mouth one for one. */
const LIP_PHILTRUM = 7
/** The mouth is never set more than this (mm) lower than a nose on the front of the snout would have had it. */
const LIP_DROP_PAST = 5
/** Height of the upper lip pads at lip puff 1 (mm).""")

# 3. member
rep("""  private lean = 0
  private yLean = 0
  private yStop = 0
""","""  private lean = 0
  private yLean = 0
  private yStop = 0
  /** How far the mouth is set down from straight under the nose so the lip line does not droop to its corners (mm, see `mouthDrop`). */
  private lipDrop = 0
""")

# 4. constructor
rep("""    const placed = this.seatNosePad(boss0)
""","""    let placed = this.seatNosePad(boss0)
""")
rep("""    // ----- Room for the pads under the nose -----
""","""    // ----- The mouth under a nose that sits up on the edge -----
    // A mouth hung straight under a nose on the top front edge can end up well above its own
    // corners, and the lip line then droops toward them: a frown. Where that would happen the
    // mouth is set lower under the nose instead (a longer philtrum), and the front of the snout
    // and the chin are set out again for it.
    {
      const drop = this.mouthDrop(placed.lipLow + p.philtrumLength + p.lipCurve, placed.lead)
      if (drop > 0.05) {
        this.lipDrop = drop
        placed = this.seatNosePad(boss0)
      }
    }

    // ----- Room for the pads under the nose -----
""")

# 5. mouthDrop method + placeNose
rep("""  /** The nose pad's gauge at the frontmost point of the snout with the pad's core on it, on the centre line. */
""","""  /**
   * How far the mouth must be set down from straight under the nose (whose bottom tip is at
   * yTip) for the lip line to reach its corners about level.
   *
   * The corner is found here on the volume itself, before its tables exist, the way
   * `zMouthCorner` is found on the finished head: forward along the mouth line from the eye
   * until, seen from the front, the line is no further out than the eye.
   */
  private mouthDrop(yTip: number, lead: number): number {
    const p = this.p
    const vol: Field = (x, y, z) => this.volume(x, y, z)
    const far = this.B + Math.max(0, p.jawDrop) + 300
    const out = 1.6 * this.A + 300
    const sin = Math.sin(THETA_MOUTH)
    const cos = Math.cos(THETA_MOUTH)
    // The surface on the mouth line in the slice at z: x and y (as `hull` has it, seen from
    // midway between the slice's top and bottom).
    const side = (z: number): [number, number] | null => {
      const top = this.march(vol, 0, far, z, 0, -1, 0, 2 * far)
      const bottom = this.march(vol, 0, -far, z, 0, 1, 0, 2 * far)
      if (top === null || bottom === null) return null
      const cy = 0.5 * (bottom - top)
      const t = this.march(vol, out * sin, cy + out * cos, z, -sin, -cos, 0, out)
      return t === null ? null : [(out - t) * sin, cy + (out - t) * cos]
    }
    const zEye = this.marchZ(vol, p.eyeSpacing / 2, p.eyeHeight, this.zTip0 + 80, -1) ?? this.zFace
    const zLow = -this.C + 0.35 * (this.zTipF + lead + this.C)
    const zHigh = Math.max(zLow, this.zTip0 - 0.45 * this.muzLen)
    let zm = clamp(zEye + 0.04 * this.C, zLow, zHigh)
    let at = side(zm)
    while (zm < zHigh && at && at[0] > p.eyeSpacing / 2) {
      zm = Math.min(zHigh, zm + 3)
      at = side(zm)
    }
    const zc = clamp(zm + p.mouthCornerOffset, zLow, zHigh)
    if (zc !== zm) at = side(zc)
    if (!at) return 0
    const fall = yTip - LIP_PHILTRUM - 0.3 * p.lipCurve - at[1]
    const frontNose = this.ycTip + 0.45 * this.hm0 * this.taper - 0.5 * p.noseHeight * (1 + 0.08 * p.noseShape)
    return Math.min(softplus(fall - LIP_FALL, 2), Math.max(0, yTip - frontNose) + LIP_DROP_PAST)
  }

  /** The nose pad's gauge at the frontmost point of the snout with the pad's core on it, on the centre line. */
""")
rep("""        lean: boss / Math.max(12, 0.5 * p.noseHeight + p.philtrumLength + p.lipCurve),""","""        lean: boss / Math.max(12, 0.5 * p.noseHeight + p.philtrumLength + p.lipCurve + this.lipDrop),""")
rep("""    const lipLow = seat.yTip - p.philtrumLength - p.lipCurve
""","""    const lipLow = seat.yTip - p.philtrumLength - p.lipCurve - this.lipDrop
""")

# 6. buildLip
old_a = s[s.index("    const P = Math.min(p.philtrumLength, 0.4 * room)\n"):s.index("    let zEase = zMC + 1e-3\n")]
new_a = """    const P = Math.min(p.philtrumLength, 0.4 * room)
    const D = Math.min(p.lipCurve, Math.max(0, 0.75 * room - P))
    const cornerPt = this.hull(zMC, tMo)

    // The front curve stays on the part of the muzzle that faces forward.
    const faceEdge = (y: number): number => {
      const c = this.frontLocate(0.01, y)
      let best = 0
      for (let z = c.z - 0.5; z > zMC; z -= 1.5) {
        const th = this.sideLocate(z, y)
        if (th <= 1e-6 || th >= Math.PI - 1e-6) continue
        if (this.normal(z, th)[2] < 0.2) break
        best = Math.max(best, this.point(z, th)[0])
      }
      return best
    }
    // The front curve with the split `more` mm further down than the philtrum alone puts it.
    const layOut = (more: number) => {
      const ySplit = yNose - P - more
      const yJoin = ySplit - 0.3 * D
      const xJoin = Math.max(6, Math.min(1.1 * p.noseWidth * p.lipWidth, 0.95 * faceEdge(yJoin)))
      // The bottom of each curve must still be on the front of the snout at its own height.
      // (And nearer the middle than the outer end, as on a real :3: the long outer rise is then
      // gently curved, so the fur rolled under along it lies flat.)
      const xLobe = Math.max(3, Math.min(0.5 * p.noseWidth * p.lipWidth, 0.45 * xJoin, 0.8 * faceEdge(ySplit - D)))
      const curve: LipCurve = { ySplit, drop: D, xLobe, xJoin, yJoin, peak: clamp(0.2 * xLobe, 1.5, 4) }
      // The line runs on to the mouth corner, which is usually lower (or higher) than the front
      // curve: over the last stretch before the corner, behind zEase, the whole line comes down
      // (or up) by `fall` to pass through it, in one even sweep that starts level (`lipSweep`).
      // (Measured from the curve's height at the corner's own x, so the line passes through the
      // corner even where the head is narrower there than the curve is wide.)
      const ySide = cornerPt[1] + yJoin - lipFrontY(curve, Math.abs(cornerPt[0]))
      return { curve, ySide, fall: yJoin - ySide }
    }
    // The mouth is set lower where it would droop to its corners (`mouthDrop`, which also set
    // the chin out for it). With the corner known exactly here: no lower than it needs to be.
    let more = Math.min(this.lipDrop, Math.max(0, 0.75 * room - P - D))
    let laid = layOut(more)
    if (more > 0) {
      const need = Math.min(more, softplus(laid.fall + more + P - LIP_PHILTRUM - LIP_FALL, 2))
      if (need < more - 0.25) {
        more = need
        laid = layOut(more)
      }
    }
    const { curve, ySide, fall } = laid
    const { ySplit, yJoin, xJoin, xLobe } = curve
"""
assert "const lineY" not in old_a and "faceEdge" in old_a and "const fall = yJoin - ySide" in old_a
s = s.replace(old_a, new_a)

rep("""            yTip: yNose,
""","""            yTip: yNose,
            philtrum: more,
""")

# 7. lipDisp
rep("""    const room = smin(0.9 * (L.yTip + L.noseSlope * (Math.sqrt(x * x + L.noseRound * L.noseRound) - L.noseRound) - yLine), L.yTop - yLine, 6)
""","""    // (Under a philtrum made longer the pads still part at the middle as they do under a short
    // one, and fill the room up to the nose from each curve's lowest point outward.)
    const gq = x < L.xLobe ? 1 - (x * x) / (L.xLobe * L.xLobe) : 0
    const room = smin(0.9 * (L.yTip - L.philtrum * gq * gq + L.noseSlope * (Math.sqrt(x * x + L.noseRound * L.noseRound) - L.noseRound) - yLine), L.yTop - yLine, 6)
""")
open(f,'w').write(s)
print('ok')
