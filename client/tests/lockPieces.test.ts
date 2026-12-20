import { describe, expect, it } from 'vitest'
import type { Design } from '../src/model/design'
import { HeadModel } from '../src/model/headModel'
import { hairLocksPreset, scalpLayout, solveHairLocks, type HairLocks, type LockBuild, type LockPreset } from '../src/model/hairLocks'
import { buildPattern, notesBox, type PatternPiece, type PatternResult } from '../src/pattern/buildPattern'
import { textWidth } from '../src/printout/fontMetrics'
import { MIN_BACKING, groupQuantity, lockCutLength, lockCutList, lockOutline, patternLockShapes, spikeHalfOutline, teardropOutline } from '../src/pattern/lockPieces'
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

/** The lock root marks drawn on pattern pieces (guides that the pieces without hair do not have): each labelled run (the
 * label sits 5.5 mm above its notch or middle) with its labels, its length (with the rest of the mark on the same piece,
 * where the root crosses a piece cut out of it) and the notches on it (a 6 mm stroke across the run, its middle on it). */
function marksOf(pieces: PatternPiece[], without: PatternPiece[]): { labels: string[]; length: number; notches: number }[] {
  const out: { labels: string[]; length: number; notches: number }[] = []
  const distTo = (pt: [number, number], line: [number, number][]) => {
    let best = Infinity
    for (let i = 1; i < line.length; i++) {
      const [x0, y0] = line[i - 1]
      const dx = line[i][0] - x0
      const dy = line[i][1] - y0
      const f = Math.max(0, Math.min(1, ((pt[0] - x0) * dx + (pt[1] - y0) * dy) / (dx * dx + dy * dy || 1)))
      best = Math.min(best, Math.hypot(x0 + dx * f - pt[0], y0 + dy * f - pt[1]))
    }
    return best
  }
  const key = (g: [number, number][]) => g.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
  for (const p of pieces) {
    const old = new Set(without.find((q) => q.id === p.id)?.guides.map(key) ?? [])
    const notches = p.guides.filter((g) => g.length === 2 && Math.abs(ringLength(g) - 6) < 1e-6)
    const runs = p.guides.filter((g) => !notches.includes(g) && !old.has(key(g)))
    const mid = (g: [number, number][]): [number, number] => [(g[0][0] + g[1][0]) / 2, (g[0][1] + g[1][1]) / 2]
    const here: { run: [number, number][]; mark: { labels: string[]; length: number; notches: number } }[] = []
    for (const l of p.labels) {
      if (!/^[A-Z]+\d+( \(right\))?( · |$)/.test(l.text)) continue
      const at: [number, number] = [l.x, l.y + 5.5]
      const run = runs.find((r) => distTo(at, r) < 0.01)
      if (!run) continue
      const mark = { labels: l.text.split(' · '), length: ringLength(run), notches: notches.filter((n) => distTo(mid(n), run) < 0.01).length }
      here.push({ run, mark })
      out.push(mark)
    }
    // an unlabelled run is the rest of the labelled mark whose end is nearest it
    const ends = (r: [number, number][]) => [r[0], r[r.length - 1]]
    for (const r of runs) {
      if (here.some((h) => h.run === r)) continue
      let best: { d: number; h: (typeof here)[number] } | null = null
      for (const h of here)
        for (const a of ends(r))
          for (const b of ends(h.run)) {
            const d = Math.hypot(a[0] - b[0], a[1] - b[1])
            if (!best || d < best.d) best = { d, h }
          }
      if (best && best.d < 12) {
        best.h.mark.length += ringLength(r)
        best.h.mark.notches += notches.filter((n) => distTo(mid(n), r) < 0.01).length
      }
    }
  }
  return out
}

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
      // cut flat: no stretch
      expect(half.stats.maxStretch, g.letter).toBeLessThan(0.005)
      if (g.build === 'stuffed') {
        expect(pieces.find((p) => p.name === `Hair lock ${g.letter} · base`)?.quantity).toBe(g.members.length)
        const stiff = pieces.find((p) => p.name === `Hair lock ${g.letter} · stiffener`)
        if (g.length >= 30) expect(stiff?.group).toBe('template')
      }
    }
    expect(groups.map((g) => g.build).sort()).toEqual(expect.arrayContaining(['double', 'flat', 'stuffed']))
  }, 120_000)

  it('cuts every lock piece flat at the size printed on it, with no stretch warning (every preset on four heads)', () => {
    const realistic = loadStyledPresets('realistic')
    const heads = [fox, husky, toony.find((p) => p.id === 'rabbit')!.design, realistic.find((p) => p.id === 'wolf')!.design]
    const PRESETS: LockPreset[] = ['messy', 'spiky', 'bangs', 'mohawk', 'swept', 'tuft']
    const cases: [Design, string][] = []
    for (const [hi, head] of heads.entries()) for (const p of PRESETS) cases.push([withLocks(head, p), `${hi} ${p}`])
    // the worst cases the review found: mixed builds at high messiness
    cases.push([withLocks(fox, 'messy', (h) => mixed({ ...h, messiness: 0.9 })), 'fox messy mixed 0.9'])
    cases.push([withLocks(husky, 'spiky', (h) => mixed({ ...h, messiness: 0.9 })), 'husky spiky mixed 0.9'])
    /** The piece's seam line turned so its nap arrow points up: [across, along] extents (mm). */
    const extents = (p: PatternPiece): [number, number] => {
      const a = p.arrow!
      const l = Math.hypot(a.dx, a.dy)
      const [ux, uy] = [a.dx / l, a.dy / l]
      const xs = p.outline.map(([x, y]) => x * uy - y * ux)
      const ys = p.outline.map(([x, y]) => x * ux + y * uy)
      return [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]
    }
    const ringExtents = (r: [number, number][]): [number, number] => [
      Math.max(...r.map((q) => q[0])) - Math.min(...r.map((q) => q[0])),
      Math.max(...r.map((q) => q[1])) - Math.min(...r.map((q) => q[1])),
    ]
    let checked = 0
    for (const [d, name] of cases) {
      const hair = d.hair as HairLocks
      const groups = lockCutList(hair, patternLockShapes(new HeadModel(d.params), d, hair), d.colors.base)
      const r = buildPattern(d, draft)
      expect(r.warnings.filter((w) => /hair lock/i.test(w)), name).toEqual([])
      for (const g of groups) {
        const loose = g.build !== 'stuffed'
        const p = r.pieces.find((q) => q.name === `Hair lock ${g.letter}${loose ? '' : ' · half'}`)!
        expect(p, `${name} ${g.letter}`).toBeTruthy()
        expect(p.info.join(' '), `${name} ${g.letter}`).not.toMatch(/stretch|dart/i)
        const [w, l] = extents(p)
        const [ow, ol] = ringExtents(loose ? lockOutline(g) : spikeHalfOutline(g))
        expect(Math.abs(w - ow), `${name} ${g.letter} across ${w} vs ${ow}`).toBeLessThan(0.5)
        expect(Math.abs(l - ol), `${name} ${g.letter} along ${l} vs ${ol}`).toBeLessThan(0.5)
        // the size printed on the piece
        const m = p.info.join(' ').match(/(\d+) mm at the root, (\d+) mm (backing|long)/)!
        expect(m, `${name} ${g.letter} size note`).toBeTruthy()
        expect(Math.abs(l - Number(m[2])), `${name} ${g.letter} printed length`).toBeLessThan(0.5)
        if (loose && g.tip !== 'round') expect(Math.abs(w - Number(m[1])), `${name} ${g.letter} printed width`).toBeLessThan(0.5)
        const base = r.pieces.find((q) => q.name === `Hair lock ${g.letter} · base`)
        if (!loose) expect(base?.arrow, `${name} ${g.letter} base nap`).not.toBeNull()
        checked++
      }
    }
    expect(checked).toBeGreaterThan(80)
  }, 600_000)

  it('cuts the base patch under the roots as the hair puff is, with its line on the head fur and the root marks on it', () => {
    const d = withLocks(fox, 'messy')
    const hair = { ...(d.hair as HairLocks), base: { enabled: true, puff: 4 } }
    const r = buildPattern({ ...d, hair }, draft)
    const base = r.pieces.filter((p) => p.name.startsWith('Hair base'))
    expect(base.length).toBeGreaterThan(0)
    expect(base.every((p) => p.group === 'fur' && p.id.startsWith('fur:hairbase-'))).toBe(true)
    expect(base[0].info.some((i) => i.startsWith('Sew on along the base line'))).toBe(true)
    expect(base[0].info.some((i) => i.startsWith('Stuff about 4 mm'))).toBe(true)
    const head = r.pieces.filter((p) => p.group === 'fur' && !p.name.startsWith('Hair'))
    expect(head.some((p) => p.labels.some((l) => l.text === 'Base line'))).toBe(true)
    expect(base.reduce((n, p) => n + p.guides.length, 0)).toBeGreaterThan(0)
    // without the base patch: no base pieces
    expect(buildPattern(d, draft).pieces.some((p) => p.name.startsWith('Hair base'))).toBe(false)
    // (a big dome may warn about stretch, as a puff does without auto-split; it must always flatten)
    expect(r.warnings.filter((w) => /could not/.test(w))).toEqual([])
  }, 120_000)

  it('keeps the notes on a lock piece short: its size and build, how many and its marks (the rest is in the guide)', () => {
    const d = withLocks(fox, 'messy', (h) => ({ ...mixed(h), base: { enabled: true, puff: 4 } }))
    const r = buildPattern(d, draft)
    const pieces = r.pieces.filter((p) => p.name.startsWith('Hair'))
    expect(pieces.length).toBeGreaterThan(3)
    for (const p of pieces) {
      // the lines every piece has (cut, fur or material, seam allowance, fit) and at most two short notes of its own
      const own = p.info.filter((i) => !/^Cut \d|^Fur: |^Thin foam|^Seam allowance|^Fit: /.test(i))
      expect(own.length, `${p.name}: ${own.join(' | ')}`).toBeLessThanOrEqual(2)
      for (const i of own) expect(i.length, `${p.name}: ${i}`).toBeLessThanOrEqual(45)
    }
    for (const p of pieces.filter((q) => q.name.startsWith('Hair lock') && !q.name.includes('·')))
      expect(p.info.join(' ')).toMatch(/^.*(Flat|Two-sided): \d+ mm at the root, \d+ mm backing .*\d locks?, marks? [A-Z]+\d/)
  }, 120_000)

  it('keeps the notes block of a piece with root marks clear of its marks and labels', () => {
    const PT = 25.4 / 72
    const hits = (b: { x0: number; x1: number; y0: number; y1: number }, line: [number, number][]) => {
      for (let i = 1; i < line.length; i++) {
        const n = Math.max(1, Math.ceil(Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]) / 0.25))
        for (let k = 0; k <= n; k++) {
          const x = line[i - 1][0] + ((line[i][0] - line[i - 1][0]) * k) / n
          const y = line[i - 1][1] + ((line[i][1] - line[i - 1][1]) * k) / n
          if (x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1) return true
        }
      }
      return false
    }
    const clashes: string[] = []
    let marked = 0
    const designs: [string, Design][] = [
      ['fox messy', withLocks(fox, 'messy', (h) => ({ ...mixed(h), messiness: 0.8, base: { enabled: true, puff: 4 } }))],
      ['fox bangs', withLocks(fox, 'bangs', (h) => ({ ...h, base: { enabled: true, puff: 4 } }))],
      ['husky mohawk', withLocks(husky, 'mohawk', (h) => ({ ...h, base: { enabled: true, puff: 4 } }))],
      ['husky swept', withLocks(husky, 'swept', (h) => ({ ...h, messiness: 0.8, base: { enabled: true, puff: 4 } }))],
    ]
    for (const [name, d] of designs) {
      for (const p of buildPattern(d, draft).pieces) {
        if (!p.labels.some((l) => /^[A-Z]\d/.test(l.text))) continue
        marked++
        const b = notesBox(p.name, p.info, p.anchor)
        if (p.guides.some((g) => hits(b, g))) clashes.push(`${name} ${p.name}: a mark line`)
        for (const l of p.labels) {
          const w = (textWidth(l.text, l.size, l.text.length <= 3 ? 'Helvetica-Bold' : 'Helvetica') * PT) / 2
          if (l.x + w > b.x0 && l.x - w < b.x1 && l.y + 1.2 > b.y0 && l.y - 1.2 < b.y1) clashes.push(`${name} ${p.name}: label ${l.text}`)
        }
      }
    }
    expect(marked).toBeGreaterThan(8)
    expect(clashes).toEqual([])
  }, 60000)

  it('marks a root across the middle to its full length, with one notch where its middle goes', () => {
    const realistic = loadStyledPresets('realistic').find((p) => p.id === 'wolf')!.design
    for (const head of [fox, husky, realistic]) {
      const d = withLocks(head, 'mohawk')
      const hair = d.hair as HairLocks
      const shapes = patternLockShapes(new HeadModel(d.params), d, hair)
      const members = lockCutList(hair, shapes, d.colors.base).flatMap((g) => g.members)
      const headOf = (r: PatternResult) => r.pieces.filter((p) => p.group === 'fur' && !p.name.startsWith('Hair'))
      const marked = marksOf(headOf(buildPattern(d, draft)), headOf(buildPattern({ ...d, hair: { ...hair, enabled: false } }, draft)))
      const across = members.filter((m) => !m.shape.mirrored && !m.shape.lock.mirror && m.shape.rootLine[0][0] * m.shape.rootLine[1][0] < -4)
      expect(across.length).toBeGreaterThan(0)
      for (const m of across) {
        const [a, b] = m.shape.rootLine
        const root = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2])
        const mine = marked.filter((k) => k.labels.some((t) => t === m.label || t === `${m.label} (right)`))
        const length = mine.reduce((s, k) => s + k.length * k.labels.filter((t) => t === m.label || t === `${m.label} (right)`).length, 0)
        expect(Math.abs(length - root), `${head.name} ${m.label}: marked ${length.toFixed(1)} of ${root.toFixed(1)} mm`).toBeLessThan(Math.max(2.5, root * 0.08))
        expect(mine.reduce((n, k) => n + k.notches, 0), `${head.name} ${m.label} notches`).toBe(1)
      }
      // no root gets more than one notch
      for (const m of members) expect(marked.filter((k) => k.labels.some((t) => t === m.label || t === `${m.label} (right)`)).reduce((n, k) => n + k.notches, 0)).toBeLessThanOrEqual(1)
    }
  }, 180_000)

  it('marks the roots on the head fur pieces the same with the base patch on as without it', () => {
    const cases: [Design, LockPreset][] = [
      [fox, 'messy'],
      [fox, 'bangs'],
      [husky, 'bangs'],
    ]
    for (const [head, preset] of cases) {
      const d = withLocks(head, preset)
      const hair = d.hair as HairLocks
      const headOf = (r: PatternResult) => r.pieces.filter((p) => p.group === 'fur' && !p.name.startsWith('Hair'))
      const off = headOf(buildPattern(d, draft))
      const on = headOf(buildPattern({ ...d, hair: { ...hair, base: { enabled: true, puff: 4 } } }, draft))
      expect(on.map((p) => p.id)).toEqual(off.map((p) => p.id))
      const key = (pts: [number, number][]) => pts.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(' ')
      on.forEach((p, i) => {
        const was = off[i]
        const labels = (q: PatternPiece) => q.labels.filter((l) => l.text !== 'Base line').map((l) => `${l.text}@${l.x.toFixed(2)},${l.y.toFixed(2)}`).sort()
        expect(labels(p), `${head.name} ${preset} ${p.name}`).toEqual(labels(was))
        const now = new Set(p.guides.map(key))
        expect(was.guides.map(key).filter((g) => !now.has(g)), `${head.name} ${preset} ${p.name}`).toEqual([])
      })
      // and the base pieces carry the marks too
      expect(buildPattern({ ...d, hair: { ...hair, base: { enabled: true, puff: 4 } } }, draft).pieces.filter((p) => p.name.startsWith('Hair base')).some((p) => p.guides.length > 0)).toBe(true)
    }
  }, 240_000)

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
