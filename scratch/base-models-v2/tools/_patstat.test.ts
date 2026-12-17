/**
 * Pattern regression stats for every base (scratch tool, never commit).
 *
 *   OUT=/abs/file.json [WHO=all|toony|realistic|style:id,...] [JAW=0|1|both] npx vitest run tests/_patstat.test.ts
 *
 * Per base: piece count, piece names, warnings, and the stretch of the pieces at the
 * front of the head (fur + foam), so two builds can be compared with patdiff.py.
 */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { buildPattern, DEFAULT_PATTERN_OPTIONS } from '../src/pattern/buildPattern'

it('patstat', () => {
  const who = process.env.WHO || 'all'
  const jawMode = process.env.JAW || '0'
  const out: Record<string, unknown> = {}
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const key = `${style}:${pr.id}`
      if (who !== 'all' && who !== style && !who.split(',').includes(key)) continue
      for (const jaw of jawMode === 'both' ? [false, true] : [jawMode === '1']) {
        const d = structuredClone(pr.design)
        d.features.movingJaw = jaw
        if (process.env.PARAMS) Object.assign(d.params, JSON.parse(process.env.PARAMS))
        let rec: Record<string, unknown>
        try {
          const r = buildPattern(d, DEFAULT_PATTERN_OPTIONS)
          const pieces = r.pieces.map((p) => ({
            name: p.name,
            group: p.group,
            area: Math.round(p.stats.area),
            mean: +p.stats.meanStretch.toFixed(3),
            max: +p.stats.maxStretch.toFixed(3),
          }))
          const worst = (g: string) => pieces.filter((p) => p.group === g).reduce((m, p) => Math.max(m, p.max), 0)
          const groups = [...new Set(pieces.map((p) => p.group))]
          rec = {
            pieces: pieces.length,
            ms: Math.round(r.millis),
            warnings: r.warnings,
            worstStretch: Object.fromEntries(groups.map((g) => [g, +worst(g).toFixed(3)])),
            list: pieces,
          }
        } catch (e) {
          rec = { error: (e as Error).message }
        }
        out[jaw ? `${key}+jaw` : key] = rec
      }
    }
  writeFileSync(process.env.OUT!, JSON.stringify(out, null, 1))
}, 1800000)
