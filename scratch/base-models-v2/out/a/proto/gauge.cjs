// Prototype of the nose planform gauge: p-norm of three half-planes blended with an ellipse.
function makeGauge(s, opts = {}) {
  const p = opts.p ?? 4
  const Wt = opts.Wt ?? 1.0      // top half width of the sharp triangle
  const Ht = opts.Ht ?? 1.6      // its height
  const wExp = opts.wExp ?? 2
  const w = 1 - Math.pow(1 - s, wExp)
  // incentre of the triangle (apex at (0,0), top edge at y = Ht)
  const len = Math.hypot(Wt, Ht)
  const rho = (Wt * Ht) / (Wt + len)            // inradius: area / semi-perimeter = (Wt*Ht) / (Wt + len)
  const cy = Ht - rho
  const pos = (v) => (v > 0 ? v : 0)
  const gT = (a, b) => {
    // b measured from the incentre
    const lt = b / rho
    const lr = (Ht * a - Wt * (b + cy)) / len / rho + 0 // distance from point to the right edge, outward positive ... at centre = -rho
    const lrn = (Ht * a - Wt * (b + cy)) / (len * rho) + 1
    const lln = (-Ht * a - Wt * (b + cy)) / (len * rho) + 1
    void lr
    const q = Math.pow(pos(lt), p) + Math.pow(pos(lrn), p) + Math.pow(pos(lln), p)
    return Math.pow(q, 1 / p)
  }
  const gE = (a, b) => Math.hypot(a, b)
  const g0 = (a, b) => (1 - w) * gE(a, b) + w * gT(a, b)
  // extents
  let amax = 0, bmin = Infinity, bmax = -Infinity
  const pts = []
  for (let i = 0; i < 720; i++) {
    const t = (2 * Math.PI * i) / 720
    const ux = Math.sin(t), uy = Math.cos(t)
    const g = g0(ux, uy)
    const x = ux / g, y = uy / g
    pts.push([x, y])
    amax = Math.max(amax, Math.abs(x)); bmin = Math.min(bmin, y); bmax = Math.max(bmax, y)
  }
  return { g0, pts, amax, bmin, bmax }
}
function tri(pts, bmin, bmax) {
  const widthAt = (y) => {
    let wd = 0
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length]
      if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue
      const x = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])
      wd = Math.max(wd, Math.abs(x))
    }
    return 2 * wd
  }
  return 1 - widthAt(bmin + 0.25 * (bmax - bmin)) / widthAt(bmin + 0.75 * (bmax - bmin))
}
for (const opts of [{ p: 3, Ht: 1.6 }, { p: 4, Ht: 1.6 }, { p: 4, Ht: 1.3 }, { p: 4, Ht: 2 }, { p: 5, Ht: 1.6 }, { p: 3, Ht: 2.0 }, { p: 6, Ht: 1.6 },{ p: 4, Ht: 1.6, wExp: 1 },{ p: 4, Ht: 1.6, wExp: 1.5 }]) {
  let row = JSON.stringify(opts).padEnd(28)
  for (const s of [0, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.85, 1]) {
    const G = makeGauge(s, opts)
    row += ` s${s}:${tri(G.pts, G.bmin, G.bmax).toFixed(2)}`
  }
  const G = makeGauge(1, opts)
  // where the widest point sits (fraction of height from the bottom) and the centre position
  let iw = 0
  G.pts.forEach((q, i) => { if (Math.abs(q[0]) > Math.abs(G.pts[iw][0])) iw = i })
  row += `  widest@${((G.pts[iw][1] - G.bmin) / (G.bmax - G.bmin)).toFixed(2)} centre@${((0 - G.bmin) / (G.bmax - G.bmin)).toFixed(2)} aspect(H/W)=${((G.bmax - G.bmin) / (2 * G.amax)).toFixed(2)}`
  console.log(row)
}
