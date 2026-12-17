import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { HeadModel } from '../src/model/headModel'
import { HeadModel as BaseModel } from './_baseHeadModel'

// Build time of the head model, new against the baseline copy, interleaved (best of N).
it('bench2', () => {
  const out: string[] = []
  const who = (process.env.WHO ?? 'toony:base,toony:cat,toony:ferret,toony:wolf,realistic:wolf,realistic:rabbit,realistic:bear,toony:dragon').split(',')
  let sumN = 0, sumB = 0
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`) && !who.includes('all')) continue
      const opts = { flatEyes: pr.design.features.eyeStyle === 'flat' }
      let n = Infinity, b = Infinity
      for (let k = 0; k < 7; k++) {
        let t0 = performance.now()
        new HeadModel(pr.design.params, undefined, opts)
        n = Math.min(n, performance.now() - t0)
        t0 = performance.now()
        new (BaseModel as any)(pr.design.params, undefined, opts)
        b = Math.min(b, performance.now() - t0)
      }
      sumN += n; sumB += b
      out.push(`${(style + ':' + pr.id).padEnd(18)} new ${n.toFixed(1)} base ${b.toFixed(1)} ratio ${(n / b).toFixed(2)}`)
    }
  out.push(`total new ${sumN.toFixed(0)} base ${sumB.toFixed(0)} ratio ${(sumN / sumB).toFixed(3)}`)
  writeFileSync(process.env.OUT!, out.join('\n'))
}, 300000)
