import { it } from 'vitest'
import { writeFileSync, mkdirSync } from 'node:fs'
import { loadStyledPresets as presetsNew } from './presetLoader'
import { designHead as designNew } from '../src/model/designHead'
import { loadStyledPresets as presetsOld } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/c/critic/basesrc/client/tests/presetLoader'
import { designHead as designOld } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/c/critic/basesrc/client/src/model/designHead'

it('cmp', () => {
  const OUT = process.env.OUT as string
  mkdirSync(OUT, { recursive: true })
  const log: string[] = []
  const say = (s: string) => { log.push(s); writeFileSync(`${OUT}/cmp.txt`, log.join('\n') + '\n') }
  const f = (x: number) => (!Number.isFinite(x) ? 'miss' : Math.abs(x) < 0.05 ? '0' : x.toFixed(1))
  say('== old (2dead80) vs new sculpted field (no lip or bump displacement), same rays; new minus old in mm (positive = surface moved outward); largest change per band of distance behind the NEW front pole: 4-15 / 15-30 / 30-60 / 60-150 mm')
  say('base | zFront old -> new | top line (bridge) | bottom line (chin, throat) | side at mid height | side upper quarter | side lower quarter | mouth corner moved dz dy | lip centre moved dz dy')
  for (const st of ['toony', 'realistic'] as const) {
    const pn = presetsNew(st), po = presetsOld(st)
    for (const p of pn) {
      const q = po.find((x: any) => x.id === p.id)
      if (!q) { say(`${st}:${p.id} | not in the old set`); continue }
      try {
        const mN: any = designNew(structuredClone(p.design)), mO: any = designOld(structuredClone(q.design))
        const zF = mN.zFront
        const ray = (m: any, o: number[], d: number[]): number | null => { try { const t = m.entryDistance(o, d); return t === null || t === undefined ? null : t } catch { return null } }
        const bands = [[4, 15], [15, 30], [30, 60], [60, 150]]
        const fam = (mk: (z: number) => [number[], number[]]) => bands.map(([a, b]) => {
          let worst = 0, miss = 0
          for (let s = a; s < b; s += 1) {
            const [o, d] = mk(zF - s)
            const tn = ray(mN, o, d), to = ray(mO, o, d)
            if (tn === null || to === null) { if ((tn === null) !== (to === null)) miss++; continue }
            const dl = to - tn
            if (Math.abs(dl) > Math.abs(worst)) worst = dl
          }
          return f(worst) + (miss ? `(${miss}miss)` : '')
        }).join(' ')
        const tt = ray(mN, [0, 500, zF - 40], [0, -1, 0]), tb = ray(mN, [0, -500, zF - 40], [0, 1, 0])
        const yTop = tt === null ? 0 : 500 - tt, yBot = tb === null ? -60 : -500 + tb
        const yMid = (yTop + yBot) / 2, H = yTop - yBot
        const top = fam((z) => [[0, 500, z], [0, -1, 0]])
        const bot = fam((z) => [[0, -500, z], [0, 1, 0]])
        const s0 = fam((z) => [[500, yMid, z], [-1, 0, 0]])
        const s1 = fam((z) => [[500, yMid + 0.25 * H, z], [-1, 0, 0]])
        const s2 = fam((z) => [[500, yMid - 0.25 * H, z], [-1, 0, 0]])
        const lipPt = (m: any, i: number) => { const a = m.lip.params[i]; return m.point(a.z, a.theta) }
        const kN = lipPt(mN, 0), kO = lipPt(mO, 0), cN = lipPt(mN, mN.lip.params.length - 1), cO = lipPt(mO, mO.lip.params.length - 1)
        say(`${st}:${p.id} | ${mO.zFront.toFixed(1)} -> ${mN.zFront.toFixed(1)} (${(mN.zFront - mO.zFront).toFixed(1)}) | ${top} | ${bot} | ${s0} | ${s1} | ${s2} | ${(kN[2] - kO[2]).toFixed(1)} ${(kN[1] - kO[1]).toFixed(1)} | ${(cN[2] - cO[2]).toFixed(1)} ${(cN[1] - cO[1]).toFixed(1)}`)
      } catch (e) { say(`${st}:${p.id} | failed: ${(e as Error).message.slice(0, 120)}`) }
    }
  }
  say('== end')
}, 3600000)
