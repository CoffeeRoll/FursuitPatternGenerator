/**
 * Refine leg 1 probe (scratch, never commit): lip numbers and unsplit stretch of the muzzle pieces.
 *   OUT=file WHO=toony:wolf,realistic:ferret LIST='[{},{"lipPuff":0,"__x":{"a":6}}]' [SPLIT=1] npx vitest run tests/_r1.test.ts
 */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { buildPattern, DEFAULT_PATTERN_OPTIONS } from '../src/pattern/buildPattern'
import { designHead } from '../src/model/designHead'

it('r1', () => {
  const who = (process.env.WHO || 'toony:wolf').split(',')
  const list = JSON.parse(process.env.LIST || '[{}]') as Record<string, unknown>[]
  const split = process.env.SPLIT === '1'
  const noPat = process.env.NOPAT === '1'
  const lines: string[] = []
  const f1 = (v: number) => v.toFixed(1)
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const key = `${style}:${pr.id}`
      if (!who.includes(key) && !who.includes(style) && !who.includes('all')) continue
      for (const over of list) {
        const d = structuredClone(pr.design)
        const ov = { ...over } as Record<string, unknown>
        ;(globalThis as unknown as { __LIPX?: unknown }).__LIPX = ov.__x
        delete ov.__x
        Object.assign(d.params, ov)
        try {
          const m = designHead(d) as unknown as { dbgLip: Record<string, number>; lipShape: { amp: number } | null; lip: { frontStart: number; lobe: number; params: { z: number; theta: number }[] }; point(z: number, t: number): number[]; zStop: number }
          const g = m.dbgLip
          const L = m.lip
          const pts = L.params.map((q) => m.point(q.z, q.theta))
          let iLow = L.frontStart
          for (let i = L.frontStart; i < pts.length; i++) if (pts[i][1] < pts[iLow][1]) iLow = i
          let txt = `${key} ${JSON.stringify(over)}\n    hang=${f1(g.hang)} P=${f1(g.P)} D=${f1(g.D)} room=${f1(g.room)} join-corner=${f1(g.yJoin - g.yCorner)} lobe-corner=${f1(g.yLobe - g.yCorner)} xJoin=${f1(g.xJoin)} xLobe=${f1(g.xLobe)} xEnd=${f1(g.xEnd)} rFront=${f1(g.rFront)} amp0=${g.amp0.toFixed(2)} amp=${m.lipShape ? m.lipShape.amp.toFixed(2) : 'NONE'} fs/lobe=${L.frontStart}/${L.lobe} iLow=${iLow} zStop=${f1(m.zStop)}`
          if (!noPat) {
            const r = buildPattern(d, { ...DEFAULT_PATTERN_OPTIONS, autoSplit: split ? DEFAULT_PATTERN_OPTIONS.autoSplit : 0 })
            const worst: Record<string, number> = {}
            for (const p of r.pieces) {
              const mm = /Muzzle side|Muzzle top|Lower jaw/.exec(p.name)
              if (!mm || (p.group !== 'fur' && p.group !== 'foam')) continue
              const k = `${p.group}:${mm[0].replace('Muzzle ', 'M.').replace('Lower jaw', 'L.jaw')}`
              worst[k] = Math.max(worst[k] ?? 0, p.stats.maxStretch)
            }
            const sp = r.warnings.filter((w) => /split/.test(w)).map((w) => w.split(' ')[0]).join('+')
            const st = r.warnings.filter((w) => /stretch to fit/.test(w)).length
            txt += `\n    ` + Object.keys(worst).sort().map((k) => `${k} ${worst[k].toFixed(3)}`).join(' | ') + (split ? ` splits=${sp || 0} stretchWarn=${st}` : '')
          }
          if (process.env.SUM === '1') {
            const r = buildPattern(d, DEFAULT_PATTERN_OPTIONS)
            const sp = r.warnings.filter((w) => /split/.test(w)).map((w) => w.split(' ')[0]).join('+')
            const st = r.warnings.filter((w) => /stretch to fit/.test(w)).map((w) => w.replace(/ needs up to /, ' ').replace(/ stretch to fit.*/, '').replace('Muzzle ', 'M.'))
            const wf: Record<string, number> = { fur: 0, foam: 0 }
            for (const p of r.pieces) if (p.group === 'fur' || p.group === 'foam') wf[p.group] = Math.max(wf[p.group], p.stats.maxStretch)
            const names = r.pieces.filter((p) => (p.group === 'fur' || p.group === 'foam') && / · (upper|lower|front|back)/.test(p.name)).map((p) => p.group[1] + ':' + p.name.replace('Muzzle ', 'M.').replace(/ · /g, '/')).join(', ')
            txt = `${key} V${list.indexOf(over)} sp=${sp || 0} amp=${m.lipShape ? m.lipShape.amp.toFixed(1) : 'NONE'} fur=${wf.fur.toFixed(3)} foam=${wf.foam.toFixed(3)} jc=${f1(g.yJoin - g.yCorner)} xL/xE=${f1(g.xLobe)}/${f1(g.xEnd)} fs/lobe=${L.frontStart}/${L.lobe}/${iLow} warn=[${st.join('; ')}] ${names.length > 0 ? names.split(', ').filter((n) => !/Cheek/.test(n)).map((n) => n.slice(0, 16)).join(',') : ''}`
          }
          lines.push(txt)
        } catch (e) {
          lines.push(`${key} ${JSON.stringify(over)} ERROR ${(e as Error).message}`)
        }
      }
    }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 1800000)
