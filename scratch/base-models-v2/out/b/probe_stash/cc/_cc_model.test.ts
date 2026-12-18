// Scratch probe (code review): purity, cost, leaks of the lip and nose shapes, and what moved
// elsewhere on the head against the starting code. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { headOptions } from '../src/model/designHead'
import type { Design } from '../src/model/design'
import { loadStyledPresets } from './presetLoader'
// The code this work started from (commit 2dead80), extracted outside the checkout.
import { HeadModel as BaseModel } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/headModel'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
type Style = 'toony' | 'realistic'
type V3 = [number, number, number]
const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const find = (style: Style, id: string): Design => structuredClone(sets[style].find((p) => p.id === id)!.design)
const all = (['toony', 'realistic'] as const).flatMap((style) => sets[style].map((p) => [style, p.id] as const))
const r2 = (x: number) => Math.round(x * 100) / 100
const dist = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

interface Inner {
  hull(z: number, theta: number): V3
  lipDisp(q: V3): number
  noseLift(x: number, y: number, z: number, core: boolean): number
  traceNoseRim(): Float64Array
  buildLip(): unknown
}
const inner = (m: HeadModel) => m as unknown as Inner

it('purity: a model rebuilt from its tables is the same model', { timeout: 600000 }, () => {
  const lines: string[] = []
  for (const [style, id] of [['toony', 'cat'], ['realistic', 'wolf'], ['toony', 'dragon']] as const) {
    const d = find(style, id)
    const a = new HeadModel(d.params, undefined, headOptions(d))
    // Another model with another nose shape in between, to disturb any shared state.
    const other = new HeadModel({ ...d.params, noseShape: 0.1, nosePosition: 0.9 })
    const b = new HeadModel(d.params, a.tables, headOptions(d))
    let rim = 0
    for (let i = 0; i < a.noseRim.length; i++) rim = Math.max(rim, Math.abs(a.noseRim[i] - b.noseRim[i]))
    let lip = 0
    for (let i = 0; i < a.lip.params.length; i++) lip = Math.max(lip, Math.abs(a.lip.params[i].z - b.lip.params[i].z), Math.abs(a.lip.params[i].theta - b.lip.params[i].theta))
    let pts = 0
    for (let i = 0; i <= 40; i++)
      for (let j = 0; j <= 24; j++) {
        const z = a.zFront - (i / 40) * 0.5 * (a.zFront - a.zBack)
        const th = (Math.PI * j) / 24
        // Interleave with the other model's evaluation.
        other.point(z, th)
        pts = Math.max(pts, dist(a.point(z, th), b.point(z, th)))
      }
    lines.push(`${style}:${id} rimDiff ${rim} lipDiff ${lip} pointDiff ${pts} zNoseDiff ${Math.abs(a.zNose - b.zNose)} lipLen ${a.lip.params.length}/${b.lip.params.length}`)
  }
  writeFileSync(`${OUT}/purity.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(3)
})

it('cost: full build and rebuild from tables, against the starting code', { timeout: 600000 }, () => {
  const lines: string[] = ['base  new: full / fromTables / rim / lip   start: full / fromTables   (ms, best of 5)']
  const best = (f: () => void, n = 5) => {
    let t = Infinity
    for (let i = 0; i < n; i++) {
      const t0 = performance.now()
      f()
      t = Math.min(t, performance.now() - t0)
    }
    return t
  }
  for (const [style, id] of [['toony', 'cat'], ['toony', 'ferret'], ['realistic', 'wolf'], ['toony', 'wolf'], ['realistic', 'otter'], ['toony', 'dragon']] as const) {
    const d = find(style, id)
    const opts = headOptions(d)
    const m = new HeadModel(d.params, undefined, opts)
    const tables = m.tables
    const b = new BaseModel(d.params, undefined, opts)
    const bt = b.tables
    const nFull = best(() => new HeadModel(d.params, undefined, opts))
    const nTab = best(() => new HeadModel(d.params, tables, opts), 9)
    const nRim = best(() => inner(m).traceNoseRim(), 9)
    const nLip = best(() => inner(m).buildLip(), 9)
    const bFull = best(() => new BaseModel(d.params, undefined, opts))
    const bTab = best(() => new BaseModel(d.params, bt, opts), 9)
    lines.push(`${style}:${id}  new ${r2(nFull)} / ${r2(nTab)} / ${r2(nRim)} / ${r2(nLip)}   start ${r2(bFull)} / ${r2(bTab)}`)
  }
  writeFileSync(`${OUT}/cost.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(7)
})

it('leaks: lip displacement far from the lip line, nose lift off the nose cap', { timeout: 600000 }, () => {
  const lines: string[] = ['base | lip: max|d| overall, max|d| >30mm from line (where x,y,z; dist) | nose: max lift outside rim (overlay, core) where']
  for (const [style, id] of all) {
    const d = find(style, id)
    const m = new HeadModel(d.params, undefined, headOptions(d))
    const im = inner(m)
    const line = m.lip.params.map((q) => im.hull(q.z, q.theta))
    const toLine = (q: V3) => {
      let bestD = Infinity
      const x = Math.abs(q[0])
      for (let i = 0; i + 1 < line.length; i++) {
        const a = line[i]
        const b = line[i + 1]
        const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
        const t = Math.min(1, Math.max(0, ((x - a[0]) * u[0] + (q[1] - a[1]) * u[1] + (q[2] - a[2]) * u[2]) / (u[0] * u[0] + u[1] * u[1] + u[2] * u[2] || 1)))
        bestD = Math.min(bestD, Math.hypot(x - a[0] - t * u[0], q[1] - a[1] - t * u[1], q[2] - a[2] - t * u[2]))
      }
      return bestD
    }
    let dAll = 0
    let dFar = 0
    let farAt = ''
    let liftOut = 0
    let coreOut = 0
    let liftAt = ''
    const n = m.noseRim.length - 1
    for (let i = 0; i <= 220; i++) {
      const s = i / 220
      const z = m.zFront - s * s * (m.zFront - m.zBack) * 0.75
      for (let j = 0; j <= 120; j++) {
        const th = (Math.PI * j) / 120
        const q = im.hull(z, th)
        const disp = Math.abs(im.lipDisp(q))
        if (disp > dAll) dAll = disp
        if (disp > 0.05) {
          const far = toLine(q)
          if (far > 30 && disp > dFar) {
            dFar = disp
            farAt = `${r2(q[0])},${r2(q[1])},${r2(q[2])}; ${r2(far)} mm`
          }
        }
        // Outside the nose's edge on this meridian (rim is tabulated on the same 121 meridians).
        const rimZ = m.noseRim[Math.round((j * n) / 120)]
        if (z < rimZ - 1.5) {
          const over = Math.abs(im.noseLift(q[0], q[1], q[2], false))
          const core = Math.abs(im.noseLift(q[0], q[1], q[2], true))
          if (over > liftOut || core > coreOut) {
            if (over > liftOut) liftOut = over
            if (core > coreOut) coreOut = core
            liftAt = `${r2(q[0])},${r2(q[1])},${r2(q[2])} th ${r2((th * 180) / Math.PI)} rimZ ${r2(rimZ)}`
          }
        }
      }
    }
    lines.push(`${style}:${id} | lip ${r2(dAll)}, far ${r2(dFar)} (${farAt}) | nose out ${r2(liftOut)}, ${r2(coreOut)} ${liftAt}`)
  }
  writeFileSync(`${OUT}/leaks.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(25)
})

it('elsewhere: what moved against the starting code', { timeout: 600000 }, () => {
  const lines: string[] = ['base | dzFront dzNose-vs-start-front dzBack dMeridian | eye ear cheek moved (mm) | dzMouthCorner dzStop dzSeamCorner | cranium max move | muzzle stations (top dy / side dx / bottom dy at 25,50,75% of the snout) | dv*L at z=0']
  for (const [style, id] of all) {
    const d = find(style, id)
    const opts = headOptions(d)
    const m = new HeadModel(d.params, undefined, opts)
    const b = new BaseModel(d.params, undefined, opts)
    let cran = 0
    for (let i = 0; i <= 30; i++)
      for (let j = 0; j <= 24; j++) {
        const z = b.zBack + 1 + (i / 30) * (b.zFace - 25 - b.zBack)
        const th = (Math.PI * j) / 24
        cran = Math.max(cran, dist(m.point(z, th), b.point(z, th)))
      }
    const stations: string[] = []
    for (const f of [0.25, 0.5, 0.75]) {
      const z = b.zFace + f * (b.zFront - b.zFace)
      const top = m.point(z, 0)[1] - b.point(z, 0)[1]
      const side = Math.abs(m.point(z, Math.PI / 2)[0]) - Math.abs(b.point(z, Math.PI / 2)[0])
      const bottom = m.point(z, Math.PI)[1] - b.point(z, Math.PI)[1]
      stations.push(`${r2(top)}/${r2(side)}/${r2(bottom)}`)
    }
    lines.push(
      `${style}:${id} | ${r2(m.zFront - b.zFront)} ${r2(m.zNose - b.zFront)} ${r2(m.zBack - b.zBack)} ${r2(m.meridianLength - b.meridianLength)} | ${r2(dist(m.eye.center, b.eye.center))} ${r2(dist(m.ear.point, b.ear.point))} ${r2(dist(m.cheekCenter, b.cheekCenter))} | ${r2(m.zMouthCorner - b.zMouthCorner)} ${r2(m.zStop - b.zStop)} ${r2(m.zSeamCorner - b.zSeamCorner)} | ${r2(cran)} | ${stations.join('  ')} | ${r2((m.vOfZ(0) - b.vOfZ(0)) * m.meridianLength)}`,
    )
  }
  writeFileSync(`${OUT}/elsewhere.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(25)
})
