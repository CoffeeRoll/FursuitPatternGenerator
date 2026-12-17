import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'

it('dbg', () => {
  const out: string[] = []
  const who = (process.env.WHO ?? 'realistic:rabbit').split(',')
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`) && !who.includes('all')) continue
      const m = designHead(pr.design)
      const mm = m as unknown as Record<string, any>
      const n = mm.nosePad
      const pole = mm.hull(m.zFront, 0)
      out.push(`${style}:${pr.id} rTip ${mm.rTip.toFixed(1)} seat ${JSON.stringify(mm.seat)} lean ${mm.lean.toFixed(2)} yLean ${mm.yLean.toFixed(1)} zTip0 ${mm.zTip0.toFixed(1)} zFront ${m.zFront.toFixed(2)} zNose ${m.zNose.toFixed(2)}`)
      out.push(`  pad W ${n.W.toFixed(1)} H ${n.H.toFixed(1)} T ${n.T.toFixed(1)} tilt ${(Math.atan2(n.sin, n.cos) * 57.3).toFixed(1)} q (${n.qy.toFixed(1)}, ${n.qz.toFixed(1)}) off ${n.offset.toFixed(1)} deep ${n.deep.toFixed(1)} yLow ${n.yLow.toFixed(1)} wrap ${n.wrap.toFixed(2)} yFace ${n.yFace.toFixed(2)} yBridge ${n.yBridge.toFixed(2)} noseY ${m.noseY.toFixed(1)}`)
      out.push(`  pole (${pole.map((v: number) => v.toFixed(1))}) gauge@pole ${m.noseGauge(pole).toFixed(3)}`)
      const rim = m.noseRim
      const N = rim.length - 1
      const pts: string[] = []
      for (let i = 0; i <= N; i += 10) {
        const q = mm.hull(rim[i], (Math.PI * i) / N)
        pts.push(`${i}:(${q[0].toFixed(1)},${q[1].toFixed(1)},${q[2].toFixed(1)})`)
      }
      out.push('  rim ' + pts.join(' '))
      // centre-line profile of the bare snout near the tip
      const prof: string[] = []
      for (const th of [0, Math.PI]) for (let k = 0; k <= 12; k++) { const z = m.zFront - (k / 12) ** 2 * 30; const q = mm.hull(z, th); prof.push(`(${q[1].toFixed(1)},${q[2].toFixed(1)} g${m.noseGauge(q).toFixed(2)})`) }
      out.push('  profile ' + prof.join(' '))
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
