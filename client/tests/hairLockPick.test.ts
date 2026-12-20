import { describe, expect, it } from 'vitest'
import { defaultDesign, sanitizeDesign, type Design } from '../src/model/design'
import { sanitizePuff } from '../src/model/hair'
import { HAIR_LOCKS_LIMITS, hairLocksPreset, LOCK_LIMITS, type HairLocks } from '../src/model/hairLocks'
import { buildGuide, lockRanges } from '../src/guide/assembly'
import { partQuantity } from '../src/guide/guidePdf'
import { buildPattern } from '../src/pattern/buildPattern'
import { applyPick, describePick } from '../src/model/picking'
import { lockLabel, partPieces, pieceList } from '../src/pattern/partPieces'
import { SEAM_PASS_THROUGH, SEWN_PARTS } from '../src/state/seamActions'
import { useStore } from '../src/state/store'

const withLocks = (): Design => ({ ...defaultDesign(), hair: hairLocksPreset('messy', 3) })
const locksOf = (d: Design) => (d.hair.kind === 'locks' ? d.hair.locks : [])

describe('the guide with hair locks', () => {
  it('makes the locks by build, sews them layer by layer in sewing order and styles them', () => {
    const base = withLocks().hair as HairLocks
    const builds = ['flat', 'flat', 'double', 'flat', 'stuffed'] as const
    const hair = { ...base, enabled: true, locks: base.locks.map((l, i) => ({ ...l, build: builds[i % 5] })) }
    const d = { ...withLocks(), hair }
    const r = buildPattern(d)
    const guide = buildGuide(d, r, 'Test')
    const titles = guide.steps.map((s) => s.title)
    const make = titles.indexOf('Make the hair locks')
    expect(make).toBeGreaterThan(-1)
    const makeText = guide.steps[make].text.join(' ')
    for (const b of ['Flat locks', 'Two-sided locks', 'Stuffed spikes']) expect(makeText).toContain(b)
    // the backing rule, shaving the root and trimming are said here once (not on every small lock piece)
    expect(makeText).toMatch(/shorter than the lock by about 0\.8 x the pile \(at least 15 mm\)/)
    expect(makeText).toMatch(/Shave the fur off the seam allowance/)
    // the locks are made off the head: its picture shows every lock alone, nothing of the head
    expect(guide.steps[make].scene.done).toEqual([])
    expect([...guide.steps[make].scene.fresh].sort()).toEqual((r.locks ?? []).map((l) => `lock:${l.label}`).sort())
    expect(guide.steps[make].scene.base || guide.steps[make].scene.eyes || guide.steps[make].scene.nose).toBe(false)
    const layers = guide.steps.filter((s) => /^Sew layer \d+$/.test(s.title))
    expect(layers.length).toBe(new Set(hair.locks.map((l) => l.layer)).size)
    expect(titles.indexOf(layers[0].title)).toBeGreaterThan(make)
    expect(titles.indexOf('Style the hair')).toBeGreaterThan(titles.indexOf(layers[layers.length - 1].title))
    expect(layers[0].text[0]).toMatch(/^Sew locks? [A-Z]\d+.* pointing (back|forward|to the sides?)/)
    // every lock is sewn once, in its layer's step, and drawn new in its picture; the pattern lists them in sewing order
    const fresh = layers.flatMap((s) => s.scene.fresh)
    expect(new Set(fresh).size).toBe(fresh.length)
    expect([...fresh].sort()).toEqual((r.locks ?? []).map((l) => `lock:${l.label}`).sort())
    expect(fresh).toEqual(
      [...new Set((r.locks ?? []).map((l) => l.layer))].flatMap((layer) => (r.locks ?? []).filter((l) => l.layer === layer).map((l) => `lock:${l.label}`)),
    )
    // lock pieces are not sewn into the coat, and the placeholder material is gone
    const coat = guide.steps.filter((s) => /fur coat/.test(s.title)).flatMap((s) => s.parts)
    expect(coat.some((id) => /lock-|hairbase-/.test(id))).toBe(false)
    expect(guide.materials.some((m) => m.what === 'Hair locks')).toBe(false)
    const plain = defaultDesign()
    expect(buildGuide(plain, buildPattern(plain), 'Test').steps.some((s) => s.title === 'Make the hair locks')).toBe(false)
  }, 120_000)

  it('lists in each layer step only the pieces that layer sews, and how many', () => {
    const base = withLocks().hair as HairLocks
    const builds = ['flat', 'flat', 'double', 'flat', 'stuffed'] as const
    const hair = { ...base, enabled: true, locks: base.locks.map((l, i) => ({ ...l, build: builds[i % 5] })) }
    const d = { ...withLocks(), hair }
    const r = buildPattern(d)
    const layers = buildGuide(d, r, 'Test').steps.filter((s) => /^Sew layer \d+$/.test(s.title))
    const byId = new Map(r.pieces.map((p) => [p.id, p]))
    const used = new Map<string, number>()
    let fewer = 0
    for (const s of layers)
      for (const id of s.parts) {
        const n = s.counts?.[id] ?? 0
        expect(n, `${s.title} ${id}`).toBeGreaterThan(0)
        used.set(id, (used.get(id) ?? 0) + n)
        if (n < byId.get(id)!.quantity) fewer++
      }
    // the layers between them sew every piece cut, and a layer that sews some of a group's locks lists only those
    for (const [id, n] of used) expect(n, id).toBe(byId.get(id)!.quantity)
    expect(fewer).toBeGreaterThan(0)
    // the YOU NEED line beside the step's picture
    expect(partQuantity({ quantity: 3, mirrored: false }, 1)).toBe('×1')
    expect(partQuantity({ quantity: 6, mirrored: true }, 2)).toBe('×2, one flipped')
    expect(partQuantity({ quantity: 6, mirrored: true })).toBe('×6, half flipped')
    expect(partQuantity({ quantity: 2, mirrored: true })).toBe('×2, one flipped')
  }, 120_000)

  it('names lock ranges compactly', () => {
    expect(lockRanges(['A1', 'A2', 'A3', 'B2', 'C1', 'C2'])).toBe('A1-A3, B2, C1-C2')
    expect(lockRanges(['B4', 'A2'])).toBe('A2, B4')
  })
})

