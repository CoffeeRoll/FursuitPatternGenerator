import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { loadStyledPresets } from './presetLoader'
import { HeadModel } from '../src/model/headModel'
import { sanitizeParams } from '../src/model/params'

// WHO=toony:dragon,realistic:bear PARAMS='{"muzzleSlope":-25}' OUT=/abs/file LIP=1
it('probe2', () => {
  const out: string[] = []
  const who = (process.env.WHO ?? 'toony:dragon').split(',')
  const extra = JSON.parse(process.env.PARAMS ?? '{}')
  for (const w of who) {
    const [style, id] = w.split(':') as ['toony' | 'realistic', string]
    const pr = loadStyledPresets(style).find((q) => q.id === id)!
    const params = sanitizeParams({ ...pr.design.params, ...extra })
    const m = new HeadModel(params) as unknown as Record<string, any>
    const n = m.nosePad
    const f = (v: number) => (typeof v === 'number' ? v.toFixed(2) : String(v))
    out.push(`== ${w} ${JSON.stringify(extra)}`)
    out.push(
      `zTip0 ${f(m.zTip0)} zTipF ${f(m.zTipF)} zFront ${f(m.zFront)} zNose ${f(m.zNose)} zCap ${f(m.zCap)} ycTip ${f(m.ycTip)} ycm ${f(m.ycm)} muzLen ${f(m.muzLen)} rTip ${f(m.rTip)} hm0 ${f(m.hm0)} wm0 ${f(m.wm0)} taper ${f(m.taper)}`,
    )
    out.push(`lean ${f(m.lean)} yLean ${f(m.yLean)} yStop ${f(m.yStop)} yRecede ${f(m.yRecede)} hhChin ${f(m.hhChin)} bow ${f(m.bow * 1000)}e-3 noseMid ${f(m.noseMid)}`)
    out.push(
      `pad W ${f(n.W)} H ${f(n.H)} T ${f(n.T)} tilt ${f((Math.atan2(n.sin, n.cos) * 180) / Math.PI)} qy ${f(n.qy)} qz ${f(n.qz)} offset ${f(n.offset)} deep ${f(n.deep)} yLow ${f(n.yLow)} wrap ${f(n.wrap)} yFace ${f(n.yFace)} yBridge ${f(n.yBridge)} rim ${f(n.rim)} seat ${JSON.stringify(m.seat)}`,
    )
    const pole0 = m.hull(m.zFront, 0)
    const poleP = m.hull(m.zFront, Math.PI)
    out.push(`pole hull θ0 ${pole0.map(f)} θπ ${poleP.map(f)} gauge ${f(m.noseGaugeAt(pole0[0], pole0[1], pole0[2], 1.5))}`)
    // centre-line profile of the hull and the final surface
    const prof: string[] = []
    for (let k = 0; k <= 16; k++) {
      const z = m.zFront - (k * k) / 8
      const a = m.hull(z, 0)
      const b = m.hull(z, Math.PI)
      const a2 = m.point(z, 0)
      const b2 = m.point(z, Math.PI)
      prof.push(
        `  dz ${f(m.zFront - z)}: top y ${f(a[1])} g ${f(m.noseGaugeAt(a[0], a[1], a[2], 1.5))} pt (${f(a2[1])}, ${f(a2[2])}) | bottom y ${f(b[1])} g ${f(m.noseGaugeAt(b[0], b[1], b[2], 1.5))} pt (${f(b2[1])}, ${f(b2[2])})`,
      )
    }
    out.push(...prof)
    out.push(`rim z: top ${f(m.noseRim[0])} side ${f(m.noseRim[60])} bottom ${f(m.noseRim[120])}`)
    if (process.env.LIP) {
      const L = m.lip
      out.push(`lip frontStart ${L.frontStart} lobe ${L.lobe} n ${L.params.length} zMC ${f(m.zMouthCorner)}`)
      for (let i = 0; i < L.params.length; i++) {
        const q = L.params[i]
        const pt = m.point(q.z, q.theta)
        out.push(`  ${i}: z ${f(q.z)} th ${f(q.theta)} -> (${pt.map(f)})`)
      }
      const S = m.lipShape
      if (S) out.push(JSON.stringify(S, (_k, v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v)))
    }
  }
  writeFileSync(process.env.OUT!, out.join('\n'))
})
