import { describe, expect, it } from 'vitest'
import type { Design } from '../src/model/design'
import { HeadModel } from '../src/model/headModel'
import { hairLocksPreset, scalpLayout, solveHairLocks, type HairLocks, type LockBuild, type LockPreset } from '../src/model/hairLocks'
import { buildPattern, type PatternResult } from '../src/pattern/buildPattern'
import { MIN_BACKING, groupQuantity, lockCutLength, lockCutList, lockOutline, spikeHalfOutline, teardropOutline } from '../src/pattern/lockPieces'
import { loadStyledPresets } from './presetLoader'

const toony = loadStyledPresets('toony')
const fox = toony.find((p) => p.id === 'fox')!.design
const husky = toony.find((p) => p.id === 'husky')!.design
const draft = { seamAllowance: 6.35, quality: 'draft' } as const
const BUILDS: LockBuild[] = ['flat', 'double', 'stuffed']

function withLocks(design: Design, preset: LockPreset, edit?: (h: HairLocks) => HairLocks): Design {
  const hair = hairLocksPreset(preset, 1, scalpLayout(new HeadModel(design.params)))
  return { ...structuredClone(design), hair: edit ? edit(hair) : hair }
}

/** Every third lock of each build, so one hair has all three. */
const mixed = (h: HairLocks): HairLocks => ({ ...h, locks: h.locks.map((l, i) => ({ ...l, build: BUILDS[i % 3] })) })

const lockPieces = (r: PatternResult) => r.pieces.filter((p) => p.name.startsWith('Hair lock'))
const ringLength = (ring: [number, number][]) => ring.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - ring[i][0], p[1] - ring[i][1]), 0)

