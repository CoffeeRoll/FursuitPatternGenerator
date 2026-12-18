/* eslint-disable */
// Scratch review test (not part of the suite): what changed outside the nose and lips (PART=changed),
// and how the nose and mouth sliders respond when stepped (PART=steps). Writes JSON to OUT.
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildHeadMesh } from '../src/render/headGeometry'
import { pointInPoly } from '../src/model/paramPath'
import * as PM from '../src/model/params'

type V3 = [number, number, number]
const OUT = process.env.OUT || '/tmp/critic.json'
const PART = process.env.PART || 'changed'
const sets: any = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const getDesign = (who: string): any => {
  const [st, id] = who.split(':')
  const pr = sets[st].find((p: any) => p.id === id)
  if (!pr) throw new Error('no preset ' + who)
  return structuredClone(pr.design)
}
const r2 = (x: number) => Math.round(x * 100) / 100
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const len = (a: V3) => Math.hypot(a[0], a[1], a[2])
const defOf = (k: string) => (PM.PARAM_DEFS as any[]).find((d) => d.key === k)

function measure(design: any, o: { mesh?: boolean; prof?: boolean; ref?: Float32Array | null; keepPos?: boolean }) {
  const out: any = {}
  const t0 = performance.now()
  const model: any = designHead(design)
  out.ms = Math.round(performance.now() - t0)
  const regions: any = buildRegions(model, design)
  const zF: number = model.zFront
  out.zF = r2(zF)
  // lip line
  const L = model.lip
  const lip: V3[] = L.params.map((q: any) => model.point(q.z, q.theta) as V3)
  const N = lip.length
  let iC = 0, iK = 0
  for (let i = 0; i < N; i++) {
    if (Math.abs(lip[i][0]) < Math.abs(lip[iC][0])) iC = i
    if (lip[i][2] < lip[iK][2]) iK = i
  }
  const cen = lip[iC], cor = lip[iK], lobe = lip[L.lobe], fs = lip[L.frontStart]
  let turnMax = 0, turnAt = 0
  for (let i = 1; i + 1 < N; i++) {
    const a = sub(lip[i], lip[i - 1]), b = sub(lip[i + 1], lip[i])
    const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (len(a) * len(b) || 1)
    const t = (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI
    if (t > turnMax) { turnMax = t; turnAt = i }
  }
  const dirK = iK < iC ? 1 : -1
  let s = 0, y15 = cor[1], y30 = cor[1], got15 = false, got30 = false
  for (let i = iK; i !== iC; i += dirK) {
    s += len(sub(lip[i + dirK], lip[i]))
    if (!got15 && s >= 15) { y15 = lip[i + dirK][1]; got15 = true }
    if (!got30 && s >= 30) { y30 = lip[i + dirK][1]; got30 = true }
  }
  out.lip = {
    N, iC, iK, frontStart: L.frontStart, lobeI: L.lobe, len: r2(s),
    cen: cen.map(r2), cor: cor.map(r2), lobe: lobe.map(r2), fs: fs.map(r2),
    yMin: r2(Math.min(...lip.map((p) => p[1]))), yMax: r2(Math.max(...lip.map((p) => p[1]))),
    droopLobe: r2(cor[1] - lobe[1]), droopCen: r2(cor[1] - cen[1]),
    hook15: r2(y15 - cor[1]), hook30: r2(y30 - cor[1]),
    sideSlopeDeg: r2((Math.atan2(fs[1] - cor[1], Math.hypot(fs[2] - cor[2], fs[0] - cor[0])) * 180) / Math.PI),
    turnMax: r2(turnMax), turnAt,
    curveDepth: r2(cen[1] - lobe[1]), lobeX: r2(Math.abs(lobe[0])), frontX: r2(Math.abs(fs[0])),
  }
  if (o.prof) out.lip.pts = lip.filter((_, i) => i % 3 === 0 || i === N - 1).map((p) => p.map(r2))
  // nose outline
  const ring: V3[] = []
  let vRing = 0
  for (const poly of regions.nose) for (const rg of poly) if (!ring.length) { for (const [u, v] of rg) if (v > 1e-9) { ring.push(model.evalUV(u, v) as V3); vRing = Math.max(vRing, v) } }
  let pB: V3 = [0, 0, 0], n: V3 = [0, 0, 1], haveNose = false
  if (ring.length > 4) {
    let W = 0, yLo = Infinity, yHi = -Infinity
    for (const p of ring) { W = Math.max(W, Math.abs(p[0])); yLo = Math.min(yLo, p[1]); yHi = Math.max(yHi, p[1]) }
    const yMid = (yLo + yHi) / 2
    let pT = ring[0], bT = Infinity, bB = Infinity
    pB = ring[0]
    for (const p of ring) {
      if (p[1] > yMid && Math.abs(p[0]) < bT) { bT = Math.abs(p[0]); pT = p }
      if (p[1] <= yMid && Math.abs(p[0]) < bB) { bB = Math.abs(p[0]); pB = p }
    }
    const dv = sub(pT, pB)
    const H = Math.hypot(dv[1], dv[2]) || 1
    const d: V3 = [0, dv[1] / H, dv[2] / H]
    n = [0, -d[2], d[1]]
    haveNose = true
    const pl = ring.map((p) => [p[0], (p[1] - pB[1]) * d[1] + (p[2] - pB[2]) * d[2]] as [number, number])
    pl.push(pl[0])
    let t0n = Infinity, t1n = -Infinity
    for (const q of pl) { t0n = Math.min(t0n, q[1]); t1n = Math.max(t1n, q[1]) }
    const widthAt = (y: number) => {
      let w = 0
      for (let i = 0; i + 1 < pl.length; i++) {
        const a = pl[i], b = pl[i + 1]
        if ((a[1] - y) * (b[1] - y) > 0 || a[1] === b[1]) continue
        const x = a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0])
        w = Math.max(w, Math.abs(x))
      }
      return 2 * w
    }
    const wLow = widthAt(t0n + 0.25 * (t1n - t0n)), wHigh = widthAt(t0n + 0.75 * (t1n - t0n))
    out.nose = {
      W: r2(2 * W), H: r2(t1n - t0n), tilt: r2((Math.atan2(-d[2], d[1]) * 180) / Math.PI), tri: r2(1 - wLow / (wHigh || 1)),
      top: pT.map(r2), bot: pB.map(r2), phil: r2(pB[1] - cen[1]), phil3: r2(len(sub(pB, cen))), nRing: ring.length,
      yHi: r2(yHi), yLo: r2(yLo),
    }
  } else out.nose = { W: 0, H: 0, tilt: 0, tri: 0, nRing: ring.length }
  if (o.mesh) {
    const m: any = buildHeadMesh(model)
    const pos: Float32Array = m.positions, uvs: Float32Array = m.uvs
    const nV = pos.length / 3
    const isNose = new Uint8Array(nV)
    let zMax = -Infinity
    for (let i = 0; i < nV; i++) {
      zMax = Math.max(zMax, pos[i * 3 + 2])
      const v = Math.max(uvs[i * 2 + 1], 1e-5)
      if (v > Math.min(0.5, vRing * 1.05 + 1e-4)) continue
      const u = Math.max(-Math.PI + 1e-4, Math.min(Math.PI - 1e-4, -Math.PI + 2 * Math.PI * uvs[i * 2]))
      if (regions.nose.some((poly: any) => pointInPoly(u, v, poly))) isNose[i] = 1
    }
    let frontNose = false
    for (let i = 0; i < nV; i++) if (isNose[i] && pos[i * 3 + 2] > zMax - 0.05) frontNose = true
    let zNose = -Infinity, zOther = -Infinity, bulge = -Infinity, yTopAll = -Infinity
    for (let i = 0; i < nV; i++) {
      const z = pos[i * 3 + 2]
      if (isNose[i]) {
        zNose = Math.max(zNose, z)
        if (haveNose) bulge = Math.max(bulge, (pos[i * 3 + 1] - pB[1]) * n[1] + (z - pB[2]) * n[2])
        yTopAll = Math.max(yTopAll, pos[i * 3 + 1])
      } else {
        if (z > zMax - 0.05 && frontNose) continue
        zOther = Math.max(zOther, z)
      }
    }
    out.mesh = { nV, lead: r2(zNose - zOther), frontNose, bulge: r2(bulge), zMax: r2(zMax), noseTopY: r2(yTopAll) }
    if (o.ref && o.ref.length === pos.length) {
      let mx = 0, sum = 0, cnt = 0
      for (let i = 0; i < nV; i++) {
        const l = Math.hypot(pos[i * 3] - o.ref[i * 3], pos[i * 3 + 1] - o.ref[i * 3 + 1], pos[i * 3 + 2] - o.ref[i * 3 + 2])
        if (l > mx) mx = l
        if (l > 0.2) { sum += l; cnt++ }
      }
      out.lift = { max: r2(mx), sum: Math.round(sum), cnt }
    }
    if (o.keepPos) out._pos = pos
  }
  if (o.prof) {
    const up: number[][] = [], low: number[][] = []
    for (let k = 1; k <= 70; k++) {
      const z = zF - 140 * (k / 70) ** 2
      if (z <= model.zBack + 1) break
      const a = model.point(z, 0), b = model.point(z, Math.PI)
      up.push([r2(a[2]), r2(a[1])])
      low.push([r2(b[2]), r2(b[1])])
    }
    out.up = up
    out.low = low
    const slices: number[][] = []
    for (const dd of [2, 5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80]) {
      const z = zF - dd
      if (z <= model.zBack + 1) break
      let hw = 0, hwY = 0, yT = 0, yB = 0
      for (let j = 0; j <= 180; j++) {
        const p = model.point(z, (Math.PI * j) / 180) as V3
        if (Math.abs(p[0]) > hw) { hw = Math.abs(p[0]); hwY = p[1] }
        if (j === 0) yT = p[1]
        if (j === 180) yB = p[1]
      }
      slices.push([r2(z), r2(hw), r2(hwY), r2(yT), r2(yB)])
    }
    out.slices = slices
  }
  return out
}