describe('picking a hair lock', () => {
  it('describes the lock: its colour and pile follow the hair until it has its own', () => {
    const d = withLocks()
    const lock = locksOf(d)[0]
    const info = describePick(d, null, { kind: 'hairLock', id: lock.id })!
    expect(info.title).toBe(`Hair lock ${lock.id}`)
    // with the pattern's labels (as the card is shown) it is named as the pattern and the guide name it
    const named = describePick(d, null, { kind: 'hairLock', id: lock.id }, undefined, undefined, (id) => lockLabel(d, id))!
    expect(named.title).toMatch(/^Hair lock [A-Z]+\d+$/)
    expect(named.title).toBe(`Hair lock ${lockLabel(d, lock.id)}`)
    expect(info.color).toBe(d.colors.base)
    expect(info.pile).toMatchObject({ value: d.hair.pile, inherited: true, defaultLabel: 'Hair pile' })
    expect(info.lock).toMatchObject({ id: lock.id, length: lock.length, build: lock.build })
    expect(info.reset).toBeNull()
    // the card also says how long the lock is drawn, after the hair's Length and its messiness
    const long: Design = { ...d, hair: { ...(d.hair as HairLocks), length: HAIR_LOCKS_LIMITS.length.max, messiness: 0 } }
    expect(describePick(long, null, { kind: 'hairLock', id: lock.id })!.lock!.shown).toBeGreaterThan(lock.length)
    expect(describePick(d, null, { kind: 'hairLock', id: 'nope' })).toBeNull()
  })

  it('changes only the picked lock; a colour keeps the preset, a new length or build makes the locks custom', () => {
    const d = withLocks()
    const [a, b] = locksOf(d)
    const t = { kind: 'hairLock', id: a.id } as const
    const red = applyPick(d, null, t, null, { color: '#ff0000', pile: 999 })
    expect(locksOf(red)[0]).toEqual({ ...a, color: '#ff0000', pile: LOCK_LIMITS.pile.max })
    expect(locksOf(red)[1]).toBe(b)
    expect(red.hair.kind === 'locks' && red.hair.preset).toBe('messy')
    expect(describePick(red, null, t)!.reset).toBe('Use the hair colour')
    expect(locksOf(applyPick(red, null, t, null, { reset: true, pile: null }))[0]).toEqual(a)
    const long = applyPick(d, null, t, null, { length: 9999, build: 'stuffed' })
    expect(locksOf(long)[0]).toMatchObject({ length: LOCK_LIMITS.length.max, build: 'stuffed' })
    expect(long.hair.kind === 'locks' && long.hair.preset).toBe('custom')
    // saved and loaded again, the edit stays
    expect(sanitizeDesign(JSON.parse(JSON.stringify(long))).hair).toEqual(long.hair)
    expect(applyPick(d, null, { kind: 'hairLock', id: 'nope' }, null, { color: '#ff0000' })).toBe(d)
  })

  it('in the Seams tab a lock is a sewn part: Paint colours it and its card names its pattern pieces and counts', () => {
    expect(SEWN_PARTS.has('hairLock')).toBe(true)
    expect(SEAM_PASS_THROUGH.has('hairLock')).toBe(true)
    const base = withLocks().hair as HairLocks
    const builds = ['flat', 'double', 'stuffed'] as const
    const hair = { ...base, enabled: true, locks: base.locks.map((l, i) => ({ ...l, build: builds[i % 3] })) }
    const d = { ...withLocks(), hair }
    const pieces = buildPattern(d).pieces
    const quantity = new Map(pieces.map((q) => [q.name, q.quantity]))
    // each lock's card names pieces the pattern cuts, with the pattern's quantities, and says which lock it is
    const seen = new Set<string>()
    for (const lock of hair.locks) {
      const pp = partPieces(d, { kind: 'hairLock', id: lock.id })!
      expect(pp.mayCut).toBe(false)
      expect(pp.names.length, lock.id).toBeGreaterThan(0)
      pp.names.forEach((n, i) => {
        expect(quantity.get(n), n).toBe(pp.counts![i])
        seen.add(n)
      })
      expect(pp.note).toMatch(/^This lock is [A-Z]\d+/)
      if (lock.mirror) expect(pp.note).toMatch(/its mirror image [A-Z]\d+/)
      if (lock.build === 'stuffed') expect(pp.names.some((n) => n.endsWith(' · half')) && pp.names.some((n) => n.endsWith(' · base'))).toBe(true)
    }
    // between them the cards name every lock piece; a stiffener is named when the pattern has one
    expect([...seen].sort()).toEqual(pieces.map((q) => q.name).filter((n) => n.startsWith('Hair lock ')).sort())
    expect([...seen].some((n) => n.endsWith(' · stiffener'))).toBe(true)
    expect(pieceList({ names: ['Hair lock A', 'Hair lock B · half'], counts: [6, 4], mayCut: false })).toBe('Hair lock A ×6, Hair lock B · half ×4')
    // the base patch is the hair base piece, which the pattern may cut further; without one the hair names its locks
    expect(partPieces({ ...d, hair: { ...hair, base: { ...hair.base, enabled: true } } }, { kind: 'hair' })).toEqual({ names: ['Hair base'], mayCut: true })
    expect(partPieces({ ...d, hair: { ...hair, base: { ...hair.base, enabled: false } } }, { kind: 'hair' })!.names.sort()).toEqual([...seen].sort())
    // a lock that is not cut says so; a puff design has no lock card
    expect(partPieces({ ...d, hair: { ...hair, enabled: false } }, { kind: 'hairLock', id: hair.locks[0].id })).toMatchObject({ names: [], note: expect.stringMatching(/not cut/) })
    expect(partPieces(defaultDesign(), { kind: 'hairLock', id: 'm1' })).toBeNull()
  }, 60_000)
})

