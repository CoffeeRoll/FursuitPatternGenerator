import { describe, expect, it } from 'vitest'
import { loadStyledPresets } from './presetLoader'
import { designHead, headOptions } from '../src/model/designHead'
import type { HeadModel, HeadOptions, SurfaceParam } from '../src/model/headModel'
import { type Field, TableSurface } from '../src/model/tableSurface'
import { defaultParams } from '../src/model/params'
import type { Vec3 } from '../src/geometry/vec'
import { lerp } from '../src/geometry/vec'

/**
 * The generic table surface is a copy of the classic head's table code. Fed the classic head's
 * own tables (or ray-marching them from the classic field with classic's start values),
 * displacement and shape landmarks, it must give the same numbers.
 */
class Mirror extends TableSurface {
  readonly base = 'mirror'
  private readonly m: HeadModel
  private lipOn = false

  constructor(m: HeadModel, opts: HeadOptions, march = false) {
    super(m.p, opts)
    this.m = m
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mm = m as any
    this.A = m.A
    this.B = m.B
    this.C = m.C
    this.zFace = m.zFace
    const p = m.p
    if (march) this.marchTables(mm.zTip0 + p.noseProtrusion + 80, -m.C - 80, mm.noseY, m.B + Math.max(0, p.jawDrop) + 160)
    else this.useTables(m.tables)
    // Classic builds its arc length, eye frame, ear, stop and mouth corner before its lip pads exist.
    this.buildArcLength()
    this.placeCheek(lerp(m.zFace - 0.6 * m.C, m.zFace + 0.05 * m.C, p.cheekForward), p.cheekHeight)
    // Classic's cheek point is the centre of its cheek bulge, not the surface point placeCheek
    // gives (see HeadBase.cheekCenter): take classic's, as a base takes its own.
    this.cheekCenter = m.cheekCenter
    this.placeEyes()
    this.placeEar()
    this.placeMouth(mm.zTip0 - 0.45 * mm.muzLen)
    this.lipOn = true
    this.lip = m.lip
  }

  field(x: number, y: number, z: number): number {
    return this.m.field(x, y, z)
  }

  protected displace(b: Vec3): number {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mm = this.m as any
    return mm.bumpAt(b[0], b[1], b[2]) + (this.lipOn ? mm.lipDisp(b) : 0)
  }

  noseOutline(): [number, number][] {
    const p = this.p
    return this.noseOutlineAround(this.m.noseY, p.noseWidth / 2, p.noseHeight / 2, p.noseShape)
  }
}

const TOL = 1e-9