const range = (a: number, b: number, st: number) => {
  const v: number[] = []
  for (let x = a; x <= b + 1e-9; x += st) v.push(Math.round(x * 1000) / 1000)
  return v
}

it('critic', () => {
  const res: any = {}
  res.defs = (PM.PARAM_DEFS as any[]).filter((d) => ['muzzle', 'nose', 'mouth'].includes(d.group)).map((d) => [d.key, d.group, d.min, d.max, d.step])
  if (PART === 'changed' || PART === 'all') {
    res.bases = {}
    for (const st of ['toony', 'realistic']) for (const p of sets[st]) {
      const who = `${st}:${p.id}`
      try {
        const design = structuredClone(p.design)
        const m = measure(design, { mesh: true, prof: true })
        m.params = Object.fromEntries(['noseWidth', 'noseHeight', 'noseProtrusion', 'noseShape', 'noseTilt', 'philtrumLength', 'lipCurve', 'lipWidth', 'lipPuff', 'muzzleLength', 'muzzleTipRound'].map((k) => [k, design.params[k]]))
        res.bases[who] = m
      } catch (e: any) { res.bases[who] = { err: String(e?.message || e) } }
    }
    if (defOf('noseTilt')) {
      const d = getDesign('toony:wolf')
      const p: any = { ...d.params }
      const had = 'noseTilt' in p
      delete p.noseTilt
      const s: any = (PM as any).sanitizeParams(p)
      res.sanitize = { presetHasTilt: had, noseTilt: s.noseTilt, othersSame: Object.keys(p).every((k) => s[k] === p[k]), changed: Object.keys(p).filter((k) => s[k] !== p[k]) }
    }
    writeFileSync(OUT, JSON.stringify(res))
  }
  if (PART === 'steps' || PART === 'all') {
    const st: any = { defs: res.defs, series: {} }
    const run = (who: string, key: string, vals: number[]) => {
      const rows: any[] = []
      let ref: Float32Array | null = null
      if (key === 'lipPuff') {
        const d0 = getDesign(who)
        d0.params.lipPuff = 0
        try { ref = measure(d0, { mesh: true, keepPos: true })._pos } catch { ref = null }
      }
      for (const v of vals) {
        const d = getDesign(who)
        d.params[key] = v
        try {
          const m = measure(d, { mesh: true, ref })
          rows.push([v, m.nose.W, m.nose.H, m.nose.tilt, m.nose.tri, m.mesh.lead, m.mesh.bulge, m.lip.curveDepth, m.lip.lobeX, m.lip.frontX, m.nose.phil, m.lift ? m.lift.max : null, m.lift ? m.lift.sum : null, m.mesh.frontNose ? 1 : 0, m.lip.turnMax, m.lip.hook15])
        } catch (e: any) { rows.push([v, 'ERR ' + String(e?.message || e).slice(0, 120)]) }
      }
      st.series[`${who}|${key}`] = { default: getDesign(who).params[key], rows }
      writeFileSync(OUT.replace(/\.json$/, '') + '_steps.json', JSON.stringify(st))
    }
    const spread = (key: string, n: number) => {
      const d = defOf(key)
      if (!d) return []
      return range(0, n - 1, 1).map((i) => Math.round((d.min + ((d.max - d.min) * i) / (n - 1)) * 1000) / 1000)
    }
    for (const who of ['toony:wolf', 'toony:cat']) {
      for (const key of ['noseWidth', 'noseHeight', 'noseProtrusion']) { const d = defOf(key); if (d) run(who, key, range(d.min, d.max, 1)) }
      if (defOf('noseTilt')) run(who, 'noseTilt', range(defOf('noseTilt').min, defOf('noseTilt').max, 2))
      run(who, 'noseShape', range(0, 1, 0.05))
      run(who, 'lipPuff', range(0, 1, 0.05))
      for (const key of ['lipWidth', 'lipCurve', 'philtrumLength']) run(who, key, spread(key, 13))
    }
    for (const who of ['toony:rabbit', 'toony:ferret', 'realistic:cat', 'realistic:wolf', 'toony:base']) run(who, 'lipPuff', range(0, 1, 0.1))
    for (const who of ['toony:ferret', 'realistic:wolf']) run(who, 'lipWidth', spread('lipWidth', 13))
  }
}, 3_600_000)
