import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { designHead } from '../src/model/designHead'
import { buildHeadMesh } from '../src/render/headGeometry'

it('dbg2', () => {
  const out: string[] = []
  const who = (process.env.WHO ?? 'toony:cat').split(',')
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) {
      if (!who.includes(`${style}:${pr.id}`) && !who.includes('all')) continue
      const m = designHead(pr.design)
      const mm = m as unknown as Record<string, any>
      const mesh = buildHeadMesh(m)
      const n = mesh.positions.length / 3
      let best = -1, bz = -Infinity, nz = -Infinity
      for (let i = 0; i < n; i++) {
        const u = (mesh.uvs[i * 2] * 2 - 1) * Math.PI, v = mesh.uvs[i * 2 + 1]
        const z = m.zOfV(v)
        const h = mm.hull(z, u)
        const g = m.noseGauge(h)
        const pz = mesh.positions[i * 3 + 2]
        if (g < 1) { nz = Math.max(nz, pz); continue }
        if (pz > bz) { bz = pz; best = i }
      }
      const u = (mesh.uvs[best * 2] * 2 - 1) * Math.PI, v = mesh.uvs[best * 2 + 1]
      const z = m.zOfV(v)
      const h = mm.hull(z, u)
      out.push(`${style}:${pr.id} zFront ${m.zFront.toFixed(2)} zNose ${m.zNose.toFixed(2)} meshNoseZ ${nz.toFixed(2)} frontmost non-nose z ${bz.toFixed(2)} at pos (${[0, 1, 2].map((k) => mesh.positions[best * 3 + k].toFixed(1))}) hull (${h.map((x: number) => x.toFixed(1))}) gauge ${m.noseGauge(h).toFixed(2)} bump ${mm.bumpAt(h[0], h[1], h[2]).toFixed(2)} lip ${mm.lipDisp(h).toFixed(2)} L.amp ${mm.lipShape?.amp.toFixed(2)} zCap ${mm.lipShape?.zCap.toFixed(2)} T ${mm.nosePad.T.toFixed(1)} whisk ${pr.design.params.whiskerPads} puff ${pr.design.params.lipPuff} prot ${pr.design.params.noseProtrusion}`)
    }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
