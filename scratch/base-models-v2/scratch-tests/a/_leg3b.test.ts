/** Leg 3 calibration probe for the new nose / lip tests (scratch, never commit). */
import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { HeadModel } from '../src/model/headModel'
import { toonify } from '../src/model/baseStyle'
import { loadStyledPresets } from './presetLoader'

function seen(m: HeadModel): [number, number][] {
  const { origin, up } = m.noseFrame
  return m.noseOutline.map((q) => {
    const p = m.point(q.z, q.theta)
    return [p[0], (p[1] - origin[1]) * up[1] + (p[2] - origin[2]) * up[2]]
  })
}
function widthAt(o: [number, number][], b: number): number {
  let a = 0
  for (let i = 1; i < o.length; i++) {
    const [a0, b0] = o[i - 1]
    const [a1, b1] = o[i]
    if ((b0 - b) * (b1 - b) <= 0 && b0 !== b1) a = Math.max(a, a0 + ((a1 - a0) * (b - b0)) / (b1 - b0))
  }
  return 2 * a
}
function stats(m: HeadModel) {
  const o = seen(m)
  const bs = o.map((q) => q[1])
  const lo = Math.min(...bs)
  const hi = Math.max(...bs)
  const tri = 1 - widthAt(o, lo + 0.25 * (hi - lo)) / widthAt(o, lo + 0.75 * (hi - lo))
  let turn = 0
  let left = 0
  for (let i = 2; i < o.length; i++) {
    const d0 = [o[i - 1][0] - o[i - 2][0], o[i - 1][1] - o[i - 2][1]]
    const d1 = [o[i][0] - o[i - 1][0], o[i][1] - o[i - 1][1]]
    const l = Math.hypot(d0[0], d0[1]) * Math.hypot(d1[0], d1[1])
    if (l < 1e-9) continue
    const s = (d0[0] * d1[1] - d0[1] * d1[0]) / l
    const c = (d0[0] * d1[0] + d0[1] * d1[1]) / l
    const ang = (Math.atan2(s, c) * 180) / Math.PI
    turn = Math.max(turn, Math.abs(ang))
    left = Math.max(left, ang)
  }
  const { origin, up, normal, halfWidth, halfHeight } = m.noseFrame
  const pole = m.point(m.zFront, 0)
  const bp = (pole[1] - origin[1]) * up[1] + (pole[2] - origin[2]) * up[2]
  const zs = m.noseOutline.map((q) => m.point(q.z, q.theta)[2])
  let mono = true
  for (let i = 1; i < m.noseOutline.length; i++) if (m.noseOutline[i].theta < m.noseOutline[i - 1].theta - 1e-9) mono = false
  const vmin = Math.min(...m.noseOutline.map((q) => m.vOfZ(q.z)))
  const lp = m.lip.params.map((q) => m.point(q.z, q.theta))
  let lturn = 0
  for (let i = 2; i < lp.length; i++) {
    const d0 = [lp[i - 1][0] - lp[i - 2][0], lp[i - 1][1] - lp[i - 2][1], lp[i - 1][2] - lp[i - 2][2]]
    const d1 = [lp[i][0] - lp[i - 1][0], lp[i][1] - lp[i - 1][1], lp[i][2] - lp[i - 1][2]]
    const l = Math.hypot(...d0) * Math.hypot(...d1)
    if (l < 1e-9) continue
    lturn = Math.max(lturn, (Math.acos(Math.max(-1, Math.min(1, (d0[0] * d1[0] + d0[1] * d1[1] + d0[2] * d1[2]) / l))) * 180) / Math.PI)
  }
  const fs = m.lip.frontStart
  let xmono = 0
  for (let i = fs + 1; i < lp.length; i++) xmono = Math.max(xmono, lp[i][0] - lp[i - 1][0])
  let zmono = 0
  for (let i = 1; i <= fs; i++) zmono = Math.max(zmono, lp[i - 1][2] - lp[i][2])
  return `n=${o.length} tri=${tri.toFixed(3)} tilt=${((Math.atan2(normal[1], normal[2]) * 180) / Math.PI).toFixed(1)} turn=${turn.toFixed(1)} left=${left.toFixed(1)} a0=${o[0][0].toFixed(2)} aN=${o[o.length - 1][0].toFixed(2)} hW=${halfWidth.toFixed(1)} hH=${halfHeight.toFixed(1)} seenH=${(hi - lo).toFixed(1)} poleLo=${(bp - lo).toFixed(1)} poleHi=${(hi - bp).toFixed(1)} depthZ=${(Math.max(...zs) - Math.min(...zs)).toFixed(1)} thMono=${mono} vmin=${vmin.toFixed(4)} | lip turn=${lturn.toFixed(1)} xback=${xmono.toFixed(2)} zback=${zmono.toFixed(2)} xEnd=${lp[lp.length - 1][0].toFixed(3)}`
}

it('cal', () => {
  const lines: string[] = []
  for (const style of ['toony', 'realistic'] as const)
    for (const pr of loadStyledPresets(style)) lines.push(`${style}:${pr.id} nW=${pr.design.params.noseWidth} nH=${pr.design.params.noseHeight} lc=${pr.design.params.lipCurve} ${stats(new HeadModel(pr.design.params))}`)
  const ex: Record<string, number>[] = [{ noseShape: 0 }, { noseShape: 1 }, { noseWidth: 20 }, { noseWidth: 120 }, { noseHeight: 15 }, { noseHeight: 90 }, { noseProtrusion: 0 }, { noseProtrusion: 35 }, { noseTilt: 0 }, { noseTilt: 60 }, { noseWidth: 120, noseHeight: 90 }]
  for (const [style, id] of [['toony', 'wolf'], ['toony', 'rabbit'], ['toony', 'cat'], ['realistic', 'dragon'], ['realistic', 'ferret']] as const) {
    const d = loadStyledPresets(style).find((p) => p.id === id)!.design
    for (const o of ex) lines.push(`${style}:${id} ${JSON.stringify(o)} ${stats(new HeadModel({ ...d.params, ...o }))}`)
  }
  for (const pr of loadStyledPresets('realistic')) {
    const t = toonify(pr.design.params)
    lines.push(`toonify ${pr.id}: lipCurve ${pr.design.params.lipCurve} -> ${t.lipCurve.toFixed(3)} noseWidth ${pr.design.params.noseWidth} -> ${t.noseWidth.toFixed(2)} expect ${(pr.design.params.lipCurve * Math.max(1, t.noseWidth / 40)).toFixed(3)}`)
  }
  writeFileSync(process.env.OUT!, lines.join('\n') + '\n')
}, 600000)
