p='src/model/headModel.ts'
s=open(p,encoding='utf-8').read()
def rep(old,new):
    global s
    assert s.count(old)==1, ('count %d: ' % s.count(old))+old[:80]
    s=s.replace(old,new)

i0=s.index("  // ------------------------------------------------------------ upper lip")
i1=s.index("  /** The ray-marched tables, to rebuild this model elsewhere with `new HeadModel(params, tables)`. */")
lip = r'''  // ------------------------------------------------------------ nose
  /**
   * Where a point is on the nose pad: 1 on its edge, less inside, more outside (9 well away).
   *
   * The pad's outline is drawn in the plane square to the nose's axis (X across, Y up that
   * plane), so seen along the axis the nose is exactly its outline however the snout curves
   * under it. Everything on a line along the axis shares one value: the pad is the snout's
   * surface moved out along the axis by a thickness that depends on this gauge alone, which is
   * why the painted nose and the sculpted one cannot drift apart.
   */
  private noseGaugeAt(x: number, y: number, z: number, box: number): number {
    const n = this.nosePad
    if (!n) return 9
    const X = x / n.W
    if (X >= box || X <= -box) return 9
    const dy = y - n.qy
    const dz = z - n.qz
    const Y = (dy * n.cos - dz * n.sin - n.offset) / n.H
    if (Y >= box || Y <= -box) return 9
    let g = n.plan.gauge(X, Y)
    const deep = -(dz * n.cos + dy * n.sin) - n.deep
    if (deep > 0 || y < n.yLow) {
      const a = Math.max(0, deep) / n.fade
      const b = Math.max(0, n.yLow - y) / 10
      g = Math.sqrt(g * g + a * a + b * b)
    }
    return g
  }

  /** Thickness of the nose pad along the nose's axis at a point in space (mm; 0 off the nose). */
  private noseLift(x: number, y: number, z: number): number {
    const g = this.noseGaugeAt(x, y, z, 1)
    if (g >= 1) return 0
    if (g > PAD_G1) return this.nosePad!.T * PAD_K * (1 - g) * (1 - g)
    const u = g / PAD_G1
    return this.nosePad!.T * (1 - PAD_Q * u * u * Math.sqrt(u))
  }

  /** 1 on the nose's edge, less on the nose, more off it (9 well away), for a point on the surface. */
  noseGauge(q: Vec3): number {
    return this.noseGaugeAt(q[0], q[1], q[2], 1.5)
  }

  /** The nose's size and facing as built: half-width and half-height seen along its axis, thickness, and the axis's tilt above straight ahead (radians). */
  get noseFrame(): { halfWidth: number; halfHeight: number; thickness: number; tilt: number } {
    const n = this.nosePad!
    return { halfWidth: n.W, halfHeight: n.H, thickness: n.T, tilt: Math.atan2(n.sin, n.cos) }
  }

  /** Walks back from the front pole along each meridian to the nose's edge (see `noseRim`). */
  private traceNoseRim(): Float64Array {
    const n = this.nosePad!
    const rim = new Float64Array(NOSE_RIM_N + 1)
    // Far enough back to pass the top corners of the widest nose.
    const span = Math.min(this.zFront - this.zBack, this.zFront - (n.qz - (n.offset + n.H) * n.sin - n.deep * n.cos) + 4)
    const K = 80
    for (let i = 0; i <= NOSE_RIM_N; i++) {
      const th = (Math.PI * i) / NOSE_RIM_N
      // Steps of s^2 in z are even steps along the surface near the pole, where it faces forward.
      const off = (s: number) => {
        const q = this.hull(this.zFront - span * s * s, th)
        return this.noseGaugeAt(q[0], q[1], q[2], 1.5) >= 1
      }
      let a = 0
      let b = 1
      for (let k = 1; k <= K; k++) {
        if (off(k / K)) {
          b = k / K
          break
        }
        a = k / K
      }
      for (let it = 0; it < 22 && a < b; it++) {
        const mid = (a + b) / 2
        if (off(mid)) b = mid
        else a = mid
      }
      rim[i] = this.zFront - span * b * b
    }
    return rim
  }

  // ------------------------------------------------------------ upper lip
  /**
   * The upper lip line, drawn the way it reads from the front: the lip splits a philtrum's
   * length below the nose, each half curves down and out (the :3) and rises again, then the
   * line runs back along the side of the muzzle to the mouth corner. Also sets up the pads
   * above it and the tuck under it (see `lipDisp`).
   *
   * The line is where a smooth function of position, the height above the line (`lipHeight`),
   * is zero. The pads are built on that same function, so the crease follows the line exactly
   * and nothing depends on which bit of the line is nearest.
   */
  private buildLip(): LipLine {
    const p = this.p
    const zMC = this.zMouthCorner
    const tMo = THETA_MOUTH
    // The philtrum starts at the bottom tip of the nose.
    const yNose = this.hull(this.noseRim[NOSE_RIM_N], Math.PI)[1]
    // Room below the nose: down to the chin under the front half of the snout.
    let yFloor = Infinity
    for (let k = 0; k <= 24; k++) yFloor = Math.min(yFloor, this.point(lerp(this.zFront - 1, lerp(zMC, this.zFront, 0.5), k / 24), Math.PI)[1])
    const room = Math.max(6, yNose - yFloor)
    const P = Math.min(p.philtrumLength, 0.4 * room)
    const D = Math.min(p.lipCurve, Math.max(0, 0.75 * room - P))
    const ySplit = yNose - P
    const yJoin = ySplit - 0.3 * D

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
    const xJoin = Math.max(6, Math.min(1.1 * p.noseWidth * p.lipWidth, 0.95 * faceEdge(yJoin)))
    // The bottom of each curve must still be on the front of the snout at its own height.
    const xLobe = Math.max(3, Math.min(0.5 * p.noseWidth * p.lipWidth, 0.55 * xJoin, 0.8 * faceEdge(ySplit - D)))
    const curve: LipCurve = { ySplit, drop: D, xLobe, xJoin, yJoin, peak: clamp(0.2 * xLobe, 1.5, 4) }

    // Front curve, from the split outward.
    // It ends early where the muzzle turns away to the side (seen from the front a narrow snout
    // runs out of front before the curve does); the side part carries on from there.
    const front: SurfaceParam[] = []
    const NF = 32
    let xEnd = xJoin
    for (let k = 0; k <= NF; k++) {
      const t = k / NF
      const x = t <= 0.5 ? xLobe * Math.pow(2 * t, 1.5) : xLobe + (xJoin - xLobe) * (2 * t - 1)
      const loc = this.frontLocate(Math.max(0.01, x), lipFrontY(curve, x))
      const q: SurfaceParam = { z: loc.z, theta: k === 0 ? Math.PI : Math.abs(loc.theta) }
      if (k > 2) {
        const prev = front[front.length - 1]
        if (q.z < prev.z - 6 || this.normal(q.z, q.theta)[2] < 0.25) break
      }
      front.push(q)
      xEnd = x
    }
    const nf = front.length - 1
    // Side: from the end of the front curve back to the mouth corner. The line's height eases
    // from the corner's up to the front curve's, level at both ends; the front curve is all
    // ahead of zJoin, so there the line is the front curve alone.
    const join = front[nf]
    const yCorner = this.point(zMC, tMo)[1]
    let zJoin = join.z
    for (const q of front) zJoin = Math.min(zJoin, q.z)
    zJoin = Math.max(zJoin - 0.5, zMC + 1)
    const lineY = (x: number, z: number) => lipFrontY(curve, x) - yJoin + lerp(yCorner, yJoin, smoothstep(zMC, zJoin, z))
    const side: SurfaceParam[] = [{ z: zMC, theta: tMo }]
    const NS = 24
    if (join.z > zMC + 4) {
      for (let k = 1; k < NS; k++) {
        const z = lerp(zMC, join.z, k / NS)
        // Where the snout is still narrower than the curve is wide, the line's height depends
        // on how far out the surface is: settle the two against each other.
        let y = lineY(xJoin, z)
        let th = tMo
        for (let it = 0; it < 4; it++) {
          th = clamp(this.sideLocate(z, y), Math.PI / 2, Math.PI)
          const yn = lineY(Math.abs(this.point(z, th)[0]), z)
          if (Math.abs(yn - y) < 0.05) break
          y = yn
        }
        side.push({ z, theta: th })
      }
    }
    const raw = [...side, ...front.slice().reverse()]
    const rawPts = raw.map((q) => this.hull(q.z, q.theta))

    // Resample evenly along the line.
    const arc = [0]
    for (let i = 1; i < rawPts.length; i++) arc.push(arc[i - 1] + dist3(rawPts[i], rawPts[i - 1]))
    const total = arc[arc.length - 1]
    const N = 72
    const params: SurfaceParam[] = []
    let frontStart = 0
    let lobe = 0
    const sJoin = arc[side.length]
    const sLobe = arc[raw.length - 1 - Math.min(nf, Math.round(NF / 2))]
    for (let k = 0; k < N; k++) {
      const s = (total * k) / (N - 1)
      let i = 1
      while (i < arc.length - 1 && arc[i] < s) i++
      const t = clamp((s - arc[i - 1]) / Math.max(1e-9, arc[i] - arc[i - 1]), 0, 1)
      const a = raw[i - 1]
      const b = raw[i]
      params.push({ z: lerp(a.z, b.z, t), theta: lerp(a.theta, b.theta, t) })
      if (s <= sJoin + 1e-9) frontStart = k
      if (s <= sLobe + 1e-9) lobe = k
    }
    params[0] = { z: zMC, theta: tMo }
    params[N - 1] = { z: params[N - 1].z, theta: Math.PI }

    // Pads and tuck.
    // 5 mm at the default 0.5: fur lies over that without darts; puffier pads need stretchy fur.
    // Narrow lips (short curves on a slim snout) get lower pads, which would otherwise be too
    // curved across for the fur.
    const amp = p.lipPuff * 10 * Math.min(1, xEnd / 25)
    const rSide = 0.45 * this.hm0
    // Tall enough that the pad's roll-off stays gentle (its tightest radius is about 11 mm).
    const rFront = Math.max(12, 1.3 * (P + D) + 4, Math.sqrt(54 * amp))
    let x1 = 0
    let y0 = Infinity
    let y1 = -Infinity
    for (const q of params) {
      const pt = this.hull(q.z, q.theta)
      x1 = Math.max(x1, pt[0])
      y0 = Math.min(y0, pt[1])
      y1 = Math.max(y1, pt[1])
    }
    // The nose's lower edge seen from the front, as a rounded V that stays below the real edge:
    // the pads stop short of it.
    let xWide = 0
    let iWide = NOSE_RIM_N
    const rimPt = (i: number) => this.hull(this.noseRim[i], (Math.PI * i) / NOSE_RIM_N)
    for (let i = NOSE_RIM_N; i >= 0; i--) {
      const q = rimPt(i)
      if (q[0] > xWide) {
        xWide = q[0]
        iWide = i
      }
    }
    let noseSlope = Infinity
    for (let i = NOSE_RIM_N - 1; i >= iWide; i--) {
      const q = rimPt(i)
      if (q[0] > 0.35 * xWide) noseSlope = Math.min(noseSlope, (q[1] - yNose) / q[0])
    }
    const reach = Math.max(rSide, rFront)
    this.lipShape =
      amp > 0.05
        ? {
            ...curve,
            yCorner,
            zCorner: zMC,
            zJoin,
            zFront: this.hull(join.z, join.theta)[2],
            rSide,
            rFront,
            amp,
            tuck: 0.3 * amp + 0.6 * Math.min(1, amp),
            yTip: yNose,
            noseSlope: Number.isFinite(noseSlope) ? clamp(noseSlope, 0.15, 4) : 1,
            noseRound: Math.max(1, 0.3 * xWide),
            zCap: this.zFront - 2.5,
            box: { x1: x1 + reach, y0: y0 - 24, y1: y1 + reach + LIP_STEP, z0: zMC - 4 },
          }
        : null
    return { params, frontStart, lobe }
  }

  /**
   * Upper lip shape at a point of the sculpted volume, as a height along its normal.
   *
   * Everything is a smooth function of the height b above the lip line. The pad is fullest at
   * the line and rolls off evenly above it (half a cosine wave), so the upper lip hangs plump
   * over the lower one; across the line the surface steps down to the lower lip, which sits in
   * a little and eases back out below. Where the nose is close above (between the two curves,
   * under its tip) the pad is scaled down as a whole, lower and shorter alike, which leaves the
   * philtrum as a soft groove. Lower along the side of the muzzle, fading out at the mouth corner.
   */
  private lipDisp(q: Vec3): number {
    const L = this.lipShape
    if (!L) return 0
    const x = Math.abs(q[0])
    const { box } = L
    if (x > box.x1 || q[1] < box.y0 || q[1] > box.y1 || q[2] < box.z0) return 0
    const z = q[2]
    const fade = smoothstep(L.zCorner, lerp(L.zCorner, L.zFront, 0.6) + 6, z)
    if (fade <= 0) return 0
    const yLine = lipFrontY(L, x) - L.yJoin + lerp(L.yCorner, L.yJoin, smoothstep(L.zCorner, L.zJoin, z))
    const b = q[1] - yLine
    const toFront = smoothstep(L.zCorner, L.zFront, z)
    const reach = lerp(L.rSide, L.rFront, toFront)
    if (b >= reach + LIP_STEP || b <= -24) return 0
    const step = smoothstep(-LIP_STEP, LIP_STEP, b)
    let disp = 0
    if (step > 0) {
      // Room up to the nose: with less than the pad's full reach, the whole pad shrinks.
      const room = L.yTip + L.noseSlope * (Math.sqrt(x * x + L.noseRound * L.noseRound) - L.noseRound) - yLine
      const size = smin((0.9 * room) / reach, 1, 0.3)
      if (size > 0.02) {
        const u = (b - LIP_STEP) / (size * reach)
        if (u < 1) {
          const c = u <= 0 ? 1 : Math.cos((Math.PI / 2) * u)
          let pad = L.amp * lerp(0.45, 1, toFront) * size * size * c * c * step
          // Never onto the nose itself.
          const g = this.noseGaugeAt(q[0], q[1], z, 1.5)
          if (g < 1.15) pad *= smoothstep(1, 1.15, g)
          disp += pad
        }
      }
    }
    if (step < 1) {
      const v = b < -LIP_STEP ? (b + LIP_STEP) / 9 : 0
      disp -= L.tuck * (0.35 + 0.65 * smoothstep(0, L.xLobe, x)) * (1 - step) * Math.exp(-v * v)
    }
    disp *= fade
    // The nose stays the front of the head: the pads stop short of it.
    const cap = L.zCap - z
    if (disp > cap - 6) disp -= softplus(disp - cap, 0.8)
    return disp
  }

'''
s=s[:i0]+lip+s[i1:]

