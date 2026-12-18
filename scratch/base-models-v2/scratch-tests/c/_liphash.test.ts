import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { designHead } from '../src/model/designHead'
import { loadStyledPresets } from './presetLoader'

// Throwaway: one line per base with the traced lip line, to compare two versions of the code.
it('lip hash', () => {
  const out: string[] = []
  const sets: Record<string, number>[] = JSON.parse(process.env.PARAMSETS ?? '[{}]')
  for (const style of ['toony', 'realistic'] as const) {
    for (const p of loadStyledPresets(style)) {
      for (const set of sets) {
        const design = structuredClone(p.design)
        Object.assign(design.params, set)
        const model = designHead(design)
        const lip = model.lip
        let s = 0
        for (const q of lip.params) s += q.z * 1.37 + q.theta * 91.3
        const pts = [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 50, 60, 71].map((i) => `${lip.params[i].z.toFixed(3)}/${lip.params[i].theta.toFixed(4)}`)
        out.push(`${style}:${p.id} ${JSON.stringify(set)} fs=${lip.frontStart} lobe=${lip.lobe} sum=${s.toFixed(4)} ${pts.join(' ')}`)
      }
    }
  }
  writeFileSync(process.env.OUT!, out.join('\n') + '\n')
}, 600000)
