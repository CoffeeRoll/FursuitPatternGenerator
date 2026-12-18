// Scratch probe (code review): a closer look at the cases the extremes probe flagged. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { headOptions } from '../src/model/designHead'
import type { Design } from '../src/model/design'
import { PARAM_DEFS } from '../src/model/params'
import { loadStyledPresets } from './presetLoader'
import { HeadModel as BaseModel } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/headModel'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
type Style = 'toony' | 'realistic'
type V3 = [number, number, number]
type P = Partial<Design['params']>
const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const find = (style: Style, id: string): Design => structuredClone(sets[style].find((p) => p.id === id)!.design)
const r1 = (x: number) => Math.round(x * 10) / 10
const dist = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
interface Inner {
  hull(z: number, theta: number): V3
  noseLift(x: number, y: number, z: number, core: boolean): number
  lipShape: null | { ySplit: number; drop: number; xLobe: number; xJoin: number; yJoin: number; peak: number; yCorner: number; zCorner: number; zJoin: number }
}

it('where the nose lift lies outside the painted cap', { timeout: 600000 }, () => {
  const lines: string[] = []
  const cases: [Style, string, P][] = [
    ['toony', 'bear', { muzzleVertical: -110 }],
    ['toony', 'otter', { muzzleVertical: -110 }],
    ['toony', 'cat', { muzzleVertical: -110 }],
    ['toony', 'ferret', { muzzleVertical: -110 }],
    ['toony', 'rabbit', { muzzleVertical: -110 }],
    ['toony', 'rabbit', { muzzleVertical: -90 }],
    ['toony', 'rabbit', { muzzleVertical: -75 }],
    ['realistic', 'rabbit', { muzzleVertical: -110 }],
    ['realistic', 'cat', { muzzleVertical: -110 }],
    ['realistic', 'dragon', { muzzleSlope: 25, nosePosition: 0 }],
    ['realistic', 'dragon', { muzzleSlope: 25 }],
    ['toony', 'cat', { muzzleLength: 0, noseHeight: 90, noseWidth: 120 }],
    ['toony', 'cat', { muzzleLength: 0 }],
    ['toony', 'otter', { muzzleLength: 0 }],
  ]
  for (const [style, id, over] of cases) {
    const d = find(style, id)
    const opts = headOptions(d)
    const m = new HeadModel({ ...d.params, ...over }, undefined, opts)
    const b = new BaseModel({ ...d.params, ...over }, undefined, opts)
    const im = m as unknown as Inner
    const n = m.noseRim.length - 1
    let liftOut = 0
    let at = ''
    let area = 0
    for (let i = 0; i <= 200; i++) {
      const s = i / 200
      const z = m.zFront - s * s * (m.zFront - m.zBack) * 0.7
      for (let j = 0; j <= n; j++) {
        if (z >= m.noseRim[j] - 1) continue
        const q = im.hull(z, (Math.PI * j) / n)
        const lift = Math.max(Math.abs(im.noseLift(q[0], q[1], q[2], false)), Math.abs(im.noseLift(q[0], q[1], q[2], true)))
        if (lift > 0.3) area++
        if (lift > liftOut) {
          liftOut = lift
          at = `x ${r1(q[0])} y ${r1(q[1])} z ${r1(q[2])} theta ${r1((180 * j) / n)} (rim z there ${r1(m.noseRim[j])})`
        }
      }
    }
    const pole = m.point(m.zFront, 0)
    const bpole = b.point(b.zFront, 0)
    const rimTop = im.hull(m.noseRim[0], 0)
    const rimTip = im.hull(m.noseRim[n], Math.PI)
    lines.push(
      `${style}:${id} ${JSON.stringify(over)} | new pole y ${r1(pole[1])} z ${r1(pole[2])}; nose rim top y ${r1(rimTop[1])} z ${r1(rimTop[2])}, tip y ${r1(rimTip[1])} z ${r1(rimTip[2])}; noseY ${r1(m.noseY)}; gauge at pole ${r1(m.noseGauge(pole as V3))} | lift outside cap max ${r1(liftOut)} at ${at}; samples>0.3: ${area} | start pole y ${r1(bpole[1])} z ${r1(bpole[2])} noseY ${r1(b.noseY)}`,
    )
  }
  writeFileSync(`${OUT}/low.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(cases.length)
})

it('single slider extremes on short snouts: the lip line', { timeout: 900000 }, () => {
  const lines: string[] = ['base slider=value | new: points kept, longest step mm, most the kept line is off the crease mm | start: longest step mm']
  const keys = PARAM_DEFS.filter((def) => def.group === 'muzzle' || def.group === 'nose' || ['philtrumLength', 'lipCurve', 'lipWidth', 'lipPuff', 'mouthCornerOffset'].includes(def.key))
  for (const [style, id] of [['toony', 'cat'], ['toony', 'rabbit'], ['realistic', 'rabbit'], ['toony', 'otter'], ['realistic', 'cat']] as const) {
    const d = find(style, id)
    const opts = headOptions(d)
    for (const def of keys) {
      for (const x of [def.min, def.max]) {
        const over = { [def.key]: x } as P
        let cell: string
        try {
          const m = new HeadModel({ ...d.params, ...over }, undefined, opts)
          const im = m as unknown as Inner
          const line = m.lip.params
          let step = 0
          for (let i = 1; i < line.length; i++) step = Math.max(step, dist(im.hull(line[i].z, line[i].theta), im.hull(line[i - 1].z, line[i - 1].theta)))
          // Height of the kept line above the crease (the zero of the lip's own height function).
          let off = 0
          const L = im.lipShape
          if (L) {
            const frontY = (xx: number) => {
              if (xx >= L.xJoin) return L.yJoin
              if (xx <= L.xLobe) {
                const u = 1 - (Math.sqrt(xx * xx + L.peak * L.peak) - L.peak) / (Math.sqrt(L.xLobe * L.xLobe + L.peak * L.peak) - L.peak)
                return L.ySplit - L.drop * (1 - u * u * u)
              }
              const t = (xx - L.xLobe) / (L.xJoin - L.xLobe)
              return L.ySplit - L.drop + (L.yJoin - L.ySplit + L.drop) * 0.5 * (1 - Math.cos(Math.PI * t))
            }
            const sweep = (z: number) => {
              if (z >= L.zJoin) return 0
              const w = z <= L.zCorner ? 1 : (L.zJoin - z) / (L.zJoin - L.zCorner)
              return w * w
            }
            for (let i = 1; i < line.length; i++) {
              for (let k = 0; k <= 6; k++) {
                const t = k / 6
                const q = im.hull(line[i - 1].z + t * (line[i].z - line[i - 1].z), line[i - 1].theta + t * (line[i].theta - line[i - 1].theta))
                off = Math.max(off, Math.abs(q[1] - (frontY(Math.abs(q[0])) - (L.yJoin - L.yCorner) * sweep(q[2]))))
              }
            }
          }
          const b = new BaseModel({ ...d.params, ...over }, undefined, opts)
          let bstep = 0
          for (let i = 1; i < b.lip.params.length; i++) bstep = Math.max(bstep, dist(b.point(b.lip.params[i].z, b.lip.params[i].theta), b.point(b.lip.params[i - 1].z, b.lip.params[i - 1].theta)))
          cell = `${line.length} ${r1(step)} ${r1(off)} | ${r1(bstep)}`
          if (line.length === 72 && step < 6 && off < 1.5) continue
        } catch (e) {
          cell = `THROW ${(e as Error).message}`
        }
        lines.push(`${style}:${id} ${def.key}=${x} | ${cell}`)
      }
    }
  }
  writeFileSync(`${OUT}/lipline.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBeGreaterThan(0)
})
