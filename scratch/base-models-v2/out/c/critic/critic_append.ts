
// ================================================================ critic scratch (review only)
it('critic', () => {
  const OUT = process.env.OUT as string
  mkdirSync(OUT, { recursive: true })
  const parts = (process.env.PARTS || 'defaults,puff,combos,mouth,step').split(',')
  const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
  const allBases: string[] = []
  for (const st of ['toony', 'realistic'] as const) for (const p of sets[st]) allBases.push(`${st}:${p.id}`)
  const get = (b: string): any => {
    const [st, id] = b.split(':')
    return structuredClone(sets[st as 'toony' | 'realistic'].find((p) => p.id === id)!.design)
  }
  const dd = (k: string) => PARAM_DEFS.find((d) => d.key === k)!
  const log: string[] = []
  const say = (s: string) => {
    log.push(s)
    writeFileSync(`${OUT}/critic.txt`, log.join('\n') + '\n')
  }
  const n1 = (x: unknown): string => (typeof x === 'number' && Number.isFinite(x) ? (Math.abs(x) >= 100 ? x.toFixed(0) : Math.abs(x) < 2 ? x.toFixed(2) : x.toFixed(1)) : String(x))
  const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

  const measure = (design: any) => {
    const t0 = performance.now()
    const model = designHead(design)
    const ms = performance.now() - t0
    const regions = buildRegions(model, design)
    const am = appMesh(model)
    let finite = true
    for (let i = 0; i < am.pos.length; i++) if (!Number.isFinite(am.pos[i])) { finite = false; break }
    const nV = am.pos.length / 3
    const isNose = new Uint8Array(nV)
    for (let i = 0; i < nV; i++) {
      const u = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, am.uv[i * 2])), v = Math.max(am.uv[i * 2 + 1], 1e-5)
      if (v <= 0.5 && regions.nose.some((poly) => pointInPoly(u, v, poly))) isNose[i] = 1
    }
    const lipL: V3[] = model.lip.params.map((q) => model.point(q.z, q.theta) as V3)
    const lipR: V3[] = lipL.map((p) => [-p[0], p[1], p[2]])
    const ring: V3[] = []
    let rings = 0
    for (const poly of regions.nose) for (const r of poly) {
      rings++
      if (!ring.length) {
        for (const [u, v] of r) if (v > 1e-9) ring.push(model.evalUV(u, v) as V3)
        if (ring.length) ring.push(ring[0])
      }
    }
    const met = metrics(model, am, isNose, [...lipL, ...lipR], ring)
    const fs = model.lip.frontStart
    const a2: [number, number][] = lipL.map((p, i) => (i >= fs ? [p[0], p[1]] : [p[2], p[1]]))
    let crossed = false
    for (let i = 0; i + 1 < a2.length && !crossed; i++) for (let j = i + 2; j + 1 < a2.length; j++) {
      if ((i < fs) !== (j < fs) || (i + 1 < fs) !== (j + 1 < fs)) continue
      if (segCross(a2[i], a2[i + 1], a2[j], a2[j + 1])) { crossed = true; break }
    }
    const ratio = met.noseAreaMm2 / Math.max(1, met.noseWidthSeen * met.noseHeightSeen)
    const flags = (finite ? '' : 'N') + (met.frontmostIsNose ? '' : 'F') + (ratio > 0.35 && ratio < 1.4 ? '' : 'A') + (crossed ? 'X' : '') + (rings === 1 ? '' : `R${rings}`)
    return { model, am, lipL, met, ms, ratio, flags }
  }

  // the lip line from the mouth corner (K) to the centre under the nose (C)
  const lipGeom = (lipL: V3[]) => {
    const pts = Math.abs(lipL[0][0]) < Math.abs(lipL[lipL.length - 1][0]) ? [...lipL].reverse() : lipL
    const s: number[] = [0]
    for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + dist(pts[i], pts[i - 1]))
    const yK = pts[0][1], yC = pts[pts.length - 1][1]
    let iMin = 0
    for (let i = 0; i < pts.length; i++) if (pts[i][1] < pts[iMin][1]) iMin = i
    const yAt = (sq: number) => {
      for (let i = 1; i < pts.length; i++) if (s[i] >= sq) {
        const t = (sq - s[i - 1]) / Math.max(1e-9, s[i] - s[i - 1])
        return pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1])
      }
      return yC
    }
    let yPeak = -Infinity
    for (let i = 0; i <= iMin; i++) yPeak = Math.max(yPeak, pts[i][1])
    let turn = 0, turnS = 0, turnF = 0, turnFS = 0
    for (let i = 1; i + 1 < pts.length; i++) {
      const a = sub(pts[i], pts[i - 1]), b = sub(pts[i + 1], pts[i])
      const la = Math.hypot(a[0], a[1], a[2]), lb = Math.hypot(b[0], b[1], b[2])
      if (la > 1e-6 && lb > 1e-6) {
        const t = (Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (la * lb)))) * 180) / Math.PI
        if (t > turn) { turn = t; turnS = s[i] }
      }
      const fa = Math.hypot(a[0], a[1]), fb = Math.hypot(b[0], b[1])
      if (fa > 0.4 && fb > 0.4) {
        const t = (Math.acos(Math.max(-1, Math.min(1, (a[0] * b[0] + a[1] * b[1]) / (fa * fb)))) * 180) / Math.PI
        if (t > turnF) { turnF = t; turnFS = s[i] }
      }
    }
    return { len: s[s.length - 1], yK, yC, yLobe: pts[iMin][1], xLobe: Math.abs(pts[iMin][0]), sLobe: s[iMin], dyEnd: yK - yAt(12), dyEnd25: yK - yAt(25), fall: yPeak - yK, turn, turnS, turnF, turnFS, xK: Math.abs(pts[0][0]) }
  }

  // the nose pad along one meridian: its thickness over the snout under it (underNose) and where the painted outline lies on it
  const padProfile = (m: any, th: number) => {
    const zE = m.noseEdgeZ(th)
    const N = 400
    let prev: V3 | null = null, arc = 0
    let thick = 0, arcE = NaN, hEdge = NaN, a05 = 0, a15 = 0, hOut = 0
    const z1 = zE - 6
    for (let i = 1; i <= N; i++) {
      const z = m.zFront - ((m.zFront - z1) * i) / N
      const pt = m.point(z, th) as V3
      if (prev) arc += dist(pt, prev)
      prev = pt
      const un = m.underNose(z, th)
      const h = un ? dist(pt, un.point as V3) : 0
      if (h > thick) thick = h
      if (Number.isNaN(arcE) && z <= zE) { arcE = arc; hEdge = h }
      if (h >= 0.5) a05 = arc
      if (h >= 1.5) a15 = arc
      if (!Number.isNaN(arcE) && arc > arcE + 1 && h > hOut) hOut = h
    }
    return { zE, arcE, thick, hEdge, over05: arcE - a05, over15: arcE - a15, hOut }
  }
  const thickOf = (m: any) => { try { return Math.max(...[0, Math.PI / 2, Math.PI].map((th) => padProfile(m, th).thick)) } catch { return NaN } }

  if (parts.includes('defaults')) {
    say('== defaults (24 bases)')
    say('base | sliders W x H prot shape tilt puff | built W x H (built/slider) | pad on the top / side / bottom meridian: thickest, height at the outline, paint past the 0.5 mm line, paint past the 1.5 mm line, bulge beyond the outline | flags')
    const lipRows: string[] = []
    for (const b of allBases) {
      try {
        const design = get(b)
        const p = design.params
        const r = measure(design)
        let pads = 'n/a'
        try { pads = [0, Math.PI / 2, Math.PI].map((th) => { const q = padProfile(r.model, th); return `${n1(q.thick)} ${n1(q.hEdge)} ${n1(q.over05)} ${n1(q.over15)} ${n1(q.hOut)}` }).join(' / ') } catch (e) { pads = 'padProfile failed: ' + (e as Error).message.slice(0, 60) }
        say(`${b} | ${p.noseWidth} x ${p.noseHeight} ${p.noseProtrusion} ${p.noseShape} ${p.noseTilt} ${p.lipPuff} | ${r.met.noseWidthSeen} x ${r.met.noseHeightSeen} (${(r.met.noseWidthSeen / p.noseWidth).toFixed(2)} ${(r.met.noseHeightSeen / p.noseHeight).toFixed(2)}) | ${pads} | ${r.flags || 'ok'}`)
        const g = lipGeom(r.lipL)
        lipRows.push(`${b} | ${n1(g.len)} | ${n1(g.yC - g.yLobe)} ${n1(g.yK - g.yLobe)} ${n1(g.xLobe)} ${n1(g.xK)} | ${n1(g.dyEnd)} ${n1(g.dyEnd25)} ${n1(g.fall)} | ${n1(g.turn)}@${n1(g.turnS)} ${n1(g.turnF)}@${n1(g.turnFS)}`)
      } catch (e) { say(`${b} failed: ` + (e as Error).message.slice(0, 100)) }
    }
    say('== lip line at the defaults: base | length | centre above lobe bottom, corner above lobe bottom, lobe bottom |x|, corner |x| | corner y minus y 12 mm (25 mm) before it (negative = hooks down into the corner), fall from the highest point between lobe and corner into the corner | sharpest turn deg @ mm from the corner: 3D, front view')
    for (const l of lipRows) say(l)
  }

  if (parts.includes('puff')) {
    say('== lip puff 0, 0.1 .. 1 | moved = largest movement of a viewport-mesh vertex against puff 0 (mm) | lead | offP99 | offMax | flags')
    for (const b of ['toony:ferret', 'toony:wolf', 'toony:cat', 'realistic:rabbit', 'realistic:bear', 'realistic:wolf']) {
      try {
        let base: Float32Array | null = null
        const mv: string[] = [], ld: string[] = [], p99: string[] = [], mx: string[] = [], fl: string[] = []
        for (let k = 0; k <= 10; k++) {
          const design = get(b)
          design.params.lipPuff = k / 10
          const r = measure(design)
          const pos = r.am.pos as Float32Array
          if (!base) base = Float32Array.from(pos)
          let dmax = 0
          if (pos.length === base.length) for (let i = 0; i < pos.length; i += 3) dmax = Math.max(dmax, Math.hypot(pos[i] - base[i], pos[i + 1] - base[i + 1], pos[i + 2] - base[i + 2]))
          else dmax = NaN
          mv.push(n1(dmax)); ld.push(n1(r.met.noseLeadMm)); p99.push(n1(r.met.lipDihedralOffLineDeg.p99)); mx.push(n1(r.met.lipDihedralOffLineDeg.max)); fl.push(r.flags || '-')
        }
        say(`${b} (default ${get(b).params.lipPuff}) | moved ${mv.join(' ')} | lead ${ld.join(' ')} | offP99 ${p99.join(' ')} | offMax ${mx.join(' ')} | ${fl.join('')}`)
      } catch (e) { say(`${b} puff failed: ` + (e as Error).message.slice(0, 100)) }
    }
  }

  if (parts.includes('combos')) {
    const key = ['toony:ferret', 'toony:wolf', 'toony:cat', 'toony:base', 'toony:dragon', 'realistic:wolf', 'realistic:rabbit', 'realistic:bear']
    const mn = (k: string) => dd(k).min, mx = (k: string) => dd(k).max
    const combos: [string, Record<string, number>][] = [
      ['hugeNose+tinySnout', { noseWidth: mx('noseWidth'), noseHeight: mx('noseHeight'), muzzleWidth: mn('muzzleWidth'), muzzleHeight: mn('muzzleHeight') }],
      ['hugeNose', { noseWidth: mx('noseWidth'), noseHeight: mx('noseHeight') }],
      ['hugeNose+len0', { noseWidth: mx('noseWidth'), noseHeight: mx('noseHeight'), muzzleLength: mn('muzzleLength') }],
      ['tilt0+prot0', { noseTilt: 0, noseProtrusion: 0 }],
      ['tilt0+prot35', { noseTilt: 0, noseProtrusion: 35 }],
      ['tilt60+prot0', { noseTilt: 60, noseProtrusion: 0 }],
      ['tilt60+prot35', { noseTilt: 60, noseProtrusion: 35 }],
      ['puff1+curve30+width1.6', { lipPuff: 1, lipCurve: 30, lipWidth: 1.6 }],
      ['puff1+curve0+width0.5', { lipPuff: 1, lipCurve: 0, lipWidth: 0.5 }],
      ['puff1+philtrum40', { lipPuff: 1, philtrumLength: 40 }],
      ['len0', { muzzleLength: 0 }],
      ['len0+puff1', { muzzleLength: 0, lipPuff: 1 }],
      ['tinyNose+prot35', { noseWidth: 20, noseHeight: 15, noseProtrusion: 35 }],
      ['wideFlatNose', { noseWidth: 120, noseHeight: 15 }],
      ['narrowTallNose', { noseWidth: 20, noseHeight: 90 }],
      ['shape1+wide120', { noseShape: 1, noseWidth: 120 }],
      ['shape0+tilt60', { noseShape: 0, noseTilt: 60 }],
    ]
    say('== sliders combined; per base: flags (F frontmost not on the nose, A nose area does not fit its outline, X lip line crosses itself, R rings, N not finite, ERR threw) lead/offMax ; second line: built W x H, tilt, tri')
    say('bases: ' + key.join(' | '))
    for (const [name, ov] of combos) {
      const a: string[] = [], c: string[] = []
      for (const b of key) {
        const design = get(b)
        Object.assign(design.params, ov)
        try {
          const r = measure(design)
          a.push(`${r.flags || 'ok'} ${n1(r.met.noseLeadMm)}/${n1(r.met.lipDihedralOffLineDeg.max)}`)
          c.push(`${n1(r.met.noseWidthSeen)}x${n1(r.met.noseHeightSeen)} ${n1(r.met.noseTiltDeg)} ${r.met.noseTriangularity}`)
        } catch (e) { a.push('ERR ' + (e as Error).message.slice(0, 50)); c.push('-') }
      }
      say(`${name} ${JSON.stringify(ov)}`)
      say('   ' + a.join(' | '))
      say('   ' + c.join(' | '))
    }
  }

  if (parts.includes('mouth')) {
    say('== mouth sliders across their range (7 values) | offP99 | offMax | lead | corner hook dy12 | sharpest front-view turn | flags')
    for (const b of ['toony:ferret', 'realistic:wolf', 'toony:cat']) for (const k of ['philtrumLength', 'lipCurve', 'lipWidth']) {
      const d = dd(k)
      const xs: string[] = [], p99: string[] = [], mx: string[] = [], ld: string[] = [], hk: string[] = [], tn: string[] = [], fl: string[] = []
      for (let i = 0; i <= 6; i++) {
        const val = d.min + ((d.max - d.min) * i) / 6
        const design = get(b)
        design.params[k] = val
        xs.push(n1(val))
        try {
          const r = measure(design)
          const g = lipGeom(r.lipL)
          p99.push(n1(r.met.lipDihedralOffLineDeg.p99)); mx.push(n1(r.met.lipDihedralOffLineDeg.max)); ld.push(n1(r.met.noseLeadMm)); hk.push(n1(g.dyEnd)); tn.push(n1(g.turnF)); fl.push(r.flags || '-')
        } catch { fl.push('ERR') }
      }
      say(`${b} ${k} (default ${get(b).params[k]}) ${xs.join(' ')} | ${p99.join(' ')} | ${mx.join(' ')} | ${ld.join(' ')} | ${hk.join(' ')} | ${tn.join(' ')} | ${fl.join(' ')}`)
    }
  }

  if (parts.includes('step')) {
    say('== nose sliders stepped across their whole range (11 evenly spaced samples shown; every step is in steps.csv)')
    const csv: string[] = ['base,key,value,w,h,tri,tilt,lead,area,top,thick,offMax,flags']
    const plan: [string, number][] = [['toony:ferret', 1], ['realistic:wolf', 1], ['toony:cat', 2]]
    const sl: [string, number, string][] = [['noseWidth', 1, 'w'], ['noseHeight', 1, 'h'], ['noseProtrusion', 1, 'thick'], ['noseShape', 0.05, 'tri'], ['noseTilt', 2, 'tilt']]
    for (const [b, mult] of plan) for (const [k, st0, prim] of sl) {
      const d = dd(k)
      const st = k === 'noseShape' || k === 'noseTilt' ? st0 : st0 * mult
      const xs: number[] = []
      const rows: Record<string, number>[] = []
      const flg: Record<string, number[]> = {}
      for (let val = d.min; val <= d.max + 1e-9; val += st) {
        const x = +val.toFixed(4)
        const design = get(b)
        design.params[k] = x
        try {
          const r = measure(design)
          const thick = thickOf(r.model)
          const row = { w: r.met.noseWidthSeen, h: r.met.noseHeightSeen, tri: r.met.noseTriangularity, tilt: r.met.noseTiltDeg, lead: r.met.noseLeadMm, area: r.met.noseAreaMm2, top: r.met.noseTopAreaFrac, thick, offMax: r.met.lipDihedralOffLineDeg.max }
          xs.push(x); rows.push(row)
          if (r.flags) (flg[r.flags] ||= []).push(x)
          csv.push([b, k, x, row.w, row.h, row.tri, row.tilt, row.lead, row.area, row.top, thick.toFixed(2), row.offMax, r.flags].join(','))
        } catch (e) { (flg['ERR ' + (e as Error).message.slice(0, 40)] ||= []).push(x) }
      }
      writeFileSync(`${OUT}/steps.csv`, csv.join('\n') + '\n')
      const n = xs.length - 1
      const fl = Object.entries(flg).map(([f, v]) => `${f} at ${n1(v[0])}..${n1(v[v.length - 1])} (${v.length})`).join('; ') || 'none'
      if (n < 10) { say(`${b} ${k}: only ${xs.length} builds worked | flags: ${fl}`); continue }
      const ys = rows.map((r) => r[prim])
      const total = ys[n] - ys[0], mean = total / n
      const thr = 0.2 * Math.abs(5 * mean)
      const dead: string[] = []
      let i = 0
      while (i + 5 <= n) {
        if (Math.abs(ys[i + 5] - ys[i]) < thr) {
          let j = i + 5
          while (j + 1 <= n && Math.abs(ys[j + 1] - ys[j - 4]) < thr) j++
          dead.push(`${n1(xs[i])}..${n1(xs[j])} (${n1(ys[i])}->${n1(ys[j])})`)
          i = j
        } else i++
      }
      let jmp = 0, jAt = 0, back = 0
      for (let q = 0; q < n; q++) {
        const dy = ys[q + 1] - ys[q]
        if (Math.abs(dy) > Math.abs(jmp)) { jmp = dy; jAt = xs[q] }
        if (dy * total < 0 && Math.abs(dy) > 0.5 * Math.abs(mean) + 0.02) back++
      }
      const pick = (f: string) => { const out: string[] = []; for (let q = 0; q <= 10; q++) out.push(n1(rows[Math.round((n * q) / 10)][f])); return out.join(' ') }
      const rng = (f: string) => { const v = rows.map((r) => r[f]); return `${n1(Math.min(...v))}..${n1(Math.max(...v))}` }
      say(`${b} ${k} (default ${get(b).params[k]}, range ${n1(d.min)}..${n1(d.max)}, step ${st}) -> ${prim}: ${pick(prim)}`)
      say(`   total ${n1(total)}, mean step ${mean.toFixed(3)}, biggest step ${jmp.toFixed(2)} at ${n1(jAt)}, backward steps ${back}, dead stretches: ${dead.join('; ') || 'none'}`)
      say(`   others: ${['w', 'h', 'tri', 'tilt', 'lead', 'thick', 'offMax'].filter((f) => f !== prim).map((f) => `${f} ${rng(f)}`).join(', ')} | flags: ${fl}`)
    }
  }
  say('== end')
}, 3600000)
