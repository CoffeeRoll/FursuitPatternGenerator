import { describe, expect, it } from 'vitest'
import { buildPrint } from '../src/print/buildPrint'
import { HINGE, buildJawHinge } from '../src/print/jawHinge'
import { bounds, isWatertight, signedVolume } from '../src/print/solid'
import { designHead } from '../src/model/designHead'
import { buildRegions } from '../src/model/regions'
import { buildMouth, rotateJaw } from '../src/model/mouth'
import type { Design } from '../src/model/design'
import { loadPresets } from './presetLoader'

const PRINT = { wall: 2.4, bed: [220, 220, 250] as [number, number, number], split: true, resolution: 'draft' as const, inset: 0, includeEars: false, includeEyes: false }

function jawDesign(id: string): Design {
  const d = structuredClone(loadPresets().find((p) => p.id === id)!.design)
  d.features = { ...d.features, baseType: 'printed', movingJaw: true }
  return d
}

describe.each(loadPresets().map((p) => p.id))('jaw hinge for %s', (id) => {
  it('has closed arms off the midline, clear of the cheeks, and a stock bolt', () => {
    const d = jawDesign(id)
    const model = designHead(d)
    const regions = buildRegions(model, d)
    const h = buildJawHinge(model, regions, 2.4, 0)
    for (const s of [h.arm, h.boss, h.pin.local, h.cap.local]) {
      expect(isWatertight(s)).toBe(true)
      expect(signedVolume(s)).toBeGreaterThan(0)
    }
    // The arm stays on its own side: the two arms never meet under the chin.
    const b = bounds(h.arm)
    expect(b.min[0]).toBeGreaterThan(10)
    // It clears the cheek however far the jaw opens, and the bolt is a short stock length.
    expect(h.clearance).toBeGreaterThanOrEqual(HINGE.cheekGap - 0.05)
    expect(h.grip).toBeGreaterThan(8)
    expect(h.grip).toBeLessThan(25)
    expect([16, 20, 25, 30, 35]).toContain(h.boltLength)
    // The eye sits on the hinge axis, the boss inside the shell at the same place.
    const m = buildMouth(model, regions)
    expect(h.axis.y).toBeCloseTo(m.hinge.y, 6)
    expect(h.axis.z).toBeCloseTo(m.hinge.z, 6)
    const bb = bounds(h.boss)
    expect((bb.min[1] + bb.max[1]) / 2).toBeCloseTo(h.axis.y, 0)
    expect((bb.min[2] + bb.max[2]) / 2).toBeCloseTo(h.axis.z, 0)
    // The arm swings with the jaw: rotating it about the axis keeps the eye in place.
    const eye = Array.from({ length: h.arm.positions.length / 3 }, (_, i) => h.arm.positions.slice(i * 3, i * 3 + 3) as unknown as [number, number, number])
      .filter((p) => Math.hypot(p[1] - h.axis.y, p[2] - h.axis.z) < HINGE.hole + 0.01)
    expect(eye.length).toBeGreaterThan(0)
    for (const p of eye) {
      const q = rotateJaw(p, m.hinge, HINGE.open)
      expect(Math.hypot(q[1] - p[1], q[2] - p[2])).toBeLessThan(HINGE.hole * HINGE.open + 0.01)
    }
  }, 30000)
})

describe('printed jaw hinge options', () => {
  it('bolts: hinge holes, bosses on the head halves, arms on the jaw, an M5 note', () => {
    const d = jawDesign('wolf')
    const plain = buildPrint({ ...d, features: { ...d.features, movingJaw: false } }, PRINT)
    const r = buildPrint(d, { ...PRINT, jawHinge: 'bolt' })
    expect(r.parts.some((p) => p.kind === 'hinge')).toBe(false)
    const jaw = r.parts.filter((p) => p.kind === 'jaw')
    expect(jaw.length).toBeGreaterThanOrEqual(1)
    expect(jaw.map((p) => p.note).join(' ')).toMatch(/M5 × \d+ mm bolt/)
    for (const p of r.parts) {
      expect(p.watertight, p.name).toBe(true)
      expect(p.fits, p.name).toBe(true)
    }
    // The arms widen the jaw past the head's own width: ~2 × the arm's reach.
    const jw = Math.max(...jaw.map((p) => p.size[0]))
    expect(jw).toBeGreaterThan(150)
    // The bosses add a little to the head halves.
    const vol = (rr: typeof r) => rr.parts.filter((p) => p.kind === 'head').reduce((s, p) => s + p.volume, 0)
    expect(vol(r)).toBeGreaterThan(0.5 * vol(plain))
    expect(r.warnings.join(' ')).not.toMatch(/come within/)
  }, 60000)

  it('printed pins: the same holes, plus two pins and two caps', () => {
    const r = buildPrint(jawDesign('wolf'), { ...PRINT, jawHinge: 'pins' })
    const hinge = r.parts.filter((p) => p.kind === 'hinge')
    expect(hinge.map((p) => p.name).sort()).toEqual(['Hinge pin left', 'Hinge pin right', 'Pin cap left', 'Pin cap right'])
    for (const p of hinge) {
      expect(p.watertight, p.name).toBe(true)
      expect(p.fits, p.name).toBe(true)
      expect(p.size[2]).toBeLessThan(40)
    }
    // The cap's hole is a press fit on the pin.
    expect(HINGE.capHole).toBeLessThan(HINGE.pin)
    expect(HINGE.pin).toBeLessThan(HINGE.hole)
    expect(r.parts.find((p) => p.kind === 'jaw')!.note).toMatch(/printed pins/i)
  }, 60000)

  it('warns when a shallow jaw leaves the arms a short joint', () => {
    const r = buildPrint(jawDesign('cat'), PRINT)
    expect(r.warnings.join(' ')).toMatch(/shallow at the sides/)
    const w = buildPrint(jawDesign('wolf'), PRINT)
    expect(w.warnings.join(' ')).not.toMatch(/shallow at the sides/)
  }, 60000)
})