rep("""  private muz(x: number, y: number, z: number): number {
    const s = z - this.zFace""","""  private muz(x: number, y: number, z: number): number {
    // The nose pad is the snout itself, moved out along the nose's axis by the pad's thickness.
    const lift = this.noseLift(x, y, z)
    if (lift > 0) {
      y -= lift * this.noseSin
      z -= lift * this.noseCos
    }
    const s = z - this.zFace""")
rep("""    // Front face, sloping back below the nose for the chin.
    const rc = this.recede
    const dF = (z - this.zTip0 + rc * softplus(this.yRecede - y, 8)) / Math.sqrt(1 + rc * rc)
    d = roundMax(d, dF, this.rTip)
    d = roundMax(d, this.zM0 - z, 0.4 * this.C)
    return d
  }

  private noseField(x: number, y: number, z: number): number {
    const n = this.nose!
    const yn = clamp((y - n.cy) / n.ry, -1, 1)
    const wx = 1 + this.noseTri * 0.38 * yn
    return ellipsoid(x / wx, y - n.cy, z - n.cz, n.rx, n.ry, n.rz)
  }
""","""    // Front face: upright at the nose corner, leaning back a little below it (the upper lip),
    // then sloping back for the chin. Divided by its own steepness so it stays a distance.
    const rc = Math.max(0, this.recede - this.lean)
    const lean = this.lean * softplusD(this.yLean - y, LEAN_SOFT)
    let slope = this.lean * spSlope
    const chin = rc * softplusD(this.yRecede - y, 8)
    slope += rc * spSlope
    const dF = (z - this.zTip0 + lean + chin) / Math.sqrt(1 + slope * slope)
    d = roundMax(d, dF, this.tipRadius(x, y))
    d = roundMax(d, this.zM0 - z, 0.4 * this.C)
    return d
  }

  /** Fillet radius of the snout's front edge: rTip, tighter on the top corner under the nose. */
  private tipRadius(x: number, y: number): number {
    const k = this.seat
    if (!k) return this.rTip
    const ax = x < 0 ? -x : x
    if (ax >= k.x1 || y <= k.y0) return this.rTip
    return this.rTip - k.cut * (1 - smoothstep(k.x0, k.x1, ax)) * smoothstep(k.y0, k.y1, y)
  }
""")
rep("""    if (t) d = smin(d, ellipsoid(ax - t.cx, y - t.cy, z - t.cz, t.rx, t.ry, t.rz), this.kTuft)
    if (this.nose) d = smin(d, this.noseField(x, y, z), 10)
    return d""","""    if (t) d = smin(d, ellipsoid(ax - t.cx, y - t.cy, z - t.cz, t.rx, t.ry, t.rz), this.kTuft)
    return d""")
open(p,'w',encoding='utf-8').write(s)
print('ok')
