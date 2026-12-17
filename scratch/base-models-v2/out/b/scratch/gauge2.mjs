// Planform family: G = (1-beta)*circle + beta*p-norm triangle (with arched top), bbox-normalised
function makeGauge(beta, p, A, B, Cw, arch) {
  const raw = (X, Y) => {
    const e1 = Math.max(0, (Y + arch * X * X) / B)
    const e2 = Math.max(0, ((B + A) * X - Cw * Y) / (Cw * A))
    const e3 = Math.max(0, (-(B + A) * X - Cw * Y) / (Cw * A))
    const gt = Math.pow(e1 ** p + e2 ** p + e3 ** p, 1 / p)
    return (1 - beta) * Math.hypot(X, Y) + beta * gt
  }
  // outline by bisection along rays (arch breaks homogeneity)
  const N = 720
  const pts = []
  for (let i = 0; i <= N; i++) {
    const a = (2 * Math.PI * i) / N - Math.PI / 2
    let lo = 0, hi = 4
    for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (raw(m * Math.cos(a), m * Math.sin(a)) < 1) lo = m; else hi = m }
    pts.push([lo * Math.cos(a), lo * Math.sin(a)])
  }
  let xm = 0, y0 = Infinity, y1 = -Infinity
  for (const q of pts) { xm = Math.max(xm, Math.abs(q[0])); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]) }
  const ym = (y0 + y1) / 2, yh = (y1 - y0) / 2
  return pts.map((q) => [q[0] / xm, (q[1] - ym) / yh])
}
function widthAt(pts, y) {
  let w = 0
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i], b = pts[i + 1]
    if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue
    const x = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])
    w = Math.max(w, Math.abs(x))
  }
  return w
}
const tri = (pts) => 1 - widthAt(pts, -0.5) / widthAt(pts, 0.5)
// min radius of curvature of the outline (normalised units)
function minRad(pts) {
  let m = Infinity, where = 0
  for (let i = 1; i + 1 < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1]
    const ab = Math.hypot(b[0] - a[0], b[1] - a[1]), bc = Math.hypot(c[0] - b[0], c[1] - b[1]), ca = Math.hypot(a[0] - c[0], a[1] - c[1])
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2
    const R = area < 1e-12 ? Infinity : (ab * bc * ca) / (4 * area)
    if (R < m) { m = R; where = b[1] }
  }
  return [m, where]
}
for (const [p, A, B, Cw, arch] of [[4, 1, 1, 1, 0], [5, 1, 1, 1, 0], [6, 1, 1, 1, 0], [6, 1, 1, 1, 0.12], [8, 1, 1, 1, 0.12], [5, 1, 1, 1, 0.12], [5, 1.15, 1, 1, 0.1], [6, 1.2, 0.9, 1, 0.15]]) {
  const row = []
  for (const beta of [0, 0.3, 0.5, 0.67, 0.77, 0.9, 1]) {
    const pts = makeGauge(beta, p, A, B, Cw, arch)
    let yw = 0, wm = 0
    for (const q of pts) if (Math.abs(q[0]) > wm) { wm = Math.abs(q[0]); yw = q[1] }
    const [R, at] = minRad(pts)
    row.push(`b${beta}: tri ${tri(pts).toFixed(2)} ywide ${yw.toFixed(2)} w(-.8) ${widthAt(pts, -0.8).toFixed(2)} w(.9) ${widthAt(pts, 0.9).toFixed(2)} minR ${R.toFixed(2)}@${at.toFixed(2)}`)
  }
  console.log(`p=${p} A=${A} B=${B} Cw=${Cw} arch=${arch}\n  ` + row.join('\n  '))
}
