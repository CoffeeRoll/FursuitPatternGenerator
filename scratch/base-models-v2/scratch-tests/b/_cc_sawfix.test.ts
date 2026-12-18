// Scratch probe (code review): nose height against its slider with the fit found by bisection. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { designHead, headOptions } from '../src/model/designHead'
import { HeadModel as FixedHead } from './_cc_headModel_fix2'
import { loadStyledPresets } from './presetLoader'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'

it('nose height against its slider', { timeout: 900000 }, () => {
  const lines: string[] = ['A. built half-height by noseHeight slider (15..90 in steps of 3): as is | fixed; drops = steps where the built height falls by more than 0.05 mm']
  for (const [style, id] of [['toony', 'cat'], ['realistic', 'wolf'], ['toony', 'rabbit'], ['toony', 'ferret'], ['realistic', 'fox']] as const) {
    const design = structuredClone(loadStyledPresets(style).find((p) => p.id === id)!.design)
    const asIs: number[] = []
    const fixed: number[] = []
    for (let h = 15; h <= 90; h += 3) {
      design.params.noseHeight = h
      asIs.push(designHead(design).noseFrame.halfHeight)
      fixed.push(new FixedHead(design.params, undefined, headOptions(design)).noseFrame.halfHeight)
    }
    const drops = (a: number[]) => a.filter((v, i) => i > 0 && v < a[i - 1] - 0.05).length
    const worst = (a: number[]) => Math.max(0, ...a.map((v, i) => (i > 0 ? a[i - 1] - v : 0)))
    lines.push(`${style}:${id}`)
    lines.push(`  as is: drops ${drops(asIs)}, largest ${worst(asIs).toFixed(2)} mm, max built ${Math.max(...asIs).toFixed(2)}, at 90: ${asIs[asIs.length - 1].toFixed(2)} | ${asIs.map((v) => v.toFixed(1)).join(' ')}`)
    lines.push(`  fixed: drops ${drops(fixed)}, largest ${worst(fixed).toFixed(2)} mm, max built ${Math.max(...fixed).toFixed(2)}, at 90: ${fixed[fixed.length - 1].toFixed(2)} | ${fixed.map((v) => v.toFixed(1)).join(' ')}`)
  }
  lines.push('B. defaults on all bases: largest difference of the built half-height and of zNose, fixed against as is')
  let dH = 0
  let dZ = 0
  for (const style of ['toony', 'realistic'] as const) {
    for (const p of loadStyledPresets(style)) {
      const a = designHead(p.design)
      const f = new FixedHead(p.design.params, undefined, headOptions(p.design))
      dH = Math.max(dH, Math.abs(a.noseFrame.halfHeight - f.noseFrame.halfHeight))
      dZ = Math.max(dZ, Math.abs(a.zNose - f.zNose))
    }
  }
  lines.push(`  half-height ${dH.toFixed(4)} mm, zNose ${dZ.toFixed(4)} mm`)
  lines.push('C. build time, noseHeight 90 (capped), interleaved, min of 7: as is | fixed (ms)')
  for (const [style, id] of [['toony', 'cat'], ['realistic', 'wolf']] as const) {
    const design = structuredClone(loadStyledPresets(style).find((p) => p.id === id)!.design)
    design.params.noseHeight = 90
    let a = Infinity
    let f = Infinity
    for (let i = 0; i < 7; i++) {
      let t = performance.now()
      designHead(design)
      a = Math.min(a, performance.now() - t)
      t = performance.now()
      new FixedHead(design.params, undefined, headOptions(design))
      f = Math.min(f, performance.now() - t)
    }
    lines.push(`  ${style}:${id} ${a.toFixed(1)} | ${f.toFixed(1)}`)
  }
  writeFileSync(`${OUT}/sawfix.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBeGreaterThan(10)
})
