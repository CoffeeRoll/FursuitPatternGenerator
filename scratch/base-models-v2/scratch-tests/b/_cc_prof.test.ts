// Scratch probe (code review): CPU profile of rebuilding the model from its tables. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { Session } from 'node:inspector'
import { expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { headOptions } from '../src/model/designHead'
import type { Design } from '../src/model/design'
import { loadStyledPresets } from './presetLoader'
import { HeadModel as BaseModel } from '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code/base_src/client/src/model/headModel'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
const design: Design = structuredClone(loadStyledPresets('toony').find((p) => p.id === 'ferret')!.design)

interface Node {
  id: number
  callFrame: { functionName: string; lineNumber: number; url: string }
  children?: number[]
}
interface Profile {
  nodes: Node[]
  samples: number[]
  timeDeltas: number[]
}

function profile(run: () => void): Promise<Profile> {
  const session = new Session()
  session.connect()
  return new Promise((resolve, reject) => {
    session.post('Profiler.enable', () => {
      session.post('Profiler.setSamplingInterval', { interval: 100 }, () => {
        session.post('Profiler.start', () => {
          run()
          session.post('Profiler.stop', (err, res) => {
            session.disconnect()
            if (err) reject(err)
            else resolve(res.profile as unknown as Profile)
          })
        })
      })
    })
  })
}

function summarize(p: Profile, runs: number): string[] {
  const byId = new Map<number, Node>()
  for (const n of p.nodes) byId.set(n.id, n)
  const parent = new Map<number, number>()
  for (const n of p.nodes) for (const c of n.children ?? []) parent.set(c, n.id)
  const self = new Map<string, number>()
  const total = new Map<string, number>()
  const name = (n: Node) => `${n.callFrame.functionName || '(anon)'}:${n.callFrame.lineNumber + 1}`
  for (let i = 0; i < p.samples.length; i++) {
    const dt = p.timeDeltas[i] / 1000 / runs
    let id: number | undefined = p.samples[i]
    const leaf = byId.get(id)!
    self.set(name(leaf), (self.get(name(leaf)) ?? 0) + dt)
    const seen = new Set<string>()
    while (id !== undefined) {
      const key = name(byId.get(id)!)
      if (!seen.has(key)) {
        seen.add(key)
        total.set(key, (total.get(key) ?? 0) + dt)
      }
      id = parent.get(id)
    }
  }
  const top = (m: Map<string, number>, k: number) =>
    [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, k).map(([key, ms]) => `  ${ms.toFixed(2)} ms  ${key}`)
  return ['-- inclusive (per rebuild)', ...top(total, 34), '-- self (per rebuild)', ...top(self, 16)]
}

it('profile: rebuild from tables, new and start', { timeout: 600000 }, async () => {
  const opts = headOptions(design)
  const RUNS = 40
  const m = new HeadModel(design.params, undefined, opts)
  const tables = m.tables
  for (let i = 0; i < 5; i++) new HeadModel(design.params, tables, opts)
  const pn = await profile(() => {
    for (let i = 0; i < RUNS; i++) new HeadModel(design.params, tables, opts)
  })
  const b = new BaseModel(design.params, undefined, opts)
  const bt = b.tables
  for (let i = 0; i < 5; i++) new BaseModel(design.params, bt, opts)
  const pb = await profile(() => {
    for (let i = 0; i < RUNS; i++) new BaseModel(design.params, bt, opts)
  })
  writeFileSync(`${OUT}/prof_tables.txt`, ['== NEW (toony ferret)', ...summarize(pn, RUNS), '== START', ...summarize(pb, RUNS)].join('\n') + '\n')
  expect(pn.samples.length).toBeGreaterThan(10)
})
