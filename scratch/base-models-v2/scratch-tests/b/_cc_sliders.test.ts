// Scratch probe (code review): how the nose answers its sliders. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { designHead } from '../src/model/designHead'
import type { Design } from '../src/model/design'
import { PARAM_DEF_MAP, sanitizeParams, type ParamKey } from '../src/model/params'
import { loadStyledPresets } from './presetLoader'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
type Style = 'toony' | 'realistic'
const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const find = (style: Style, id: string): Design => structuredClone(sets[style].find((p) => p.id === id)!.design)
const r2 = (x: number) => Math.round(x * 100) / 100

it('defaults: asked against built nose size on all bases', () => {
  const lines: string[] = ['base asked(W,H,T) built(W,H,T) tiltDeg shape pos']
  for (const style of ['toony', 'realistic'] as const) {
    for (const { id } of sets[style]) {
      const d = find(style, id)
      const m = designHead(d)
      const f = m.noseFrame
      const p = d.params
      lines.push(
        `${style}:${id} asked ${r2(p.noseWidth / 2)} ${r2(p.noseHeight / 2)} ${r2(1.5 + 0.6 * p.noseProtrusion)} built ${r2(f.halfWidth)} ${r2(f.halfHeight)} ${r2(f.thickness)} tilt ${r2((f.tilt * 180) / Math.PI)} shape ${r2(p.noseShape)} pos ${r2(p.nosePosition)}`,
      )
    }
  }
  writeFileSync(`${OUT}/defaults.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(25)
})

it('sweeps: built size along each nose slider', { timeout: 600000 }, () => {
  const lines: string[] = []
  const bases: [Style, string][] = [['toony', 'cat'], ['toony', 'rabbit'], ['realistic', 'wolf'], ['toony', 'ferret']]
  const sweeps: [ParamKey, number][] = [['noseHeight', 3], ['noseWidth', 5], ['noseProtrusion', 5], ['muzzleLength', 0]]
  for (const [style, id] of bases) {
    for (const [key, step0] of sweeps) {
      const def = PARAM_DEF_MAP[key]
      const step = step0 > 0 ? step0 : (def.max - def.min) / 12
      const row: string[] = []
      for (let x = def.min; x <= def.max + 1e-9; x += step) {
        const d = find(style, id)
        d.params[key] = x
        let cell: string
        try {
          const f = designHead(d).noseFrame
          cell = `${r2(x)}:${r2(f.halfWidth)}/${r2(f.halfHeight)}/${r2(f.thickness)}/${r2((f.tilt * 180) / Math.PI)}`
        } catch (e) {
          cell = `${r2(x)}:THROW ${(e as Error).message}`
        }
        row.push(cell)
      }
      lines.push(`${style}:${id} ${key} (value:W/H/T/tilt)  ${row.join('  ')}`)
    }
  }
  writeFileSync(`${OUT}/sweeps.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBe(16)
})

it('an old design (no nosePosition) loads with the default', () => {
  const old = find('toony', 'wolf').params as unknown as Record<string, unknown>
  delete old.nosePosition
  const p = sanitizeParams(old)
  const lines = [`nosePosition after sanitize: ${p.nosePosition}`]
  let changed = 0
  for (const k of Object.keys(old)) if (old[k] !== (p as unknown as Record<string, unknown>)[k]) changed++
  lines.push(`other keys changed by sanitize: ${changed}`)
  writeFileSync(`${OUT}/compat.txt`, lines.join('\n') + '\n')
  expect(p.nosePosition).toBe(0.5)
})
