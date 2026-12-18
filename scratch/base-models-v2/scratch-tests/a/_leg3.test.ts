/**
 * Leg 3 probe (scratch, never commit): unsplit stretch of the pieces around the muzzle.
 *   OUT=file WHO=toony:wolf,realistic:ferret LIST='[{},{"lipPuff":0}]' [SPLIT=1] npx vitest run tests/_leg3.test.ts
 */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { buildPattern, DEFAULT_PATTERN_OPTIONS } from '../src/pattern/buildPattern'

it('leg3', () => {
  const who = (process.env.WHO || 'toony:wolf').split(',')
  const list = JSON.parse(process.env.LIST || '[{}]') as Record<string, number>[]
  const split = process.env.SPLIT === '1'
  const lines: string[] = []
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      const key = `${style}:${pr.id}`
      if (!who.includes(key) && !who.includes(style) && !who.includes('all')) continue
      for (const over of list) {
        const d = structuredClone(pr.design)
        Object.assign(d.params, over)
        try {
          const r = buildPattern(d, { ...DEFAULT_PATTERN_OPTIONS, autoSplit: split ? DEFAULT_PATTERN_OPTIONS.autoSplit : 0 })
          const ps = r.pieces.filter((p) => /Muzzle|Chin|Lip|Cheek/.test(p.name) || p.stats.maxStretch > 0.1)
          const txt = ps.map((p) => `${p.group[0]}:${p.name.replace('Muzzle ', 'M.')} ${Math.round(p.stats.area)} ${p.stats.maxStretch.toFixed(3)}`).join(' | ')
          const sp = r.warnings.filter((w) => /split/.test(w)).map((w) => w.split(' ')[0]).join('+')
          lines.push(`${key} ${JSON.stringify(over)} pieces=${r.pieces.length} splits=${sp || 0}\n    ${txt}`)
        } catch (e) {
          lines.push(`${key} ${JSON.stringify(over)} ERROR ${(e as Error).message}`)
        }
      }
    }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 1800000)
