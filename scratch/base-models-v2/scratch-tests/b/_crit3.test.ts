// Critic scratch: which slider combinations throw while building the head or its regions (all 24 bases).
//   OUT=/abs/file.json COMBOS=/abs/combos.json npx vitest run tests/_crit3.test.ts
import { it } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildHeadMesh } from '../src/render/headGeometry'

it('throws', () => {
  const combos = JSON.parse(readFileSync(process.env.COMBOS!, 'utf8')) as Record<string, number>[]
  const out: { base: string; combo: string; stage: string; msg: string }[] = []
  let n = 0
  for (const style of ['toony', 'realistic'] as const) for (const pr of loadStyledPresets(style)) for (const c of combos) {
    const design = structuredClone(pr.design)
    Object.assign(design.params as unknown as Record<string, number>, c)
    n++
    let stage = 'head'
    try {
      const model = designHead(design)
      stage = 'regions'
      const regions = buildRegions(model, design)
      stage = 'mesh'
      const mesh = buildHeadMesh(model)
      const pos = (mesh as unknown as { positions?: Float32Array; pos?: Float32Array }).positions ?? (mesh as unknown as { pos?: Float32Array }).pos
      if (pos) for (let i = 0; i < pos.length; i++) if (!Number.isFinite(pos[i])) { out.push({ base: `${style}:${pr.id}`, combo: JSON.stringify(c), stage: 'mesh', msg: 'non-finite vertex' }); break }
      if (regions.nose.length !== 1 || regions.nose[0].length !== 1) out.push({ base: `${style}:${pr.id}`, combo: JSON.stringify(c), stage: 'nose', msg: `nose polys ${regions.nose.length} rings ${regions.nose.map((p) => p.length).join(',')}` })
    } catch (e) {
      out.push({ base: `${style}:${pr.id}`, combo: JSON.stringify(c), stage, msg: (e as Error).message.slice(0, 160) })
    }
  }
  writeFileSync(process.env.OUT!, JSON.stringify({ builds: n, problems: out }, null, 1))
}, 3000000)
