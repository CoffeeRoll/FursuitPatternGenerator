/**
 * Code-review probes (scratch, never commit). Runs on the attempt and on an export of the starting code.
 *   OUT=/abs/file.json TAG=new|base npx vitest run tests/_cc.test.ts
 */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildHeadMesh } from '../src/render/headGeometry'
import type { HeadModel } from '../src/model/headModel'
import type { Design } from '../src/model/design'

type Priv = Record<string, unknown>
const priv = (m: HeadModel): Priv => m as unknown as Priv
const num = (v: unknown): number => (typeof v === 'number' ? v : NaN)
const r2 = (v: number): number => Math.round(v * 100) / 100
const DEG = Math.PI / 180

function bases(): { name: string; design: Design }[] {
  const out: { name: string; design: Design }[] = []
  for (const style of ['toony', 'realistic'] as const) {
    for (const { id, design } of loadStyledPresets(style)) out.push({ name: `${style}:${id}`, design })
  }
  return out
}

function withParams(design: Design, patch: Record<string, number>): Design {
  return { ...design, params: { ...design.params, ...patch } }
}

/** Top y, bottom y and widest half-width of the finished surface in the plane z. */
function slice(m: HeadModel, z: number): number[] {
  if (!(z < m.zFront - 0.2)) return [NaN, NaN, NaN]
  let w = 0
  for (let i = 0; i <= 90; i++) w = Math.max(w, Math.abs(m.point(z, (Math.PI * i) / 90)[0]))
  return [r2(m.point(z, 0)[1]), r2(m.point(z, Math.PI)[1]), r2(w)]
}

function maxMove(a: Float32Array, b: Float32Array): number {
  let d = 0
  for (let i = 0; i < a.length; i += 3) d = Math.max(d, Math.hypot(a[i] - b[i], a[i + 1] - b[i + 1], a[i + 2] - b[i + 2]))
  return r2(d)
}

function minTime(n: number, f: () => void): number {
  let best = Infinity
  for (let i = 0; i < n; i++) {
    const t0 = performance.now()
    f()
    best = Math.min(best, performance.now() - t0)
  }
  return r2(best)
}

