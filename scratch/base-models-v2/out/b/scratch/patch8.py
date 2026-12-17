root = '/tmp/claude-0/s/720324897355/scratchpad/v2/wt/b/client/src/model/'
def between(s, start, end, new):
    assert s.count(start) == 1, (s.count(start), start[:60])
    i = s.index(start)
    j = s.index(end, i)
    return s[:i] + new + s[j:]
p = root + 'headModel.ts'
s = open(p).read()
def rep(old, new):
    global s
    assert s.count(old) == 1, (s.count(old), old[:70])
    s = s.replace(old, new)

s = between(s, """    // Front curve, from the split outward.
""", """    side.push({ z: zMC, theta: tMo })
""", """    // The line runs on to the mouth corner, which is usually lower (or higher) than the front
    // curve: over the last stretch before the corner, behind zEase, the whole line comes down
    // (or up) by `fall` to pass through it, level at both ends.
    const cornerPt = this.hull(zMC, tMo)
    // (Measured from the curve's height at the corner's own x, so the line passes through the
    // corner even where the head is narrower there than the curve is wide.)
    const ySide = cornerPt[1] + yJoin - lipFrontY(curve, Math.abs(cornerPt[0]))
    const fall = yJoin - ySide
    let zEase = zMC + 1e-3
    const lineY = (x: number, z: number) => lipFrontY(curve, x) - fall * (1 - smoothstep(zMC, zEase, z))

    // Front curve, from the split outward.
    // It ends early where the muzzle turns away to the side (seen from the front a narrow snout
    // runs out of front before the curve does); the side part carries on from there.
    const NF = 32
    const traceFront = () => {
      const front: SurfaceParam[] = []
      let xEnd = xJoin
      for (let k = 0; k <= NF; k++) {
        const t = k / NF
        const x = t <= 0.5 ? xLobe * Math.pow(2 * t, 1.5) : xLobe + (xJoin - xLobe) * (2 * t - 1)
        const xx = Math.max(0.01, x)
        let ya = lipFrontY(curve, x)
        let loc = this.frontLocate(xx, ya)
        if (fall !== 0 && loc.z < zEase) {
          // Behind zEase the line's height depends on how far back the surface is: find the
          // height at which the two agree, between no fall and all of it.
          let yb = ya - fall
          for (let it = 0; it < 12; it++) {
            const ym = (ya + yb) / 2
            loc = this.frontLocate(xx, ym)
            if (ym - lineY(x, loc.z) > 0 === fall > 0) ya = ym
            else yb = ym
          }
        }
        const q: SurfaceParam = { z: loc.z, theta: k === 0 ? Math.PI : Math.abs(loc.theta) }
        if (k > 2) {
          const prev = front[front.length - 1]
          if (q.z < prev.z - 6 || this.normal(q.z, q.theta)[2] < 0.25) break
        }
        front.push(q)
        xEnd = x
      }
      return { front, xEnd }
    }
    let { front, xEnd } = traceFront()
    {
      let zEnd = Infinity
      for (const q of front) zEnd = Math.min(zEnd, q.z)
      // A long way to the corner: the side alone takes up the fall. A short way: the outer
      // part of the front curve shares it (never the part between the two lobes), so the line
      // does not drop steeply at its end.
      const zLobe = front[Math.min(front.length - 1, NF / 2)].z
      zEase = Math.max(zEnd - 0.5, zMC + 1, Math.min(zMC + Math.max(20, 2.5 * Math.abs(fall)), zLobe))
      if (zEase > zEnd) ({ front, xEnd } = traceFront())
    }
    const nf = front.length - 1
    const join = front[nf]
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
          const q = this.hull(z, th)
          return q[1] - lineY(Math.abs(q[0]), q[2])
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
""")
rep("""            ...curve,
            yCorner,
            zCorner: zMC,
            zJoin,
""", """            ...curve,
            yCorner: ySide,
            zCorner: zMC,
            zJoin: zEase,
""")
rep("""    let fade = smoothstep(L.zCorner, lerp(L.zCorner, L.zFront, 0.6) + 6, z)
""", """    let fade = smoothstep(L.zCorner, Math.max(lerp(L.zCorner, L.zFront, 0.6) + 6, L.zCorner + 20), z)
""")
rep("""    const toFront = smoothstep(L.zCorner, L.zFront, z)
    const reach = lerp(L.rSide, L.rFront, toFront)
    if (b >= reach + L.roll || b <= -24) return 0
""", """    const toFront = smoothstep(L.zCorner, Math.max(L.zFront, L.zCorner + 20), z)
    const reach = lerp(L.rSide, L.rFront, toFront)
    if (b >= reach + L.roll || b <= -24) return 0
""")
rep("""  /** Along the side the line climbs from yCorner at zCorner to yJoin at zJoin. */
  yCorner: number
  zCorner: number
  zJoin: number
""", """  /** Toward the mouth corner the whole line comes down (or up) from the front curve's height, by yJoin - yCorner at zCorner and not at all from zJoin forward. */
  yCorner: number
  zCorner: number
  zJoin: number
""")
open(p, 'w').write(s)
print('ok')