describe('pattern pieces for hair built from locks', () => {
  it('cuts loose locks at their set length less the pile past the backing, and spikes at the length drawn, to 5 mm', () => {
    expect(lockCutLength('flat', 140, 100, 80)).toBe(75)
    expect(lockCutLength('double', 120, 120, 20)).toBe(105)
    expect(lockCutLength('flat', 40, 40, 80)).toBe(MIN_BACKING)
    expect(lockCutLength('stuffed', 120, 103, 20)).toBe(105)
  })

  it('groups locks of one size into one piece, a mirrored twin with its lock, labelled in sewing order', () => {
    for (const design of [fox, husky]) {
      const d = withLocks(design, 'messy')
      const hair = d.hair as HairLocks
      const shapes = solveHairLocks(new HeadModel(d.params), hair)
      const groups = lockCutList(hair, shapes, '#888888')
      expect(groups.reduce((n, g) => n + g.members.length, 0)).toBe(shapes.length)
      expect(groups.length).toBeLessThanOrEqual(shapes.length / 2)
      const labels = groups.flatMap((g) => g.members.map((m) => m.label))
      expect(new Set(labels).size).toBe(labels.length)
      for (const g of groups) {
        expect(g.length % 5).toBe(0)
        expect(g.width % 5).toBe(0)
        expect(g.length).toBeGreaterThanOrEqual(MIN_BACKING)
        g.members.forEach((m, i) => expect(m.label).toBe(`${g.letter}${i + 1}`))
        for (const m of g.members)
          if (m.shape.mirrored) expect(g.members.some((o) => o.shape.id === m.shape.id && !o.shape.mirrored)).toBe(true)
      }
    }
  })

  it('draws each build with its outline: the root across, the width profile, the tip; a spike half as wide as half its round', () => {
    const d = withLocks(fox, 'spiky', mixed)
    const hair = d.hair as HairLocks
    for (const g of lockCutList(hair, solveHairLocks(new HeadModel(d.params), hair), '#888888')) {
      const ring = g.build === 'stuffed' ? spikeHalfOutline(g) : lockOutline(g)
      const vs = ring.map((p) => p[1])
      expect(Math.min(...vs)).toBeCloseTo(0, 6)
      expect(Math.max(...vs)).toBeCloseTo(g.length, 6)
      const root = ring.filter((p) => p[1] === 0).map((p) => p[0])
      if (g.build !== 'stuffed') expect(Math.max(...root) - Math.min(...root)).toBeCloseTo(g.width, 6)
      else {
        // the base closes the spike's root: as long round as the two halves' root edges together
        const halfRoot = Math.max(...root) - Math.min(...root)
        expect(ringLength(teardropOutline(g))).toBeGreaterThan(2 * halfRoot * 0.97)
        expect(ringLength(teardropOutline(g))).toBeLessThan(2 * halfRoot * 1.03)
      }
    }
  })

  it('the pattern has every build: flat once per lock, two-sided and spike halves as mirror pairs, a base and a stiffener per spike', () => {
    const d = withLocks(fox, 'spiky', mixed)
    const hair = d.hair as HairLocks
    const groups = lockCutList(hair, solveHairLocks(new HeadModel(d.params), hair), d.colors.base)
    const r = buildPattern(d, draft)
    expect(r.warnings.filter((w) => /hair|lock/i.test(w))).toEqual([])
    const pieces = lockPieces(r)
    for (const g of groups) {
      const half = pieces.find((p) => p.name === `Hair lock ${g.letter}` || p.name === `Hair lock ${g.letter} · half`)!
      expect(half, g.letter).toBeTruthy()
      expect(half.quantity).toBe(groupQuantity(g))
      expect(half.mirrored).toBe(g.build !== 'flat')
      expect(half.group).toBe('fur')
      expect(half.arrow, `${g.letter} nap arrow`).not.toBeNull()
      expect(half.info.join(' ')).toMatch(new RegExp(`mark`))
      // flattened from the lock as it lies: little stretch, as long as the cut length
      expect(half.stats.meanStretch, g.letter).toBeLessThan(g.build === 'stuffed' ? 0.08 : 0.03)
      if (g.build === 'stuffed') {
        expect(pieces.find((p) => p.name === `Hair lock ${g.letter} · base`)?.quantity).toBe(g.members.length)
        const stiff = pieces.find((p) => p.name === `Hair lock ${g.letter} · stiffener`)
        if (g.length >= 30) expect(stiff?.group).toBe('template')
      }
    }
    expect(groups.map((g) => g.build).sort()).toEqual(expect.arrayContaining(['double', 'flat', 'stuffed']))
  }, 120_000)

  it('cuts the base patch under the roots as the hair puff is, with its line on the head fur and the root marks on it', () => {
    const d = withLocks(fox, 'messy')
    const hair = { ...(d.hair as HairLocks), base: { enabled: true, puff: 4 } }
    const r = buildPattern({ ...d, hair }, draft)
    const base = r.pieces.filter((p) => p.name.startsWith('Hair base'))
    expect(base.length).toBeGreaterThan(0)
    expect(base.every((p) => p.group === 'fur' && p.id.startsWith('fur:hairbase-'))).toBe(true)
    expect(base[0].info.some((i) => i.startsWith('Hair base: sew it onto the head fur'))).toBe(true)
    expect(base[0].info.some((i) => i.startsWith('Stuff it about 4 mm'))).toBe(true)
    const head = r.pieces.filter((p) => p.group === 'fur' && !p.name.startsWith('Hair'))
    expect(head.some((p) => p.labels.some((l) => l.text === 'Base line'))).toBe(true)
    expect(base.reduce((n, p) => n + p.guides.length, 0)).toBeGreaterThan(0)
    // without the base patch: no base pieces
    expect(buildPattern(d, draft).pieces.some((p) => p.name.startsWith('Hair base'))).toBe(false)
    // (a big dome may warn about stretch, as a puff does without auto-split; it must always flatten)
    expect(r.warnings.filter((w) => /could not/.test(w))).toEqual([])
  }, 120_000)

  it('marks each lock root on the head fur pieces with its label', () => {
    const d = withLocks(fox, 'messy')
    const hair = d.hair as HairLocks
    const shapes = solveHairLocks(new HeadModel(d.params), hair)
    const labels = lockCutList(hair, shapes, d.colors.base).flatMap((g) => g.members.map((m) => m.label))
    const headOf = (r: PatternResult) => r.pieces.filter((p) => p.group === 'fur' && !p.name.startsWith('Hair lock'))
    const withHair = headOf(buildPattern(d, draft))
    const without = headOf(buildPattern({ ...d, hair: { ...hair, enabled: false } }, draft))
    const guides = (ps: typeof withHair) => ps.reduce((n, p) => n + p.guides.length, 0)
    expect(guides(withHair) - guides(without)).toBeGreaterThanOrEqual(Math.floor(shapes.length * 0.8))
    expect(labels.length).toBe(shapes.length)
    // every mark carries its lock's label (however short the mark), a root on the right labelled for the right piece
    const before = new Set(without.flatMap((p) => p.labels.map((l) => l.text)))
    const texts = withHair.flatMap((p) => p.labels.map((l) => l.text)).filter((t) => !before.has(t))
    const marked = labels.filter((l) => texts.some((t) => t.split(' · ').some((x) => x === l || x === `${l} (right)`)))
    expect(marked.length).toBeGreaterThanOrEqual(Math.floor(labels.length * 0.8))
    expect(texts.some((t) => t.includes('(right)'))).toBe(true)
    const noted = withHair.filter((p) => p.info.some((i) => i.startsWith('Hair lock marks labelled (right)')))
    expect(noted.length).toBeGreaterThan(0)
    expect(noted.every((p) => p.mirrored)).toBe(true)
  }, 120_000)
})
