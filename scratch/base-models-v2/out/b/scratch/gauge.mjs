// Explore the rounded-triangle gauge family: G = (1-beta) * ellipse + beta * p-norm triangle
function makeGauge(beta, p, A, B, Cw) {
  // sharp triangle: apex (0,-A), top edge Y=B, top corners (+-Cw, B)
  const raw = (X, Y) => {
    const e1 = Math.max(0, Y / B)
    const e2 = Math.max(0, ((B + A) * X - Cw * Y) / (Cw * A))
    const e3 = Math.max(0, (-(B + A) * X - Cw * Y) / (Cw * A))
    const gt = Math.pow(e1 ** p + e2 ** p + e3 ** p, 1 / p)
    const ge = Math.hypot(X, Y)
    return (1 - beta) * ge + beta * gt
  }
  // bbox of the outline r(phi) = 1/G(cos, sin)
  let xm = 0, y0 = Infinity, y1 = -Infinity
  const N = 720
  for (let i = 0; i < N; i++) {
    const a = (2 * Math.PI * i) / N
    const r = 1 / raw(Math.cos(a), Math.sin(a))
    const x = r * Math.cos(a), y = r * Math.sin(a)
    xm = Math.max(xm, Math.abs(x)); y0 = Math.min(y0, y); y1 = Math.max(y1, y)
  }
  const ym = (y0 + y1) / 2, yh = (y1 - y0) / 2
  // normalised gauge: bbox [-1,1]^2 ; note: shifting the origin breaks homogeneity, so keep the origin and only scale;
  return { raw, xm, y0, y1, ym, yh }
}
function outline(g, N = 720) {
  const pts = []
  for (let i = 0; i <= N; i++) {
    const a = (2 * Math.PI * i) / N
    const r = 1 / g.raw(Math.cos(a), Math.sin(a))
    pts.push([r * Math.cos(a) / g.xm, (r * Math.sin(a) - g.ym) / g.yh])
  }
  return pts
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
for (const [p, A, B, Cw] of [[3, 1, 1, 1], [4, 1, 1, 1], [3, 1.3, 1, 1.1], [4, 1.3, 1, 1.1], [3, 1.2, 0.8, 1.2], [4, 1.5, 0.8, 1.2], [3.5, 1.6, 0.7, 1.3], [5, 1.6, 0.7, 1.3]]) {
  const row = []
  for (const beta of [0, 0.25, 0.5, 0.75, 0.85, 1]) {
    const g = makeGauge(beta, p, A, B, Cw)
    const pts = outline(g)
    // widest point height and apex radius proxy: width at -0.9
    let yw = 0, wm = 0
    for (const q of pts) if (Math.abs(q[0]) > wm) { wm = Math.abs(q[0]); yw = q[1] }
    row.push(`b${beta}: tri ${tri(pts).toFixed(2)} ywide ${yw.toFixed(2)} w(-.8) ${widthAt(pts, -0.8).toFixed(2)} w(.9) ${widthAt(pts, 0.9).toFixed(2)} origin@${((0 - g.ym) / g.yh).toFixed(2)}`)
  }
  console.log(`p=${p} A=${A} B=${B} Cw=${Cw}\n  ` + row.join('\n  '))
}
