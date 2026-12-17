p='src/model/headModel.ts'
s=open(p,encoding='utf-8').read()
def rep(old,new):
    global s
    assert s.count(old)==1, ('count %d: ' % s.count(old))+old[:90]
    s=s.replace(old,new)

# --- NosePad: lateral wrap + tip thinning
rep("""  /** ... and below this height, so it can never show on another part of the head. */
  yLow: number
}
""","""  /** ... and below this height, so it can never show on another part of the head. */
  yLow: number
  /**
   * The snout's top falls away to the sides (by `drop` at the snout's half-width `wrapW`), so an
   * outline drawn flat would sweep far back along the bridge at its top corners. Between yFace
   * and yBridge (up the pad's plane) the outline is let down toward the sides by `wrap` of that.
   */
  wrap: number
  wrapW: number
  yFace: number
  yBridge: number
  /** How much thinner the pad is at its bottom tip (0 = as thick as the rest). */
  thin: number
}
""")
rep("""    let g = n.plan.gauge(X, Y)
    const deep = -(dz * n.cos + dy * n.sin) - n.deep""","""    if (n.wrap > 0) {
      const xi = Math.min(0.96, Math.abs(x) / n.wrapW)
      const Yg = Y + n.wrap * (1 - Math.sqrt(1 - xi * xi)) * smoothstep(n.yFace, n.yBridge, Y)
      if (Yg >= box) return 9
      this.padY = Yg
    } else this.padY = Y
    let g = n.plan.gauge(X, this.padY)
    const deep = -(dz * n.cos + dy * n.sin) - n.deep""")
rep("""    const Y = (dy * n.cos - dz * n.sin - n.offset) / n.H
    if (Y >= box || Y <= -box) return 9
""","""    const Y = (dy * n.cos - dz * n.sin - n.offset) / n.H
    if (Y >= box || Y <= -box) return 9
""")
rep("""    const g = this.noseGaugeAt(x, y, z, 1)
    if (g >= 1) return 0
    if (g > PAD_G1) return this.nosePad!.T * PAD_K * (1 - g) * (1 - g)
    const u = g / PAD_G1
    return this.nosePad!.T * (1 - PAD_Q * u * u * Math.sqrt(u))
  }""","""    const g = this.noseGaugeAt(x, y, z, 1)
    if (g >= 1) return 0
    const n = this.nosePad!
    // Thinner toward the bottom tip, which runs out into the philtrum rather than ending in a beak.
    const T = n.thin > 0 ? n.T * (1 - n.thin * (1 - smoothstep(-1, 0.3, this.padY))) : n.T
    if (g > PAD_G1) return T * PAD_K * (1 - g) * (1 - g)
    const u = g / PAD_G1
    return T * (1 - PAD_Q * u * u * Math.sqrt(u))
  }""")
rep("""  private noseSin = 0
  private noseCos = 1
""","""  private noseSin = 0
  private noseCos = 1
  /** Height on the nose's outline (-1 tip .. 1 top) of the last point `noseGaugeAt` measured. */
  private padY = 0
""")
rep("""      const T = Math.min(2 + 0.9 * p.noseProtrusion, 0.7 * Math.min(W, H) + 2)""","""      const T = Math.min(1.5 + 0.6 * p.noseProtrusion, 0.6 * Math.min(W, H) + 1.5)""")
rep("""        fade: Math.max(10, 2.5 * T),
        yLow: seat.yTip - 4,
      }""","""        fade: Math.max(10, 2.5 * T),
        yLow: seat.yTip - 4,
        wrap: (NOSE_WRAP * hhTip * (1 - 0.6 * this.muzBox) * this.noseCos) / H,
        wrapW: this.wm0 * this.taper,
        yFace: (-seat.radius * this.noseSin - seat.offset) / H,
        yBridge: (seat.radius * Math.cos(seat.tilt + Math.atan(rise)) - seat.offset) / H,
        thin: 0.6 * (1 - Math.pow(1 - p.noseShape, 1.6)),
      }""")
