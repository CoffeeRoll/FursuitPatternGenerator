import type { HeadSurface } from '../src/model/headBase'

type P2 = [number, number]

/** Significant direction changes of a sequence (moves smaller than `tol` since the last turn ignored). */
function turns(v: number[], tol: number): number {
  let dir = 0
  let ext = v[0]
  let n = 0
  for (const x of v) {
    if (dir >= 0 && x > ext) ext = x
    else if (dir <= 0 && x < ext) ext = x
    if (dir >= 0 && x < ext - tol) { if (dir > 0) n++; dir = -1; ext = x }
    else if (dir <= 0 && x > ext + tol) { if (dir < 0) n++; dir = 1; ext = x }
  }
  return n
}

function segsCross(a: P2, b: P2, c: P2, d: P2): boolean {
  const o = (p: P2, q: P2, r: P2) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0
}

/**
 * Front-view sanity of the nose outline and the ":3" lip line (empty when fine). Nose: the right
 * half outline (top centre to bottom centre) widens once and narrows once (no bow-tie waist, no
 * neck), runs downwards (no island looping back up) and the whole outline does not cross itself.
 * Lip (corner to split): runs inwards, rises and falls at most twice (up to the join, down under
 * the pad, up into the split: no extra peaks or spikes), has no jumps, and the split is under the nose.
 */
export function noseLipSanity(h: HeadSurface): string[] {
  const bad: string[] = []
  const half: P2[] = h.noseOutline().map(([t, v]) => { const q = h.evalUV(t, v); return [Math.abs(q[0]), q[1]] })
  const xs = half.map((q) => q[0])
  const ys = half.map((q) => q[1])
  if (turns(xs, 0.5) > 1) bad.push(`noseWaist${turns(xs, 0.5)}`)
  if (turns(ys, 0.8) > 0) bad.push('noseLoop')
  const full: P2[] = [...half, ...half.slice(1, -1).reverse().map(([x, y]): P2 => [-x, y])]
  let cross = 0
  for (let i = 0; i < full.length; i++)
    for (let j = i + 2; j < full.length; j++) {
      if (i === 0 && j === full.length - 1) continue
      if (segsCross(full[i], full[(i + 1) % full.length], full[j], full[(j + 1) % full.length])) cross++
    }
  if (cross) bad.push(`noseCross${cross}`)
  const lip: P2[] = h.lip.params.map((s) => { const q = h.point(s.z, s.theta); return [Math.abs(q[0]), q[1]] })
  if (turns(lip.map((q) => -q[0]), 0.6) > 0) bad.push('lipBack')
  const ty = turns(lip.map((q) => q[1]), 0.6)
  if (ty > 2) bad.push(`lipPeaks${ty}`)
  const st = lip.slice(1).map((q, i) => Math.hypot(q[0] - lip[i][0], q[1] - lip[i][1]))
  // A jump: one step far longer than both neighbours (the samples are even within a key span).
  for (let i = 1; i + 1 < st.length; i++) if (st[i] > 3 && st[i] > 3 * Math.max(st[i - 1], st[i + 1])) { bad.push('lipJump'); break }
  if (lip[lip.length - 1][1] > Math.min(...ys) + 0.5) bad.push('lipOverNose')
  return bad
}
