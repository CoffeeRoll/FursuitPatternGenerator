// Critic scratch: corner radii of the nose plan (unit box, half-width = half-height = 1).
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { nosePlan, triangularity } from '../src/model/noseShape'

function radii(o: [number, number][]) {
  // closed outline; curvature radius from three points spaced k apart
  const n = o.length
  const R = (i: number, k: number) => {
    const a = o[(i - k + n) % n], b = o[i], c = o[(i + k) % n]
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ca = Math.hypot(a[0] - c[0], a[1] - c[1])
    const area2 = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    return { r: (ab * bc * ca) / (2 * Math.abs(area2) || 1e-12), sign: Math.sign(area2) }
  }
  return { n, R }
}

it('plan', () => {
  const lines: string[] = []
  for (const s of [0, 0.3, 0.6, 0.725, 0.85, 1]) {
    const p = nosePlan(s)
    const yAt = (X: number) => { // lower branch of gauge = 1 at this X
      let lo = -1.5, hi = -1.5
      // walk up from below until inside
      for (let y = -1.5; y < 1; y += 0.002) if (p.gauge(X, y) <= 1) { hi = y; lo = y - 0.002; break }
      for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (p.gauge(X, m) <= 1) hi = m; else lo = m }
      return hi
    }
    const xAt = (Y: number) => { // right branch of gauge = 1 at this Y
      let lo = 0, hi = 1.5
      for (let k = 0; k < 50; k++) { const m = (lo + hi) / 2; if (p.gauge(m, Y) <= 1) lo = m; else hi = m }
      return lo
    }
    const y0 = yAt(0)
    const R = (X: number) => (X * X) / (2 * (yAt(X) - y0))
    // side slope well above the tip: dX/dY between Y = -0.6 and -0.2 -> half-angle of the wedge
    const half = (Math.atan2(xAt(-0.2) - xAt(-0.6), 0.4) * 180) / Math.PI
    // top corner: smallest radius of curvature along the right branch for Y in 0.2..0.98 (three-point circle, dY = 0.02)
    let rC = Infinity, yC = 0
    for (let Y = 0.2; Y < 0.97; Y += 0.01) {
      const a: [number, number] = [xAt(Y - 0.03), Y - 0.03], b: [number, number] = [xAt(Y), Y], c: [number, number] = [xAt(Y + 0.03), Y + 0.03]
      const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ca = Math.hypot(a[0] - c[0], a[1] - c[1])
      const ar = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
      const r = (ab * bc * ca) / (2 * ar || 1e-12)
      if (r < rC) { rC = r; yC = Y }
    }
    // side straightness: max bulge of the side between Y=-0.8 and Y=0.3 relative to the chord (positive = bows out)
    const x1 = xAt(-0.8), x2 = xAt(0.3)
    let bow = 0
    for (let Y = -0.8; Y <= 0.3; Y += 0.05) { const chord = x1 + ((x2 - x1) * (Y + 0.8)) / 1.1; const dv = xAt(Y) - chord; if (Math.abs(dv) > Math.abs(bow)) bow = dv }
    lines.push(`shape ${s}: tip y ${y0.toFixed(3)} tipRadius@0.02 ${R(0.02).toFixed(3)} @0.05 ${R(0.05).toFixed(3)} @0.1 ${R(0.1).toFixed(3)} (units of half-width) wedge half-angle ${half.toFixed(0)} deg, top-corner min radius ${rC.toFixed(3)} at Y ${yC.toFixed(2)}, side bow ${bow.toFixed(3)}, w(-0.5) ${xAt(-0.5).toFixed(2)} w(0.5) ${xAt(0.5).toFixed(2)} tri ${triangularity(p.outline).toFixed(2)}`)
  }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
})
