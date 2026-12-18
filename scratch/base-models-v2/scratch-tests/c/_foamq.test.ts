import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { buildPattern } from '../src/pattern/buildPattern'
import { loadStyledPresets } from './presetLoader'

// Throwaway lister: every foam piece (worst stretch) and the foam warnings, per base, quality and auto-split setting, one JSON object per line.
it('foam pieces', () => {
  const ids = ['base', 'bear', 'cat', 'deer', 'dragon', 'ferret', 'fox', 'husky', 'otter', 'rabbit', 'raccoon', 'wolf']
  const who = process.env.WHO === 'all' ? ['toony', 'realistic'].flatMap((s) => ids.map((i) => `${s}:${i}`)) : (process.env.WHO ?? 'realistic:raccoon').split(',')
  const quals = (process.env.QUALS ?? 'draft,normal').split(',') as ('draft' | 'normal' | 'fine')[]
  const splits = (process.env.SPLITS ?? '0.12').split(',').map(Number)
  const lines: string[] = []
  for (const w of who) {
    const [style, id] = w.split(':')
    const preset = loadStyledPresets(style as 'toony' | 'realistic').find((p) => p.id === id)!
    for (const quality of quals) {
      for (const autoSplit of splits) {
        const t0 = performance.now()
        let rec: Record<string, unknown>
        try {
          const result = buildPattern(structuredClone(preset.design), { seamAllowance: 6.35, quality, autoSplit })
          const foam = result.pieces.filter((p) => p.group === 'foam')
          rec = { ms: Math.round(performance.now() - t0), worst: Math.max(...foam.map((p) => p.stats.maxStretch)), pieces: foam.map((p) => [p.name, +p.stats.maxStretch.toFixed(4)]), warnings: result.warnings.filter((x) => x.includes('(foam)')) }
        } catch (err) {
          rec = { error: String(err) }
        }
        lines.push(JSON.stringify({ base: `${style} ${id}`, quality, autoSplit, ...rec }))
      }
    }
  }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 1800000)
