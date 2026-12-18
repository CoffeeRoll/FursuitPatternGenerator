// Scratch probes for the code review (not part of the project).
import { describe, it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { HeadModel } from '../src/model/headModel'
import { designHead } from '../src/model/designHead'
import { PARAM_DEFS, sanitizeParams } from '../src/model/params'
import { buildHeadMesh } from '../src/render/headGeometry'
import { alignEyes } from '../src/model/vision'
import { loadStyledPresets } from './presetLoader'

const OUT = process.env.OUT as string
const PROBE = (process.env.PROBE ?? 'ABCDEF').split('')
const styles = ['toony', 'realistic'] as const
const all = styles.flatMap((s) => loadStyledPresets(s).map((p) => ({ key: `${s} ${p.id}`, design: p.design })))
const find = (key: string) => all.find((b) => b.key === key)!
const r3 = (x: number) => Math.round(x * 1000) / 1000
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

describe('critic code probes', () => {
  if (PROBE.includes('A'))
    it('A: numbers that exist in both the starting code and this attempt', { timeout: 600_000 }, () => {
      const out: Record<string, unknown> = {}
      for (const b of all) {
        const m = designHead(b.design) as any
        const pts: number[] = []
        for (let i = 0; i <= 24; i++) {
          const z = m.zBack + 8 + ((m.zFace - 4 - (m.zBack + 8)) * i) / 24
          for (let j = 0; j <= 40; j++) {
            const q = m.point(z, 0.06 + ((Math.PI - 0.12) * j) / 40)
            pts.push(r3(q[0]), r3(q[1]), r3(q[2]))
          }
        }
        out[b.key] = { zStop: m.zStop, zFront: m.zFront, zBack: m.zBack, zFace: m.zFace, ycm: m.ycm, muzzleVertical: b.design.params.muzzleVertical, hm0: m.hm0, B: m.B, zMouthCorner: m.zMouthCorner, zSeamCorner: m.zSeamCorner, zNoseFront: m.zNoseFront ?? null, noseY: m.noseY, pts }
      }
      writeFileSync(`${OUT}/probeA.json`, JSON.stringify(out))
    })

  if (PROBE.includes('B'))
    it('B: old design, and a model rebuilt from its tables', { timeout: 600_000 }, () => {
      const lines: string[] = []
      const old = { ...find('toony wolf').design.params } as Record<string, unknown>
      delete old.noseTilt
      const s = sanitizeParams(old)
      lines.push(`sanitize without noseTilt -> ${s.noseTilt}; keys changed: ${Object.keys(old).filter((k) => (s as any)[k] !== old[k]).join(',') || 'none'}`)
      lines.push(`sanitize noseTilt 'x' -> ${sanitizeParams({ ...old, noseTilt: 'x' }).noseTilt}; 999 -> ${sanitizeParams({ ...old, noseTilt: 999 }).noseTilt}; -5 -> ${sanitizeParams({ ...old, noseTilt: -5 }).noseTilt}`)
      const cases: [string, Record<string, number>][] = [
        ['toony wolf', {}],
        ['toony cat', {}],
        ['realistic ferret', {}],
        ['realistic ferret', { noseWidth: 120, noseHeight: 90 }],
        ['toony rabbit', { noseHeight: 90, noseTilt: 60 }],
        ['realistic dragon', { noseWidth: 120 }],
      ]
      for (const [key, over] of cases) {
        const d = structuredClone(find(key).design)
        Object.assign(d.params, over)
        const m1 = designHead(d) as any
        const t0 = performance.now()
        const m2 = designHead(d, m1.tables) as any
        const ms2 = performance.now() - t0
        let worst = 0
        const cmp = (a: number, b: number) => (worst = Math.max(worst, Math.abs(a - b)))
        m1.noseOutline.forEach((q: any, i: number) => (cmp(q.z, m2.noseOutline[i].z), cmp(q.theta, m2.noseOutline[i].theta)))
        m1.lip.params.forEach((q: any, i: number) => (cmp(q.z, m2.lip.params[i].z), cmp(q.theta, m2.lip.params[i].theta)))
        cmp(m1.zNoseFront, m2.zNoseFront)
        cmp(m1.noseFrame.halfWidth, m2.noseFrame.halfWidth)
        cmp(m1.noseFrame.halfHeight, m2.noseFrame.halfHeight)
        const rnd = rng(7)
        for (let i = 0; i < 300; i++) {
          const z = m1.zBack + 1 + rnd() * (m1.zFront - m1.zBack - 1.01)
          const th = rnd() * Math.PI
          const a = m1.point(z, th)
          const c = m2.point(z, th)
          cmp(a[0], c[0]), cmp(a[1], c[1]), cmp(a[2], c[2])
        }
        lines.push(`${key} ${JSON.stringify(over)}: rebuilt from tables, worst difference ${worst.toExponential(2)}; rebuild with tables ${ms2.toFixed(0)} ms`)
      }
      writeFileSync(`${OUT}/probeB.txt`, lines.join('\n') + '\n')
    })

  if (PROBE.includes('C'))
    it('C: nose sliders in 1 mm steps on bases where a big nose has to be made smaller', { timeout: 900_000 }, () => {
      const lines: string[] = []
      const rows: unknown[] = []
      for (const key of ['realistic ferret', 'realistic dragon', 'toony rabbit', 'realistic fox']) {
        const p0 = find(key).design.params
        for (const [slider, lo, hi] of [['noseWidth', 20, 120], ['noseHeight', 15, 90], ['noseProtrusion', 0, 35]] as const) {
          const vals: { v: number; W: number; H: number; rise: number; lead: number; ms: number }[] = []
          for (let v = lo; v <= hi; v++) {
            const t0 = performance.now()
            const m = new HeadModel({ ...p0, [slider]: v }) as any
            const ms = performance.now() - t0
            vals.push({ v, W: 2 * m.nose.halfW, H: 2 * m.nose.halfH, rise: m.nose.rise - m.nose.toe / 2, lead: m.zNoseFront - m.zFront, ms })
          }
          rows.push({ key, slider, vals })
          const step = (f: (x: (typeof vals)[0]) => number) => {
            let best = 0
            let at = lo
            for (let i = 1; i < vals.length; i++) {
              const d = Math.abs(f(vals[i]) - f(vals[i - 1]))
              if (d > best) (best = d), (at = vals[i].v)
            }
            return `${best.toFixed(2)}@${at}`
          }
          const main = slider === 'noseWidth' ? (x: (typeof vals)[0]) => x.W : slider === 'noseHeight' ? (x: (typeof vals)[0]) => x.H : (x: (typeof vals)[0]) => x.rise
          let deadFrom = hi
          for (let i = vals.length - 1; i > 0 && Math.abs(main(vals[i]) - main(vals[i - 1])) < 0.02; i--) deadFrom = vals[i - 1].v
          let deadTo = lo
          for (let i = 1; i < vals.length && Math.abs(main(vals[i]) - main(vals[i - 1])) < 0.02; i++) deadTo = vals[i].v
          const ms = vals.map((x) => x.ms).sort((a, b) => a - b)
          const slow = vals.reduce((a, b) => (b.ms > a.ms ? b : a))
          const def = vals.find((x) => x.v === Math.round(p0[slider]))
          lines.push(`${key} ${slider} (default ${p0[slider]}): built ${main(vals[0]).toFixed(1)} .. ${def ? main(def).toFixed(1) : '?'} .. ${main(vals[vals.length - 1]).toFixed(1)} | biggest step per mm: W ${step((x) => x.W)}, H ${step((x) => x.H)}, rise ${step((x) => x.rise)}, lead ${step((x) => x.lead)} | dead up to ${deadTo} and from ${deadFrom} | ms median ${ms[ms.length >> 1].toFixed(0)}, max ${slow.ms.toFixed(0)}@${slow.v}`)
        }
      }
      writeFileSync(`${OUT}/probeC.txt`, lines.join('\n') + '\n')
      writeFileSync(`${OUT}/probeC.json`, JSON.stringify(rows))
    })

  if (PROBE.includes('D'))
    it('D: random combinations of the muzzle, nose and mouth sliders: valid, and no jump for 1 mm more', { timeout: 900_000 }, () => {
      const keys = ['noseWidth', 'noseHeight', 'noseProtrusion', 'noseShape', 'noseTilt', 'muzzleWidth', 'muzzleHeight', 'muzzleTaper', 'muzzleTipRound', 'muzzleLength', 'muzzleSlope', 'muzzleBoxiness', 'muzzleVertical', 'chinRecede', 'philtrumLength', 'lipCurve', 'lipWidth', 'lipPuff']
      const defs = PARAM_DEFS.filter((d) => keys.includes(d.key))
      const rnd = rng(20261218)
      const rows: any[] = []
      for (let n = 0; n < 90; n++) {
        const b = all[Math.floor(rnd() * all.length)]
        const d = structuredClone(b.design)
        const over: Record<string, number> = {}
        for (const def of defs) {
          if (rnd() < 0.55) continue
          let v = def.min + rnd() * (def.max - def.min)
          if (def.key === 'muzzleLength') v = Math.max(25, v)
          v = Math.round(v / def.step) * def.step
          over[def.key] = v
        }
        Object.assign(d.params, over)
        const row: any = { n, key: b.key, over }
        try {
          const t0 = performance.now()
          const m = designHead(d) as any
          row.ms = performance.now() - t0
          const { origin, up } = m.noseFrame
          const upOf = (q: number[]) => (q[1] - origin[1]) * up[1] + (q[2] - origin[2]) * up[2]
          const bs = m.noseOutline.map((q: any) => upOf(m.point(q.z, q.theta)))
          const pole = upOf(m.point(m.zFront, 0))
          row.below = pole - Math.min(...bs)
          row.above = Math.max(...bs) - pole
          row.minV = Math.min(...m.noseOutline.map((q: any) => m.vOfZ(q.z)))
          const c = m.noseOutline.map((q: any) => [q.theta, m.vOfZ(q.z)])
          const side = (a: number[], e: number[], q: number[]) => (e[0] - a[0]) * (q[1] - a[1]) - (e[1] - a[1]) * (q[0] - a[0])
          let cross = 0
          for (let i = 1; i < c.length; i++) for (let j = i + 2; j < c.length; j++) if (side(c[i - 1], c[i], c[j - 1]) * side(c[i - 1], c[i], c[j]) < 0 && side(c[j - 1], c[j], c[i - 1]) * side(c[j - 1], c[j], c[i]) < 0) cross++
          row.cross = cross
          const lp = m.lip.params.map((q: any) => m.point(q.z, q.theta))
          row.lipFinite = lp.every((q: number[]) => q.every((x) => Number.isFinite(x)))
          let turn = 0
          for (let i = 2; i < lp.length; i++) {
            const d0 = [lp[i - 1][0] - lp[i - 2][0], lp[i - 1][1] - lp[i - 2][1], lp[i - 1][2] - lp[i - 2][2]]
            const d1 = [lp[i][0] - lp[i - 1][0], lp[i][1] - lp[i - 1][1], lp[i][2] - lp[i - 1][2]]
            const l = Math.hypot(...d0) * Math.hypot(...d1)
            if (l > 1e-9) turn = Math.max(turn, (Math.acos(Math.max(-1, Math.min(1, (d0[0] * d1[0] + d0[1] * d1[1] + d0[2] * d1[2]) / l))) * 180) / Math.PI)
          }
          row.lipTurn = turn
          // Is the nose the frontmost thing on the viewport mesh?
          const mesh = buildHeadMesh(m)
          let zNose = -Infinity
          let zOther = -Infinity
          let bad = 0
          for (let i = 0; i < mesh.positions.length / 3; i++) {
            const z = mesh.positions[i * 3 + 2]
            if (!Number.isFinite(z)) {
              bad++
              continue
            }
            if (z < m.zFront - 60) continue
            const h = m.hull(m.zOfV(Math.max(mesh.uvs[i * 2 + 1], 1e-6)), (2 * mesh.uvs[i * 2] - 1) * Math.PI)
            if (m.noseLift(h[0], h[1], h[2]) > 0) zNose = Math.max(zNose, z)
            else zOther = Math.max(zOther, z)
          }
          row.lead = zNose - zOther
          row.badVerts = bad
          row.W = 2 * m.nose.halfW
          row.H = 2 * m.nose.halfH
          for (const k of ['noseWidth', 'noseHeight'] as const) {
            if (d.params[k] + 1 > (k === 'noseWidth' ? 120 : 90)) continue
            const m1 = designHead({ ...d, params: { ...d.params, [k]: d.params[k] + 1 } }) as any
            row[`dW_${k}`] = 2 * m1.nose.halfW - row.W
            row[`dH_${k}`] = 2 * m1.nose.halfH - row.H
          }
        } catch (e) {
          row.threw = String((e as Error).message ?? e).slice(0, 200)
        }
        rows.push(row)
      }
      writeFileSync(`${OUT}/probeD.json`, JSON.stringify(rows))
    })

  if (PROBE.includes('E'))
    it('E: wearer alignment with the held snout; mesh rows', { timeout: 600_000 }, () => {
      const lines: string[] = []
      for (const key of ['toony ferret', 'toony cat', 'toony wolf', 'realistic ferret']) {
        const p = find(key).design.params
        const a = alignEyes(p, 'face') as any
        const m = new HeadModel(a.params) as any
        lines.push(`${key}: alignEyes mode ${a.mode}, reached ${a.reached}; muzzleVertical ${p.muzzleVertical} -> ${a.params.muzzleVertical}; built snout centre (ycm) ${m.ycm.toFixed(2)}; before ${(new HeadModel(p) as any).ycm.toFixed(2)}`)
      }
      for (const key of ['toony wolf', 'toony cat', 'realistic fox']) {
        const m = designHead(find(key).design) as any
        const rows = m.meshRows(170) as Float64Array
        let front = 0
        let widest = 0
        let narrowest = 1
        for (let j = 1; j < rows.length; j++) {
          const dv = rows[j] - rows[j - 1]
          widest = Math.max(widest, dv)
          narrowest = Math.min(narrowest, dv)
          if (dv < 0.75 / 170) front++
        }
        lines.push(`${key}: mesh rows 170: ${front} rows closer than 0.75/170; spacing x uniform: narrowest ${(narrowest * 170).toFixed(2)}, widest ${(widest * 170).toFixed(2)}`)
      }
      writeFileSync(`${OUT}/probeE.txt`, lines.join('\n') + '\n')
    })
})