rep("""/** Meridians the nose's edge is traced on (over theta 0..PI). */""","""/** How far the nose's top corners follow the snout down its sides (0 = outline drawn flat, 1 = top edge straight across the bridge). */
const NOSE_WRAP = 0.7
/** Meridians the nose's edge is traced on (over theta 0..PI). */""")

# --- lip: side tracing by marching back from the join
i0=s.index("    const lineY = (x: number, z: number) => lipFrontY(curve, x) - yJoin + lerp(yCorner, yJoin, smoothstep(zMC, zJoin, z))")
i1=s.index("    const raw = [...side, ...front.slice().reverse()]")
s=s[:i0]+"""    // (Shifted so the line passes through the corner even where the head is narrower there than the curve is wide.)
    const cornerPt = this.point(zMC, tMo)
    const ySide = yCorner + yJoin - lipFrontY(curve, Math.abs(cornerPt[0]))
    const lineY = (x: number, z: number) => lipFrontY(curve, x) - yJoin + lerp(ySide, yJoin, smoothstep(zMC, zJoin, z))
    const side: SurfaceParam[] = []
    const NS = 24
    if (join.z > zMC + 4) {
      // Walk back from the front curve, at each step taking the crossing nearest the last one:
      // where the snout is narrower than the curve is wide the line's height depends on how
      // far out the surface is, and a slice can cross it more than once.
      let last = join.theta
      const M = 48
      for (let k = NS - 1; k >= 1; k--) {
        const z = lerp(zMC, join.z, k / NS)
        const over = (th: number) => {
          const q = this.point(z, th)
          return q[1] - lineY(Math.abs(q[0]), z)
        }
        let best = -1
        let bestD = Infinity
        let gPrev = over(0.3 * Math.PI)
        for (let j = 1; j <= M; j++) {
          const th = Math.PI * (0.3 + (0.7 * j) / M)
          const g = over(th)
          if (gPrev > 0 !== g > 0) {
            let a = th - (0.7 * Math.PI) / M
            let b = th
            const up = gPrev > 0
            for (let it = 0; it < 18; it++) {
              const mid = (a + b) / 2
              if (over(mid) > 0 === up) a = mid
              else b = mid
            }
            const root = (a + b) / 2
            if (Math.abs(root - last) < bestD) {
              bestD = Math.abs(root - last)
              best = root
            }
          }
          gPrev = g
        }
        if (best < 0) best = clamp(this.sideLocate(z, lineY(xJoin, z)), 0.3 * Math.PI, Math.PI)
        side.push({ z, theta: best })
        last = best
      }
    }
    side.push({ z: zMC, theta: tMo })
    side.reverse()
"""+s[i1:]

# --- cap only the pad
rep("""          let pad = L.amp * lerp(0.45, 1, toFront) * size * size * c * c * step
          // Never onto the nose itself.
          const g = this.noseGaugeAt(q[0], q[1], z, 1.5)
          if (g < 1.15) pad *= smoothstep(1, 1.15, g)
          disp += pad""","""          let pad = L.amp * lerp(0.45, 1, toFront) * size * size * c * c * step * fade
          // Never onto the nose itself.
          const g = this.noseGaugeAt(q[0], q[1], z, 1.5)
          if (g < 1.15) pad *= smoothstep(1, 1.15, g)
          // The nose stays the front of the head: the pads stop short of it.
          const cap = Math.max(0, L.zCap - z)
          if (pad > cap - 6) pad -= softplus(pad - cap, 0.8) - softplus(-cap, 0.8)
          disp += pad""")
rep("""      disp -= L.tuck * (0.35 + 0.65 * smoothstep(0, L.xLobe, x)) * (1 - step) * Math.exp(-v * v)
    }
    disp *= fade
    // The nose stays the front of the head: the pads stop short of it.
    const cap = L.zCap - z
    if (disp > cap - 6) disp -= softplus(disp - cap, 0.8)
    return disp""","""      disp -= L.tuck * (0.35 + 0.65 * smoothstep(0, L.xLobe, x)) * (1 - step) * Math.exp(-v * v) * fade
    }
    return disp""")
open(p,'w',encoding='utf-8').write(s)
print('ok')
