import { describe, expect, it } from 'vitest'
import { defaultDesign, sanitizeDesign, type Design } from '../src/model/design'
import { sanitizePuff } from '../src/model/hair'
import { HAIR_LOCKS_LIMITS, hairLocksPreset, LOCK_LIMITS, type HairLocks } from '../src/model/hairLocks'
import { buildGuide, lockRanges } from '../src/guide/assembly'
import { buildPattern } from '../src/pattern/buildPattern'
import { applyPick, describePick } from '../src/model/picking'
import { LOCKS_NOT_YET, partPieces } from '../src/pattern/partPieces'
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

  it('in the Seams tab a lock is a sewn part: Paint colours it and its card says the pieces come later', () => {
    expect(SEWN_PARTS.has('hairLock')).toBe(true)
    expect(SEAM_PASS_THROUGH.has('hairLock')).toBe(true)
    const d = withLocks()
    expect(partPieces(d, { kind: 'hairLock', id: locksOf(d)[0].id })).toEqual({ names: [], mayCut: false, note: LOCKS_NOT_YET })
    expect(partPieces(defaultDesign(), { kind: 'hairLock', id: 'm1' })).toBeNull()
  })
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
