
// ================================================================ critic scratch 2 (review only)
it('critic2', () => {
  const OUT = process.env.OUT as string
  mkdirSync(OUT, { recursive: true })
  const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
  const allBases: string[] = []
  for (const st of ['toony', 'realistic'] as const) for (const p of sets[st]) allBases.push(`${st}:${p.id}`)
  const get = (b: string): any => {
    const [st, id] = b.split(':')
    return structuredClone(sets[st as 'toony' | 'realistic'].find((p) => p.id === id)!.design)
  }
  const log: string[] = []
  const say = (s: string) => { log.push(s); writeFileSync(`${OUT}/critic2.txt`, log.join('\n') + '\n') }
  const n1 = (x: unknown): string => (typeof x === 'number' && Number.isFinite(x) ? (Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) < 2 ? x.toFixed(2) : x.toFixed(1)) : String(x))
  const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
  const meshOf = (design: any) => Float32Array.from(appMesh(designHead(design)).pos as Float32Array)
  const moved = (a: Float32Array, b: Float32Array) => {
    if (a.length !== b.length) return NaN
    let m = 0
    for (let i = 0; i < a.length; i += 3) m = Math.max(m, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]))
    return m
  }
  const built = (design: any) => {
    const model: any = designHead(design)
    const regions = buildRegions(model, design)
    const am = appMesh(model)
    const nV = am.pos.length / 3
    const isNose = new Uint8Array(nV)
    for (let i = 0; i < nV; i++) {
      const u = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, am.uv[i * 2])), v = Math.max(am.uv[i * 2 + 1], 1e-5)
      if (v <= 0.5 && regions.nose.some((poly) => pointInPoly(u, v, poly))) isNose[i] = 1
    }
    const lipL: V3[] = model.lip.params.map((q: any) => model.point(q.z, q.theta) as V3)
    const lipR: V3[] = lipL.map((p) => [-p[0], p[1], p[2]])
    const ring: V3[] = []
    for (const poly of regions.nose) for (const r of poly) if (!ring.length) {
      for (const [u, v] of r) if (v > 1e-9) ring.push(model.evalUV(u, v) as V3)
      if (ring.length) ring.push(ring[0])
    }
    const met = metrics(model, am, isNose, [...lipL, ...lipR], ring)
    let thick = 0
    for (const th of [0, Math.PI / 2, Math.PI]) {
      const zE = model.noseEdgeZ(th)
      for (let i = 1; i <= 300; i++) {
        const z = model.zFront - ((model.zFront - (zE - 4)) * i) / 300
        const un = model.underNose(z, th)
        if (un) thick = Math.max(thick, dist(model.point(z, th) as V3, un.point as V3))
      }
    }
    return { w: met.noseWidthSeen, h: met.noseHeightSeen, tilt: met.noseTiltDeg, thick }
  }

  say('== mouth sliders stepped: largest movement of a viewport-mesh vertex against the previous step (mm); 0.00 = that step does nothing')
  for (const b of ['toony:ferret', 'toony:wolf', 'toony:cat', 'realistic:wolf']) for (const [k, lo, hi, st] of [['lipWidth', 0.5, 1.6, 0.1], ['philtrumLength', 0, 40, 4], ['lipCurve', 0, 30, 3]] as [string, number, number, number][]) {
    const out: string[] = []
    let prev: Float32Array | null = null
    for (let v = lo; v <= hi + 1e-9; v += st) {
      const d = get(b)
      d.params[k] = +v.toFixed(3)
      try {
        const pos = meshOf(d)
        out.push(`${n1(+v.toFixed(3))}:${prev ? n1(moved(pos, prev)) : '-'}`)
        prev = pos
      } catch { out.push(`${n1(v)}:ERR`) }
    }
    say(`${b} ${k} (default ${get(b).params[k]}) | ${out.join(' ')}`)
  }

  say('== all 24 bases: where the sliders stop responding (default muzzle)')
  say('base | noseWidth slider->built: default, +10, +20, 120 | noseProtrusion->pad thickness: default, 20, 35 | noseTilt->built tilt: 32, 45, 60 | lipWidth mesh movement 0.5->1.0, 1.0->1.6 | lipPuff mesh movement 0->0.5, 0.5->1')
  for (const b of allBases) {
    try {
      const p0 = get(b).params
      const wv = [p0.noseWidth, Math.min(120, p0.noseWidth + 10), Math.min(120, p0.noseWidth + 20), 120].map((v) => { const d = get(b); d.params.noseWidth = v; return `${n1(v)}->${n1(built(d).w)}` })
      const pv = [p0.noseProtrusion, 20, 35].map((v) => { const d = get(b); d.params.noseProtrusion = v; return `${n1(v)}->${n1(built(d).thick)}` })
      const tv = [32, 45, 60].map((v) => { const d = get(b); d.params.noseTilt = v; return `${v}->${n1(built(d).tilt)}` })
      const lw = [0.5, 1.0, 1.6].map((v) => { const d = get(b); d.params.lipWidth = v; return meshOf(d) })
      const lp = [0, 0.5, 1].map((v) => { const d = get(b); d.params.lipPuff = v; return meshOf(d) })
      say(`${b} | ${wv.join(' ')} | ${pv.join(' ')} | ${tv.join(' ')} | ${n1(moved(lw[0], lw[1]))} ${n1(moved(lw[1], lw[2]))} (default ${p0.lipWidth}) | ${n1(moved(lp[0], lp[1]))} ${n1(moved(lp[1], lp[2]))} (default ${p0.lipPuff})`)
    } catch (e) { say(`${b} failed: ${(e as Error).message.slice(0, 100)}`) }
  }
  say('== end')
}, 3600000)
