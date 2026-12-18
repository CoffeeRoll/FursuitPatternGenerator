// Critic scratch: old (baseline copy in tests/_baseHeadModel.ts) against new head model, same parameters, same process.
//   OUT=/abs/file.json [TIMING=1] npx vitest run tests/_crit2.test.ts
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { headOptions } from '../src/model/designHead'
import { HeadModel } from '../src/model/headModel'
import { HeadModel as OldHeadModel } from './_baseHeadModel'

type V3 = [number, number, number]
interface Any { hull(z: number, t: number): V3; lipDisp(q: V3): number; point(z: number, t: number): V3; lip: { params: { z: number; theta: number }[]; frontStart: number; lobe: number }; zFront: number; zMouthCorner: number; zOfV(v: number): number }

function lipStats(m: Any) {
  const pts = m.lip.params.map((q) => m.point(q.z, q.theta))
  const n = pts.length
  const fs = m.lip.frontStart
  let maxTurn = 0, turnAt = 0
  for (let i = 1; i < n - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1]
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - b[0], c[1] - b[1], c[2] - b[2]]
    const cs = (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / ((Math.hypot(u[0], u[1], u[2]) * Math.hypot(w[0], w[1], w[2])) || 1)
    const t = (Math.acos(Math.max(-1, Math.min(1, cs))) * 180) / Math.PI
    if (t > maxTurn) { maxTurn = t; turnAt = i }
  }
  // steepest fall of the side part (mouth corner .. frontStart), degrees below level going backward, over 3-point chords
  let steep = 0
  for (let i = 0; i + 3 <= fs; i++) {
    const a = pts[i], b = pts[i + 3]
    const dz = b[2] - a[2], dy = b[1] - a[1]
    if (dz > 0.5) steep = Math.max(steep, (Math.atan2(dy, dz) * 180) / Math.PI)
  }
  let yMaxSide = -Infinity
  for (let i = 0; i <= fs; i++) yMaxSide = Math.max(yMaxSide, pts[i][1])
  const r = (v: number) => +v.toFixed(1)
  return {
    n, fs, corner: pts[0].map(r), frontStart: pts[fs].map(r), lobe: pts[m.lip.lobe].map(r), split: pts[n - 1].map(r),
    droop: r(pts[fs][1] - pts[0][1]), yMaxSide: r(yMaxSide), steepDeg: r(steep), maxTurn: r(maxTurn), turnAt,
    turnPt: pts[turnAt].map(r),
  }
}

function padStats(m: Any) {
  let pad = 0, tuck = 0
  let at: V3 = [0, 0, 0]
  const z0 = Math.min(m.zMouthCorner, m.zFront - 70)
  for (let i = 0; i <= 140; i++) {
    const z = m.zFront - 0.05 - ((m.zFront - z0) * i * i) / (140 * 140)
    for (let j = 0; j <= 120; j++) {
      const th = Math.PI * (0.25 + (0.75 * j) / 120)
      const q = m.hull(z, th)
      const d = m.lipDisp(q)
      if (d > pad) { pad = d; at = q }
      if (d < tuck) tuck = d
    }
  }
  return { pad: +pad.toFixed(2), tuck: +tuck.toFixed(2), at: at.map((v) => +v.toFixed(1)) }
}

it('old vs new', () => {
  const OUT = process.env.OUT!
  const timing = !!process.env.TIMING
  const rows: Record<string, unknown>[] = []
  for (const style of ['toony', 'realistic'] as const) {
    for (const pr of loadStyledPresets(style)) {
      const p = pr.design.params
      const opts = headOptions(pr.design)
      const mk = (old: boolean, over: Record<string, number> = {}) => {
        const q = { ...p, ...over }
        return (old ? new OldHeadModel(q, undefined, opts) : new HeadModel(q, undefined, opts)) as unknown as Any
      }
      const o = mk(true), nw = mk(false)
      const row: Record<string, unknown> = { base: `${style}:${pr.id}`, lipPuff: p.lipPuff, lipCurve: p.lipCurve, lipWidth: p.lipWidth, philtrum: p.philtrumLength, noseShape: p.noseShape }
      row.oldLip = lipStats(o); row.newLip = lipStats(nw)
      row.oldPad = padStats(o); row.newPad = padStats(nw)
      row.oldPad1 = padStats(mk(true, { lipPuff: 1 })); row.newPad1 = padStats(mk(false, { lipPuff: 1 }))
      row.newPad0 = padStats(mk(false, { lipPuff: 0 }))
      if (timing) {
        const to: number[] = [], tn: number[] = []
        for (let k = 0; k < 5; k++) {
          let t = performance.now(); mk(true); to.push(performance.now() - t)
          t = performance.now(); mk(false); tn.push(performance.now() - t)
        }
        to.sort((a, b) => a - b); tn.sort((a, b) => a - b)
        row.msOld = +to[2].toFixed(1); row.msNew = +tn[2].toFixed(1); row.msOldMin = +to[0].toFixed(1); row.msNewMin = +tn[0].toFixed(1)
      }
      rows.push(row)
    }
  }
  writeFileSync(OUT, JSON.stringify(rows, null, 1))
}, 600000)