function close(a: unknown, b: unknown, what: string): void {
  if (typeof a === 'number' || typeof b === 'number') {
    if (a === null || b === null) {
      expect(a, what).toBe(b)
      return
    }
    const d = Math.abs((a as number) - (b as number))
    if (!(d <= TOL)) expect.fail(`${what}: ${a} vs ${b}`)
    return
  }
  if (a === null || b === null || a === undefined || b === undefined) {
    expect(a, what).toEqual(b)
    return
  }
  if (typeof a === 'object') {
    const ka = Object.keys(a as object)
    expect(ka.sort(), what).toEqual(Object.keys(b as object).sort())
    for (const k of ka) close((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${what}.${k}`)
    return
  }
  expect(a, what).toEqual(b)
}

function compare(m: HeadModel, t: Mirror): number {
  let n = 0
  const c = (a: unknown, b: unknown, what: string) => {
    close(a, b, what)
    n++
  }
  for (const k of ['zFront', 'zBack', 'meridianLength', 'zStop', 'zMouthCorner', 'zSeamCorner'] as const) c(t[k], m[k], k)
  c(t.cheekParam, m.cheekParam, 'cheekParam')
  c({ ...t.eye }, { ...m.eye }, 'eye')
  c(t.ear, m.ear, 'ear')
  c(t.noseOutline(), m.noseOutline(), 'noseOutline')
  c(t.dimensions(), m.dimensions(), 'dimensions')
  c(t.wearerHead(), m.wearerHead(), 'wearerHead')
  for (let i = 0; i <= 8; i++) c(t.eyeShape(i / 8), m.eyeShape(i / 8), 'eyeShape')
  const ringT: number[] = []
  for (let k = 0; k <= 16; k++) ringT.push(-Math.PI + (2 * Math.PI * k) / 16)
  const ra = new Float32Array(ringT.length * 3)
  const rb = new Float32Array(ringT.length * 3)
  for (let i = 0; i <= 30; i++) {
    const v = i / 30
    const z = lerp(m.zFront, m.zBack, v)
    c(t.vOfZ(z), m.vOfZ(z), 'vOfZ')
    c(t.zOfV(v), m.zOfV(v), 'zOfV')
    t.ring(z, ringT, ra, 0)
    m.ring(z, ringT, rb, 0)
    c(Array.from(ra), Array.from(rb), 'ring')
    for (let k = 0; k <= 24; k++) {
      const th = -Math.PI + (2 * Math.PI * k) / 24 + 0.013
      const q = m.point(z, th)
      c(t.point(z, th), q, 'point')
      c(t.normal(z, th), m.normal(z, th), 'normal')
      c(t.evalUV(th, v), m.evalUV(th, v), 'evalUV')
      c(t.paramOf(q), m.paramOf(q), 'paramOf')
      const off: Vec3 = [q[0] * 1.07 + 3, q[1] * 0.96 - 2, q[2] + 4]
      c(t.radialOffset(off), m.radialOffset(off), 'radialOffset')
      if (k % 4 === 0) {
        const guess: SurfaceParam = { z: z + 6, theta: th - 0.05 }
        c(t.project(off, guess), m.project(off, guess), 'project')
        c(t.tangentFrame({ z, theta: th }), m.tangentFrame({ z, theta: th }), 'tangentFrame')
        if (t.flatBedAt || m.flatBedAt) c(t.flatBedAt?.(off) ?? null, m.flatBedAt?.(off) ?? null, 'flatBedAt')
      }
    }
    const y = lerp(-m.B, m.B, v)
    c(t.sideLocate(z, y), m.sideLocate(z, y), 'sideLocate')
    c(t.topLocate(lerp(-m.A, m.A, v) * 0.6, z), m.topLocate(lerp(-m.A, m.A, v) * 0.6, z), 'topLocate')
    c(t.bottomLocate(lerp(-m.A, m.A, v) * 0.6, z), m.bottomLocate(lerp(-m.A, m.A, v) * 0.6, z), 'bottomLocate')
    c(t.frontLocate(lerp(-m.A, m.A, v) * 0.8, y), m.frontLocate(lerp(-m.A, m.A, v) * 0.8, y), 'frontLocate')
    const o: Vec3 = [0, lerp(-m.B, m.B, v) * 0.5, lerp(m.zBack, m.zFront, 0.5)]
    const d: Vec3 = [Math.sin(v * 6), Math.cos(v * 6) * 0.6, 0.8 * Math.cos(v * 3)]
    const l = Math.hypot(d[0], d[1], d[2])
    const dn: Vec3 = [d[0] / l, d[1] / l, d[2] / l]
    c(t.exitDistance(o, dn, 26), m.exitDistance(o, dn, 26), 'exitDistance')
    const far: Vec3 = [dn[0] * -900, o[1] + dn[1] * -900, o[2] + dn[2] * -900]
    c(t.entryDistance(far, dn), m.entryDistance(far, dn), 'entryDistance')
  }
  return n
}

const CASES: [string, string, boolean][] = [
  ['toony', 'fox', false],
  ['toony', 'cat', false],
  ['toony', 'bear', true],
  ['realistic', 'rabbit', false],
  ['realistic', 'wolf', true],
  ['toony', 'base', false],
]

describe('TableSurface reproduces the classic head from its own tables', () => {
  for (const [style, id, flat] of CASES) {
    it(`${style} ${id}${flat ? ' (flat eyes)' : ''}`, () => {
      const pr = loadStyledPresets(style as 'toony' | 'realistic', 'classic').find((q) => q.id === id)
      expect(pr, id).toBeTruthy()
      const design = { ...pr!.design, features: { ...pr!.design.features, eyeStyle: flat ? 'flat' : pr!.design.features.eyeStyle } }
      const m = designHead(design)
      const t = new Mirror(m, headOptions(design))
      expect(compare(m, t)).toBeGreaterThan(4500)
    })
  }
})

describe('TableSurface ray-marches the classic tables from the classic field', () => {
  for (const [style, id, flat] of CASES) {
    it(`${style} ${id}${flat ? ' (flat eyes)' : ''}`, () => {
      const pr = loadStyledPresets(style as 'toony' | 'realistic', 'classic').find((q) => q.id === id)!
      const design = { ...pr.design, features: { ...pr.design.features, eyeStyle: flat ? 'flat' : pr.design.features.eyeStyle } }
      const m = designHead(design)
      const t = new Mirror(m, headOptions(design), true)
      const a = t.tables
      const b = m.tables
      expect(Math.abs(a.zFront - b.zFront), 'zFront').toBeLessThanOrEqual(TOL)
      expect(Math.abs(a.zBack - b.zBack), 'zBack').toBeLessThanOrEqual(TOL)
      for (const k of ['rT', 'cyT', 'gwT', 'ghT'] as const) {
        expect(a[k].length, k).toBe(b[k].length)
        let d = 0
        for (let i = 0; i < b[k].length; i++) d = Math.max(d, Math.abs(a[k][i] - b[k][i]))
        expect(d, k).toBeLessThanOrEqual(TOL)
      }
      expect(compare(m, t)).toBeGreaterThan(4500)
    })
  }
})

/**
 * A ball of a head with a cheek ball standing in front of it where the eyes, the nose outline
 * and the lip line are looked for: the generic locators find the cheek unless given a part of
 * the volume to search.
 */
class Cheeky extends TableSurface {
  readonly base = 'cheeky'
  /** The skull alone (the part to search). */
  readonly skull: Field = (x, y, z) => Math.hypot(x, y, z) - 100

  constructor() {
    super({ ...defaultParams(), eyeSpacing: 100, eyeHeight: -10 }, {})
    this.A = 100
    this.B = 100
    this.C = 100
    this.zFace = 80
    this.marchTables(200, -200, 0, 260)
    this.buildArcLength()
    this.zMouthCorner = 40
  }

  field(x: number, y: number, z: number): number {
    return Math.min(this.skull(x, y, z), Math.hypot(Math.abs(x) - 50, y + 10, z - 65) - 32)
  }

  noseOutline(): [number, number][] {
    return this.noseOutlineAround(0, 10, 8, 0)
  }

  eyesOn(f?: Field): SurfaceParam {
    this.placeEyes(f)
    return this.eye.param
  }

  noseOn(f?: Field): [number, number][] {
    return this.noseOutlineAround(-10, 60, 8, 0, f)
  }

  lipOn(f?: Field): SurfaceParam[] {
    const lip = this.traceLip(-10, 6, 30, 60, f)
    return lip.params.slice(lip.frontStart)
  }
}

describe('Generic locators on a part of the volume', () => {
  const h = new Cheeky()
  const skullZ = Math.sqrt(100 * 100 - 50 * 50 - 10 * 10)
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length

  it('frontLocate takes the first hit, or the first hit on the part it is given', () => {
    expect(Math.abs(h.frontLocate(50, -10).z - 97)).toBeLessThan(0.1)
    expect(Math.abs(h.frontLocate(50, -10, h.skull).z - skullZ)).toBeLessThan(0.1)
    // The whole field passed explicitly, or a part the ray misses: the same as without.
    expect(h.frontLocate(50, -10, (x, y, z) => h.field(x, y, z))).toEqual(h.frontLocate(50, -10))
    expect(h.frontLocate(50, -10, (x, y, z) => Math.hypot(x - 500, y, z) - 10)).toEqual(h.frontLocate(50, -10))
  })

  it('placeEyes, noseOutlineAround and traceLip pass the part on', () => {
    expect(Math.abs(h.eyesOn().z - 97)).toBeLessThan(0.1)
    expect(Math.abs(h.eyesOn(h.skull).z - skullZ)).toBeLessThan(0.1)
    // Off the cheek the skull is further back: larger v on the outline, smaller z on the lip.
    expect(mean(h.noseOn(h.skull).map((q) => q[1]))).toBeGreaterThan(mean(h.noseOn().map((q) => q[1])) + 0.01)
    expect(mean(h.lipOn(h.skull).map((q) => q.z))).toBeLessThan(mean(h.lipOn().map((q) => q.z)) - 3)
  })
})