it('code review probes', () => {
  const tag = process.env.TAG || 'new'
  const res: Record<string, unknown> = { tag }
  const all = bases()

  // 1. Per base: where things are (same planes in both codes: zFace and zTip0 do not depend on the nose).
  const per: Record<string, unknown> = {}
  for (const { name, design } of all) {
    const m = designHead(design)
    const pv = priv(m)
    const zTip0 = num(pv.zTip0)
    const zFace = m.zFace
    const planes = [zTip0 - 3, zTip0 - 8, zTip0 - 15, zTip0 - 25, zFace + 0.5 * (zTip0 - zFace), zFace + 0.2 * (zTip0 - zFace)]
    const nose = pv.nose as Priv | null
    const lipShape = pv.lipShape as Priv | null
    const p = design.params as unknown as Record<string, number>
    per[name] = {
      zFace: r2(zFace),
      zTip0: r2(zTip0),
      zFront: r2(m.zFront),
      zStop: r2(num(pv.zStop)),
      zMouthCorner: r2(num(pv.zMouthCorner)),
      yCorner: r2(m.point(num(pv.zMouthCorner), 0.72 * Math.PI)[1]),
      slices: planes.map((z) => slice(m, z)),
      rTip: r2(num(pv.rTip)),
      recede: r2(num(pv.recede)),
      rake: r2(num(pv.rake)),
      tiltMaxDeg: r2(num(pv.tiltMax) / DEG),
      tiltAsked: p.noseTilt,
      tiltUsedDeg: nose && typeof nose.sn === 'number' ? r2(Math.asin(nose.sn) / DEG) : NaN,
      noseW: nose ? r2(num(nose.W)) : NaN,
      noseH: nose ? r2(num(nose.H)) : NaN,
      noseD: nose ? r2(num(nose.D)) : NaN,
      noseCap: nose ? r2(num(nose.cap)) : NaN,
      asked: [p.noseWidth, p.noseHeight, p.noseProtrusion, p.noseShape, p.chinRecede, p.muzzleTipRound, p.muzzleLength],
      lipSettle: r2(num(pv.lipSettle)),
      lipAmp: lipShape ? r2(num(lipShape.amp)) : NaN,
    }
  }
  res.per = per

  // 2. Sliders: does each value move the head? (largest movement of a viewport-mesh vertex against the value before)
  const sliderBases = ['toony:ferret', 'toony:wolf', 'toony:cat', 'realistic:rabbit', 'realistic:bear', 'realistic:otter']
  const sweeps: Record<string, number[]> = {
    noseTilt: [0, 10, 20, 26, 30, 32, 34, 38, 44, 52, 60],
    noseProtrusion: [0, 3, 6, 9, 12, 16, 20, 25, 30, 35],
    chinRecede: [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.8, 1],
    lipPuff: [0, 0.01, 0.05],
  }
  const sl: Record<string, unknown> = {}
  if (tag === 'new' || process.env.SLIDERS === '1') {
    for (const name of sliderBases) {
      const b = all.find((x) => x.name === name)
      if (!b) continue
      const rows: Record<string, unknown> = {}
      for (const [key, values] of Object.entries(sweeps)) {
        let prev: Float32Array | null = null
        const row: unknown[] = []
        for (const v of values) {
          const m = designHead(withParams(b.design, { [key]: v }))
          const pos = buildHeadMesh(m).positions as Float32Array
          const pv = priv(m)
          const nose = pv.nose as Priv | null
          row.push({
            v,
            move: prev ? maxMove(prev, pos) : 0,
            tilt: nose && typeof nose.sn === 'number' ? r2(Math.asin(nose.sn) / DEG) : NaN,
            D: nose ? r2(num(nose.D)) : NaN,
            cap: nose ? r2(num(nose.cap)) : NaN,
            lead: r2(m.zFront - num(pv.zTip0)),
            rake: r2(num(pv.rake)),
          })
          prev = pos
        }
        rows[key] = row
      }
      sl[name] = rows
    }
  }
  res.sliders = sl

  // 3. Cost and purity.
  const timing: Record<string, unknown> = {}
  for (const name of ['toony:ferret', 'realistic:wolf', 'realistic:rabbit']) {
    const b = all.find((x) => x.name === name)
    if (!b) continue
    let m = designHead(b.design)
    const full = minTime(3, () => {
      m = designHead(b.design)
    })
    const tables = m.tables
    let m2 = m
    const fromTables = minTime(5, () => {
      m2 = designHead(b.design, tables)
    })
    const regions = minTime(3, () => {
      buildRegions(m2, b.design)
    })
    const mesh = minTime(3, () => {
      buildHeadMesh(m2)
    })
    const zc = num(priv(m).zMouthCorner)
    const lipGrid = minTime(3, () => {
      for (let i = 0; i < 100; i++) for (let j = 0; j < 200; j++) m2.point(zc + ((m2.zFront - 0.5 - zc) * j) / 199, Math.PI * (0.55 + (0.45 * i) / 99))
    })
    // Same head whether built from scratch or from the tables the worker passes back.
    let pure = 0
    for (let i = 0; i <= 20; i++) {
      for (let j = 0; j <= 20; j++) {
        const z = zc + ((m.zFront - 0.3 - zc) * j) / 20
        const th = (Math.PI * i) / 20
        const a = m.point(z, th)
        const c = m2.point(z, th)
        pure = Math.max(pure, Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]))
      }
    }
    const t: Record<string, unknown> = { full, fromTables, regions, mesh, lipGrid, pure, lipLineSame: JSON.stringify(m.lip) === JSON.stringify(m2.lip) }
    const un = (m2 as unknown as { underNose?: (z: number, th: number) => unknown }).underNose
    if (un) {
      let hits = 0
      const zs: number[] = []
      for (let j = 0; j < 40; j++) zs.push(m2.zFront - 0.5 - j * 0.8)
      t.underNose1600 = minTime(2, () => {
        hits = 0
        for (const z of zs) for (let i = 0; i < 40; i++) if (un.call(m2, z, (Math.PI * i) / 39)) hits++
      })
      t.underNoseHits = hits
      t.pointNormal1600 = minTime(2, () => {
        for (const z of zs) {
          for (let i = 0; i < 40; i++) {
            m2.point(z, (Math.PI * i) / 39)
            m2.normal(z, (Math.PI * i) / 39)
          }
        }
      })
    }
    timing[name] = t
  }
  res.timing = timing

  writeFileSync(process.env.OUT || '/tmp/cc.json', JSON.stringify(res))
}, 600000)
