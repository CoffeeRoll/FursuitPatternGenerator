import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

// Base surface under the nose, in the nose frame: depth c at the top, bottom and side of the outline.
it('dbg8', () => {
  const out: string[] = []
  const who = process.env.WHO
  const list: { style: 'toony' | 'realistic'; id: string }[] = []
  if (!who || who === 'all') {
    for (const st of ['toony', 'realistic'] as const) for (const p of loadStyledPresets(st)) list.push({ style: st, id: p.id })
  } else for (const w of who.split(',')) list.push({ style: w.split(':')[0] as 'toony' | 'realistic', id: w.split(':')[1] })
  for (const { style, id } of list) {
    const pr = loadStyledPresets(style).find((p) => p.id === id)!
    const d = structuredClone(pr.design)
    if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
    const m = designHead(d) as any
    const N = m.nose
    const f = (x: number, y: number, z: number) => m.sculpt(x, y, z)
    const col = (a: number, b: number): number | null => {
      const t = m.march(f, a, N.oy + b * N.ty + N.far * N.ny, N.oz + b * N.tz + N.far * N.nz, 0, -N.ny, -N.nz, 2 * N.far)
      return t === null ? null : N.far - t
    }
    const W = N.halfW, H = N.halfH
    const fx = (v: number | null) => (v === null ? 'null' : v.toFixed(1))
    const c0 = col(0, 0)
    const prof: string[] = []
    for (let k = -6; k <= 6; k++) prof.push(fx(col(0, (k / 4) * H)))
    const side: string[] = []
    const bw = N.bHi - 0.25 * (N.bHi - N.bLo)
    for (let k = 0; k <= 6; k++) side.push(fx(col((k / 4) * W, bw)))
    out.push(`${style}:${id} W ${W.toFixed(1)} H ${H.toFixed(1)} rise ${N.rise.toFixed(1)} toe ${N.toe.toFixed(1)} bLo ${N.bLo.toFixed(1)} bHi ${N.bHi.toFixed(1)} topR ${m.topR.toFixed(1)} topK ${m.topK.toFixed(2)} rTip ${m.rTip.toFixed(1)} c0 ${fx(c0)}`)
    out.push(`   centre c(b = -1.5H..1.5H step H/4): ${prof.join(' ')}`)
    out.push(`   row at b=${bw.toFixed(1)} c(a = 0..1.5W step W/4): ${side.join(' ')}`)
  }
  writeFileSync(process.env.OUT || '/tmp/claude-0/s/720324897355/scratchpad/v2/out/a/dbg8.txt', out.join('\n'))
})
