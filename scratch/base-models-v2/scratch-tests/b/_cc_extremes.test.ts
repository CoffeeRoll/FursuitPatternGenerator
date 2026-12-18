// Scratch probe (code review): combined slider extremes. Not part of the suite.
import { writeFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { HeadModel } from '../src/model/headModel'
import { headOptions } from '../src/model/designHead'
import type { Design } from '../src/model/design'
import { buildNose } from '../src/model/regions'
import { buildHeadMesh } from '../src/render/headGeometry'
import { loadStyledPresets } from './presetLoader'

const OUT = '/tmp/claude-0/s/720324897355/scratchpad/v2/out/b/critic_code'
type Style = 'toony' | 'realistic'
type V3 = [number, number, number]
type P = Partial<Design['params']>
const sets = { toony: loadStyledPresets('toony'), realistic: loadStyledPresets('realistic') }
const find = (style: Style, id: string): Design => structuredClone(sets[style].find((p) => p.id === id)!.design)
const r1 = (x: number) => Math.round(x * 10) / 10
const dist = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
interface Inner {
  hull(z: number, theta: number): V3
  noseLift(x: number, y: number, z: number, core: boolean): number
}

const combos: [string, P][] = [
  ['big nose', { noseHeight: 90, noseWidth: 120, noseProtrusion: 35 }],
  ['tiny nose', { noseHeight: 15, noseWidth: 20, noseProtrusion: 0 }],
  ['tall thin', { noseHeight: 90, noseWidth: 20 }],
  ['flat wide', { noseHeight: 15, noseWidth: 120 }],
  ['top tall', { nosePosition: 1, noseHeight: 90 }],
  ['front tall', { nosePosition: 0, noseHeight: 90 }],
  ['top thick', { nosePosition: 1, noseProtrusion: 35 }],
  ['no snout top', { muzzleLength: 0, nosePosition: 1 }],
  ['no snout big', { muzzleLength: 0, noseHeight: 90, noseWidth: 120 }],
  ['slope down top', { muzzleSlope: -25, nosePosition: 1 }],
  ['slope up top', { muzzleSlope: 25, nosePosition: 1 }],
  ['slope up front', { muzzleSlope: 25, nosePosition: 0 }],
  ['sharp tip top', { muzzleTipRound: 0, nosePosition: 1 }],
  ['round tip front', { muzzleTipRound: 1, nosePosition: 0 }],
  ['taper min', { muzzleTaper: 0.3 }],
  ['taper max wide', { muzzleTaper: 1.15, noseWidth: 120 }],
  ['low snout', { muzzleVertical: -110 }],
  ['high snout top', { muzzleVertical: 30, nosePosition: 1 }],
  ['puffy long lip', { lipPuff: 1, philtrumLength: 40, lipCurve: 30, lipWidth: 1.6 }],
  ['puffy no philtrum', { lipPuff: 1, philtrumLength: 0, lipCurve: 0, lipWidth: 0.5 }],
  ['round flat wide', { noseShape: 0, noseWidth: 120, noseHeight: 15 }],
  ['tri flat wide', { noseShape: 1, noseWidth: 120, noseHeight: 15 }],
  ['narrow snout wide nose', { muzzleWidth: 60, noseWidth: 120 }],
  ['low snout tall nose', { muzzleHeight: 50, noseHeight: 90 }],
  ['boxy wide', { muzzleBoxiness: 1, noseWidth: 120 }],
  ['small everything', { muzzleWidth: 60, muzzleHeight: 50, muzzleLength: 0, noseWidth: 120, noseHeight: 90, noseProtrusion: 35 }],
]

function check(m: HeadModel): string {
  const im = m as unknown as Inner
  const n = m.noseRim.length - 1
  const flags: string[] = []
  const finite = Array.from(m.noseRim).every((z) => Number.isFinite(z)) && m.lip.params.every((q) => Number.isFinite(q.z) && Number.isFinite(q.theta))
  if (!finite) flags.push('NOT-FINITE')
  const pole = m.point(m.zFront, 0)
  let poleMin = Infinity
  let rimGaugeMin = Infinity
  let rimGaugeMax = -Infinity
  let insideMax = -Infinity
  for (let i = 0; i <= n; i++) {
    const th = (Math.PI * i) / n
    poleMin = Math.min(poleMin, dist(m.point(m.noseRim[i], th), pole))
    const g = m.noseGauge(im.hull(m.noseRim[i], th))
    rimGaugeMin = Math.min(rimGaugeMin, g)
    rimGaugeMax = Math.max(rimGaugeMax, g)
    for (const t of [0.25, 0.5, 0.75]) insideMax = Math.max(insideMax, m.noseGauge(im.hull(m.noseRim[i] + t * (m.zFront - m.noseRim[i]), th)))
  }
  // Nose lift anywhere outside the painted cap.
  let liftOut = 0
  for (let i = 0; i <= 160; i++) {
    const s = i / 160
    const z = m.zFront - s * s * (m.zFront - m.zBack) * 0.7
    for (let j = 0; j <= n; j++) {
      if (z >= m.noseRim[j] - 1) continue
      const q = im.hull(z, (Math.PI * j) / n)
      liftOut = Math.max(liftOut, Math.abs(im.noseLift(q[0], q[1], q[2], false)), Math.abs(im.noseLift(q[0], q[1], q[2], true)))
    }
  }
  // The mesh: is the nose in front, are all positions finite?
  const mesh = buildHeadMesh(m)
  let front = -Infinity
  let other = -Infinity
  let bad = 0
  for (let i = 0; i < mesh.positions.length; i += 3) {
    const q: V3 = [mesh.positions[i], mesh.positions[i + 1], mesh.positions[i + 2]]
    if (!Number.isFinite(q[0] + q[1] + q[2])) {
      bad++
      continue
    }
    if (q[2] < m.zNose - 100) continue
    if (m.noseGauge(q) < 1) front = Math.max(front, q[2])
    else other = Math.max(other, q[2])
  }
  if (bad) flags.push(`NAN-MESH ${bad}`)
  // Lip line: closest approach of parts of the line that are not neighbours.
  const line = m.lip.params.map((q) => m.point(q.z, q.theta))
  let selfMin = Infinity
  for (let i = 0; i < line.length; i++) for (let j = i + 4; j < line.length; j++) selfMin = Math.min(selfMin, dist(line[i], line[j]))
  let stepMax = 0
  for (let i = 1; i < line.length; i++) stepMax = Math.max(stepMax, dist(line[i], line[i - 1]))
  const ring = buildNose(m)[0][0]
  let vMin = Infinity
  for (let i = 2; i < ring.length - 1; i++) vMin = Math.min(vMin, ring[i][1])
  const f = m.noseFrame
  if (poleMin < 4) flags.push('POLE<4')
  if (rimGaugeMin < 0.9) flags.push('RIM-INSIDE-PAD')
  if (insideMax > 1.001) flags.push('CAP-NOT-NOSE')
  if (liftOut > 0.05) flags.push('LIFT-OUTSIDE')
  if (front - other < 1) flags.push('LEAD<1')
  if (selfMin < 0.5) flags.push('LIP-TOUCH')
  if (m.lip.params.length < 72) flags.push(`LIP-DROPPED ${72 - m.lip.params.length}`)
  if (m.zStop > m.noseRim[0] - 12) flags.push('STOP-AT-NOSE')
  return `pole ${r1(poleMin)} rimG ${r1(rimGaugeMin)}..${r1(rimGaugeMax)} in ${r1(insideMax)} liftOut ${r1(liftOut)} lead ${r1(front - other)} lip n ${m.lip.params.length} self ${r1(selfMin)} step ${r1(stepMax)} vMin ${vMin.toExponential(1)} W/H/T ${r1(f.halfWidth)}/${r1(f.halfHeight)}/${r1(f.thickness)} tilt ${r1((f.tilt * 180) / Math.PI)} stop ${r1(m.zStop)} rimTop ${r1(m.noseRim[0])} ${flags.length ? 'FLAGS ' + flags.join(',') : 'ok'}`
}

it('combined extremes', { timeout: 900000 }, () => {
  const lines: string[] = []
  const bases: [Style, string][] = [['toony', 'cat'], ['toony', 'rabbit'], ['realistic', 'wolf'], ['toony', 'ferret'], ['realistic', 'dragon'], ['toony', 'otter'], ['realistic', 'fox'], ['toony', 'bear']]
  for (const [style, id] of bases) {
    const d = find(style, id)
    const opts = headOptions(d)
    for (const [name, over] of [['default', {}] as [string, P], ...combos]) {
      let cell: string
      try {
        cell = check(new HeadModel({ ...d.params, ...over }, undefined, opts))
      } catch (e) {
        cell = `THROW ${(e as Error).message}`
      }
      lines.push(`${style}:${id} [${name}] ${cell}`)
    }
  }
  writeFileSync(`${OUT}/extremes.txt`, lines.join('\n') + '\n')
  expect(lines.length).toBeGreaterThan(10)
})
