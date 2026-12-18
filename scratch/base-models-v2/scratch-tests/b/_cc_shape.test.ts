// Scratch probe (code review): shape changes against the starting code, measured slice by slice
// independent of the surface coordinates. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { headOptions } from '../src/model/designHead'
import type { Design } from '../src/model/design'
import { loadStyledPresets } from './presetLoader'
import { HeadModel as BaseModel } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/headModel'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
type Style = 'toony' | 'realistic'
const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const find = (style: Style, id: string): Design => structuredClone(sets[style].find((p) => p.id === id)!.design)
const all = (['toony', 'realistic'] as const).flatMap((style) => sets[style].map((p) => [style, p.id] as const))
const r1 = (x: number) => Math.round(x * 10) / 10
interface Surf {
  point(z: number, theta: number): number[]
}

/** Slice of a head at z as a polyline in (|x|, y), theta 0..PI. */
const slice = (m: Surf, z: number, n: number): [number, number][] => {
  const out: [number, number][] = []
  for (let j = 0; j <= n; j++) {
    const q = m.point(z, (Math.PI * j) / n)
    out.push([Math.abs(q[0]), q[1]])
  }
  return out
}
const toPolyline = (q: [number, number], line: [number, number][]): number => {
  let best = Infinity
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]
    const b = line[i + 1]
    const ux = b[0] - a[0]
    const uy = b[1] - a[1]
    const t = Math.min(1, Math.max(0, ((q[0] - a[0]) * ux + (q[1] - a[1]) * uy) / (ux * ux + uy * uy || 1)))
    best = Math.min(best, Math.hypot(q[0] - a[0] - t * ux, q[1] - a[1] - t * uy))
  }
  return best
}

it('slices: how far the new surface is from the start surface', { timeout: 600000 }, () => {
  const lines: string[] = ['base snoutLen | per station (cranium -40, face -10, snout 25%, 50%, 75%): maxGap / widest half-width new-start / top y new-start / bottom y new-start']
  for (const [style, id] of all) {
    const d = find(style, id)
    const opts = headOptions(d)
    const m = new HeadModel(d.params, undefined, opts)
    const b = new BaseModel(d.params, undefined, opts)
    const len = b.zFront - b.zFace
    const stations = [b.zFace - 40, b.zFace - 10, b.zFace + 0.25 * len, b.zFace + 0.5 * len, b.zFace + 0.75 * len]
    const cells = stations.map((z) => {
      const sn = slice(m, z, 180)
      const sb = slice(b, z, 360)
      let gap = 0
      for (const q of sn) gap = Math.max(gap, toPolyline(q, sb))
      const wide = (s: [number, number][]) => s.reduce((w, q) => Math.max(w, q[0]), 0)
      return `${r1(gap)} / ${r1(wide(sn) - wide(sb))} / ${r1(sn[0][1] - sb[0][1])} / ${r1(sn[sn.length - 1][1] - sb[sb.length - 1][1])}`
    })
    lines.push(`${style}:${id} ${r1(len)} | ${cells.join(' | ')}`)
  }
  writeFileSync(`${OUT}/shape.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(25)
})