describe('switching the hair between locks and a puff', () => {
  it('keeps the other kind until a design is loaded, one undo step each way', () => {
    const st = () => useStore.getState()
    const puff = { ...sanitizePuff({}), enabled: true, style: 'tuft' as const, pile: 77 }
    st().loadDesign({ ...defaultDesign(), hair: puff })
    const start = st().design.hair
    const locks = hairLocksPreset('spiky', 5)
    st().switchHairKind('locks', () => locks)
    expect(st().design.hair).toEqual(locks)
    st().switchHairKind('locks', () => hairLocksPreset('bangs'))
    expect(st().design.hair).toEqual(locks)
    st().switchHairKind('puff', () => sanitizePuff({}))
    expect(st().design.hair).toEqual(start)
    st().switchHairKind('locks', () => hairLocksPreset('bangs'))
    expect(st().design.hair).toEqual(locks)
    st().undo()
    expect(st().design.hair).toEqual(start)
    // Undo back to the puff keeps the locks it left: switching again brings them back, not a new style.
    st().switchHairKind('locks', () => hairLocksPreset('bangs'))
    expect(st().design.hair).toEqual(locks)
    st().undo()
    st().redo()
    expect(st().design.hair).toEqual(locks)
    st().switchHairKind('puff', () => sanitizePuff({}))
    expect(st().design.hair).toEqual(start)
    st().loadDesign({ ...defaultDesign(), hair: puff })
    expect(st().hairStash).toBeNull()
  })
})
