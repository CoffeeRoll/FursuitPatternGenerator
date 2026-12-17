import sys
root = '/tmp/claude-0/s/720324897355/scratchpad/v2/wt/b/client/src/model/'
def sub(path, old, new, count=1):
    s = open(path).read()
    if s.count(old) != count:
        print('MISMATCH', path, repr(old[:70]), s.count(old)); sys.exit(1)
    s = s.replace(old, new)
    open(path, 'w').write(s)
hm = root + 'headModel.ts'

# front tracing carries on past the curve while the snout faces forward
sub(hm, """    // Front curve, from the split outward.
    // It ends early where the muzzle turns away to the side (seen from the front a narrow snout
    // runs out of front before the curve does); the side part carries on from there.
    const NF = 32
    const traceFront = () => {
      const front: SurfaceParam[] = []
      let xEnd = xJoin
      for (let k = 0; k <= NF; k++) {
        const t = k / NF
        const x = t <= 0.5 ? xLobe * Math.pow(2 * t, 1.5) : xLobe + (xJoin - xLobe) * (2 * t - 1)
        const xx = Math.max(0.01, x)""", """    // Front curve, from the split outward.
    // It ends early where the muzzle turns away to the side (seen from the front a narrow snout
    // runs out of front before the curve does); the side part carries on from there. Where the
    // curve is narrower than the front of the snout, the line is followed on outward the same
    // way (level, past xJoin) until the snout does turn away: across a front that leans back,
    // slices along the head run nearly along the line and cannot find it reliably.
    const NF = 32
    const stepOut = clamp((xJoin - xLobe) / (NF / 2), 1.5, 4)
    const traceFront = () => {
      const front: SurfaceParam[] = []
      let xEnd = xJoin
      for (let k = 0; k <= NF + 40; k++) {
        const t = k / NF
        const x = k > NF ? xJoin + (k - NF) * stepOut : t <= 0.5 ? xLobe * Math.pow(2 * t, 1.5) : xLobe + (xJoin - xLobe) * (2 * t - 1)
        const xx = Math.max(0.01, x)""")
sub(hm, """        if (k > 2) {
          const prev = front[front.length - 1]
          if (q.z < prev.z - 6 || this.normal(q.z, q.theta)[2] < 0.25) break
        }
        front.push(q)
        xEnd = x
      }
      return { front, xEnd }
    }""", """        if (k > 2) {
          const prev = front[front.length - 1]
          if (q.z < prev.z - 6 || this.normal(q.z, q.theta)[2] < 0.25) break
          if (k > NF && (q.z < zMC + 6 || q.theta <= prev.theta - 0.6)) break
        }
        front.push(q)
        if (k <= NF) xEnd = x
      }
      return { front, xEnd }
    }""")
# side: never further under the snout than a little past where the line starts and ends
sub(hm, """      let last = join.theta
      const M = 48""", """      let last = join.theta
      // A corner far below the lip (a snout set high on the face) would take the line under the
      // chin and back out: it keeps to the side instead, a little off its true height there.
      const under = Math.max(join.theta, tMo) + 0.35
      const M = 48""")
sub(hm, """        if (best < 0) best = clamp(this.sideLocate(z, lineY(xJoin, z)), 0.3 * Math.PI, Math.PI)
        side.push({ z, theta: best })""", """        if (best < 0) best = clamp(this.sideLocate(z, lineY(xJoin, z)), 0.3 * Math.PI, Math.PI)
        best = Math.min(best, under)
        side.push({ z, theta: best })""")
# monotone filter after resampling
sub(hm, """    params[0] = { z: zMC, theta: tMo }
    params[N - 1] = { z: params[N - 1].z, theta: Math.PI }

    // Pads and tuck.""", """    params[0] = { z: zMC, theta: tMo }
    params[N - 1] = { z: params[N - 1].z, theta: Math.PI }
    const lipLine = { params, frontStart, lobe }

    // Pads and tuck.""")
sub(hm, """        : null
    return { params, frontStart, lobe }
  }

  /**
   * Upper lip shape at a point of the sculpted volume, as a height along its normal.""", """        : null
    return this.steadyLip(lipLine)
  }

  /**
   * Leaves out the samples of a lip line that step back: seen from the side its back part must
   * run steadily forward, and seen from the front its front part steadily inward. On a well
   * formed head nothing is left out; at a slider's extreme the surface can fold where the snout
   * meets the face, and a line that zigzags across the fold would cut the pieces along it to
   * shreds.
   */
  private steadyLip(line: LipLine): LipLine {
    const { params, frontStart, lobe } = line
    const n = params.length
    const keep: number[] = [0]
    let zLast = this.point(params[0].z, params[0].theta)[2]
    let xLast = Infinity
    for (let i = 1; i < n; i++) {
      const q = this.point(params[i].z, params[i].theta)
      if (i < frontStart) {
        if (q[2] <= zLast + 1e-3) continue
        zLast = q[2]
      } else if (i < n - 1) {
        if (q[0] >= xLast - 1e-3 || q[0] <= 1e-3) continue
        xLast = q[0]
      }
      keep.push(i)
    }
    if (keep.length === n || keep.length < 8) return line
    // Indices of the first kept sample at or after the old ones.
    const at = (old: number) => {
      let k = 0
      while (k < keep.length - 1 && keep[k] < old) k++
      return k
    }
    const m = keep.length
    const fs = clamp(at(frontStart), 1, m - 3)
    return { params: keep.map((i) => params[i]), frontStart: fs, lobe: clamp(at(lobe), fs + 1, m - 2) }
  }

  /**
   * Upper lip shape at a point of the sculpted volume, as a height along its normal.""")
print('ok')
