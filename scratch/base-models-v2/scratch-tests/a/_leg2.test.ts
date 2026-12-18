import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { HeadModel } from '../src/model/headModel'
import { alignEyes, eyeOpeningClean, computeVision } from '../src/model/vision'
import { loadStyledPresets } from './presetLoader'

it('probe', () => {
  const out: string[] = []
  const variants: [string, string, Record<string, number>][] = [
    ['toony', 'ferret', {}], ['toony', 'ferret', { eyeSize: 1.15 }], ['toony', 'ferret', { eyeSize: 1.3 }], ['toony', 'ferret', { muzzleWidth: 1.25 }],
    ['toony', 'cat', { eyeSize: 1.2 }], ['toony', 'rabbit', { eyeSize: 1.2 }], ['toony', 'otter', { eyeSize: 1.2 }], ['realistic', 'ferret', { eyeSize: 1.3 }],
  ]
  for (const [style, id, scale] of variants) {
    const p = { ...loadStyledPresets(style as 'toony').find((x) => x.id === id)!.design.params }
    for (const k of Object.keys(scale)) (p as unknown as Record<string, number>)[k] *= scale[k]
    const a = alignEyes(p, 'face')
    const m = new HeadModel(a.params)
    const ycm = (m as unknown as { ycm: number }).ycm
    out.push(`${style} ${id} ${JSON.stringify(scale)} -> mode=${a.mode} moved=${a.moved} spacing=${a.spacing} reached=${a.reached} crowded=${a.crowded} muzzleVertical ${p.muzzleVertical} -> ${a.params.muzzleVertical} (model ycm ${ycm.toFixed(1)}) clean=${eyeOpeningClean(m)} vision=${computeVision(m).status}`)
  }
  writeFileSync(process.env.OUT!, out.join('\n') + '\n')
}, 600000)
