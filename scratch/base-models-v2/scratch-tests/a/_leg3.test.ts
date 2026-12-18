/**
 * Leg 3 probe (scratch, never commit): unsplit stretch of the pieces around the muzzle.
 *   OUT=file WHO=toony:wolf,realistic:ferret LIST='[{},{"lipPuff":0}]' [SPLIT=1] npx vitest run tests/_leg3.test.ts
 */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { buildPattern, DEFAULT_PATTERN_OPTIONS } from '../src/pattern/buildPattern'
import { HeadModel } from '../src/model/headModel'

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
        const ov = { ...over } as Record<string, unknown>
        ;(globalThis as unknown as { __LIPX?: unknown }).__LIPX = ov.__x
        delete ov.__x
        Object.assign(d.params, ov)
        try {
          const r = buildPattern(d, { ...DEFAULT_PATTERN_OPTIONS, autoSplit: split ? DEFAULT_PATTERN_OPTIONS.autoSplit : 0 })
          const ps = r.pieces.filter((p) => p.group === 'foam' && (/Muzzle|Lower jaw|Chin/.test(p.name) || p.stats.maxStretch > 0.1))
          const txt = ps.map((p) => `${p.group === 'fur' ? 'FUR' : p.group}:${p.name.replace('Muzzle ', 'M.')} ${Math.round(p.stats.area)} ${p.stats.maxStretch.toFixed(3)}`).join(' | ')
          const sp = r.warnings.filter((w) => /split/.test(w)).map((w) => w.split(' ')[0]).join('+')
          const L = (new HeadModel(d.params) as unknown as { lipShape: { amp: number; rFront: number; rSide: number; tuck: number } | null }).lipShape
          lines.push(`${key} ${JSON.stringify(over)} ms=${Math.round(r.millis)} splits=${sp || 0} amp=${L ? L.amp.toFixed(2) : 0} rFront=${L ? L.rFront.toFixed(1) : 0} rSide=${L ? L.rSide.toFixed(1) : 0}\n    ${txt}`)
        } catch (e) {
          lines.push(`${key} ${JSON.stringify(over)} ERROR ${(e as Error).message}`)
        }
      }
    }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 1800000)
