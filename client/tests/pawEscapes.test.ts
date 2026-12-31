import { beforeEach, describe, expect, it } from 'vitest'
import { BackSide, CapsuleGeometry, ConeGeometry, Mesh, MeshStandardMaterial, SphereGeometry, type Object3D } from 'three'
import { defaultHandpaws, PAW_RANGES as R, sanitizeHandpaws, type FingerName, type HandpawDesign } from '../src/handpaws/design'
import { evalPaw, pawShape, toeField } from '../src/handpaws/shape'
import { buildPawMesh, REGION, type PawMesh } from '../src/handpaws/mesh'
import { escapesKey, FLIP_FOLD, flipHinge, foldYZ, handThroughHoles, hasEscapes, openPaw } from '../src/handpaws/escapes'
import { BOX_HALF, boxDistance, buttonholes, flipOpening, keepsToeBorder, openingField, openingFor, openingY, palmToeField } from '../src/handpaws/opening'
import { wearerHand } from '../src/handpaws/hand'
import { buildPawObjects, pawFurSurfaces } from '../src/handpaws/pawObjects'
import { buildHandpawPattern } from '../src/handpaws/pattern'
import { buildPawGuide } from '../src/handpaws/guide'
import { usePawUi } from '../src/components/paws/pawUi'

const base = defaultHandpaws()
const escapes = (e: Partial<HandpawDesign['escapes']>): HandpawDesign['escapes'] => ({ holes: [], flip: false, toeBorder: false, ...e })
const flip: HandpawDesign = { ...base, escapes: escapes({ flip: true }) }
const flipBorder: HandpawDesign = { ...base, escapes: escapes({ flip: true, toeBorder: true }) }
const beans: HandpawDesign = { ...base, escapes: escapes({ holes: ['thumb', 'index'] }) }
const shape = pawShape(base)
const mesh = buildPawMesh(shape, 2.2)

const maxY = (m: PawMesh) => {
  let y = -Infinity
  for (let v = 1; v < m.positions.length; v += 3) y = Math.max(y, m.positions[v])
  return y
}
const meshes = (o: Object3D) => {
  const out: Mesh[] = []
  o.traverse((x) => {
    if (x instanceof Mesh) out.push(x)
  })
  return out
}
/** Points of the palm's plane inside the paw's outline, on a grid. */
function palmGrid(p = shape, step = 1.5): [number, number][] {
  const out: [number, number][] = []
  for (let x = p.lo[0]; x <= p.hi[0]; x += step) for (let y = 0; y <= p.hi[1]; y += step) if (evalPaw(p, x, y, 0, true).d < 0) out.push([x, y])
  return out
}

describe('the flip-top’s opening', () => {
  const designs: [string, HandpawDesign][] = [
    ['default', base],
    ['small pads', { ...base, padSize: R.padSize.min, beanSize: R.beanSize.min }],
    ['short toes, wide hand', { ...base, toeLength: R.toeLength.min, hand: { length: 160, width: 105 } }],
    ['big hand', { ...base, hand: { length: R.handLength.max, width: R.handWidth.max } }],
    ['plump', { ...base, plump: R.plump.max, toeSize: R.toeSize.max }],
  ]

  it('runs between the palm pad below and the beans above, with room to sew its edges', () => {
    for (const [name, d] of designs) {
      const p = pawShape(d)
      const o = flipOpening(p, false)
      expect(o.clearance, name).toBeGreaterThan(4)
      for (const [x, y] of palmGrid(p)) {
        const f = openingField(o, x, y)
        if (p.pads[0].f(x, y) < 0) expect(f, `${name}: palm pad at ${x},${y}`).toBeGreaterThan(3)
        if (p.pads.slice(1).some((q) => q.f(x, y) < 0)) expect(f, `${name}: bean at ${x},${y}`).toBeLessThan(-3)
      }
    }
  })

  it('is one smooth hump over the palm pad, level where it meets the paw’s edges', () => {
    const o = flipOpening(shape, false)
    expect(o.rise).toBeGreaterThan(0)
    // no steeper than about 50° anywhere, and no tighter a bend than a 12 mm radius at its top
    let steepest = 0
    for (let x = -100; x < 100; x += 0.5) steepest = Math.max(steepest, Math.abs(openingY(o, x + 0.5) - openingY(o, x)) / 0.5)
    expect(steepest).toBeLessThan(1.25)
    expect(o.w ** 2 / (4 * o.rise)).toBeGreaterThan(12)
    // at the paw's edges it is at the fold line's height
    for (const side of [-1, 1]) {
      let x = 0
      while (evalPaw(shape, side * (x + 0.5), openingY(o, side * (x + 0.5)), 0, true).d < 0) x += 0.5
      expect(openingY(o, side * x), `side ${side}`).toBeCloseTo(o.h, 0)
    }
  })

  it('keeping the toe border, stays below the palm’s toe patch as well', () => {
    for (const [name, d] of designs) {
      const p = pawShape(d)
      const o = flipOpening(p, true)
      expect(o.border).toBe(true)
      expect(o.clearance, name).toBeGreaterThan(2)
      for (const [x, y] of palmGrid(p)) if (toeField(p, x, y, true) < 0) expect(openingField(o, x, y), `${name}: toe patch at ${x},${y}`).toBeLessThan(-1.5)
    }
  })

  it('is fitted once per shape, whichever copy of the shape asks', () => {
    expect(flipOpening(pawShape(base), false)).toBe(flipOpening(pawShape(base), false))
    expect(flipOpening(pawShape(base), true)).not.toBe(flipOpening(pawShape(base), false))
    expect(keepsToeBorder(flipBorder)).toBe(true)
    expect(keepsToeBorder({ ...flipBorder, toeFur: false })).toBe(false)
    expect(keepsToeBorder({ ...beans, escapes: { ...beans.escapes, toeBorder: true } })).toBe(false)
    expect(openingFor(shape, flipBorder)).toBe(flipOpening(shape, true))
  })
})

describe('buttonholes', () => {
  const all: FingerName[] = ['thumb', 'index', 'middle', 'ring', 'little']
  const every = { ...base, escapes: escapes({ holes: all }) }

  it('one for each chosen finger, across its toe just below the bean, as long as its fingertip is wide', () => {
    const holes = buttonholes(shape, every)
    expect(holes.map((h) => h.finger)).toEqual(all)
    expect(holes.map((h) => h.toe)).toEqual(['thumb', 'second', 'third', 'third', 'fourth'])
    const hand = wearerHand(every, shape)
    for (const h of holes) {
      const bean = shape.pads.find((q) => q.toe === h.toe)!
      const { u, ru } = bean.oval!
      // toward the wrist from the bean, its box clear of the bean but close to it
      const below = (bean.cx - h.c[0]) * u[0] + (bean.cy - h.c[1]) * u[1]
      expect(below, h.finger).toBeGreaterThan(ru + BOX_HALF)
      expect(below, h.finger).toBeLessThan(ru + BOX_HALF + 3)
      // across the toe
      expect(Math.abs(h.across[0] * u[0] + h.across[1] * u[1])).toBeLessThan(1e-9)
      const r = hand.fingers.find((f) => f.name === h.finger)!.bones.at(-1)!.r
      expect(h.r).toBe(r)
      expect(2 * h.half, h.finger).toBeCloseTo(2 * r + 6, 6)
      expect(h.room, h.finger).toBeGreaterThan(1)
    }
    // the middle and ring fingers share a toe: two holes side by side, the middle's on the thumb side, with fabric
    // between their boxes
    const [middle, ring] = holes.filter((h) => h.toe === 'third')
    const apart = (ring.c[0] - middle.c[0]) * middle.across[0] + (ring.c[1] - middle.c[1]) * middle.across[1]
    expect(Math.abs((ring.c[0] - middle.c[0]) * middle.u[0] + (ring.c[1] - middle.c[1]) * middle.u[1])).toBeLessThan(1e-6)
    expect(Math.abs(apart)).toBeGreaterThanOrEqual(middle.half + ring.half + 4 - 1e-6)
    expect(middle.c[0]).toBeLessThan(ring.c[0])
  })

  it('a hole lies where its finger runs, whichever toe the finger shares', () => {
    for (const pairing of ['middleRing', 'indexMiddle'] as const) {
      const d = { ...every, pairing }
      const s = pawShape(d)
      const hand = wearerHand(d, s)
      for (const h of buttonholes(s, d)) {
        const tip = hand.fingers.find((f) => f.name === h.finger)!.bones.at(-1)!
        // the finger's line passes within a fingertip's width of the hole's middle
        const dx = tip.b[0] - tip.a[0]
        const dy = tip.b[1] - tip.a[1]
        const t = Math.max(0, Math.min(1, ((h.c[0] - tip.a[0]) * dx + (h.c[1] - tip.a[1]) * dy) / (dx * dx + dy * dy)))
        const off = Math.hypot(h.c[0] - tip.a[0] - dx * t, h.c[1] - tip.a[1] - dy * t)
        expect(off, `${pairing} ${h.finger}`).toBeLessThan(2 * tip.r + 2)
      }
    }
  })

  it('with toe fur, each box sits in toe fur, off the colour seam; and there are none with a flip-top', () => {
    const holes = buttonholes(shape, every)
    for (const h of holes)
      for (const a of [-BOX_HALF, 0, BOX_HALF])
        for (let b = -h.half; b <= h.half; b += 2) {
          const x = h.c[0] + h.u[0] * a + h.across[0] * b
          const y = h.c[1] + h.u[1] * a + h.across[1] * b
          expect(boxDistance(h, x, y)).toBeLessThanOrEqual(1e-9)
          expect(palmToeField(shape, holes, x, y), `${h.finger} at ${x},${y}`).toBeLessThan(-3)
        }
    expect(buttonholes(shape, { ...every, escapes: escapes({ holes: all, flip: true }) })).toEqual([])
    expect(buttonholes(shape, base)).toEqual([])
  })

  it('reads an older design\'s buttonholes, one for each toe, as one for each of its fingers', () => {
    const old = (beans: string[], pairing = 'middleRing') => sanitizeHandpaws({ ...base, pairing, escapes: { beans, flip: false } }).escapes.holes
    expect(old(['thumb', 'second'])).toEqual(['thumb', 'index'])
    expect(old(['third'])).toEqual(['middle', 'ring'])
    expect(old(['second'], 'indexMiddle')).toEqual(['index', 'middle'])
    expect(sanitizeHandpaws({ ...base, escapes: { holes: ['ring', 'pinky', 'thumb'] } }).escapes.holes).toEqual(['thumb', 'ring'])
  })
})

describe('finger escapes opened', () => {
  it('knows which designs have an escape, and keys them', () => {
    expect(hasEscapes(base)).toBe(false)
    expect(hasEscapes(flip)).toBe(true)
    expect(hasEscapes(beans)).toBe(true)
    expect(new Set([escapesKey(base), escapesKey(flip), escapesKey(flipBorder), escapesKey(beans), escapesKey({ ...beans, toeFur: false })]).size).toBe(5)
  })

  it('folds the flip-top along a line level with the opening’s ends, just off the back', () => {
    const h = flipHinge(shape, flip)
    expect(h.y).toBe(flipOpening(shape, false).h)
    expect(flipHinge(shape, flipBorder).y).toBe(flipOpening(shape, true).h)
    // out from the back's surface, by a little more for long fur
    expect(evalPaw(shape, 0, h.y, h.z, true).d).toBeGreaterThan(0)
    expect(evalPaw(shape, 0, h.y, h.z - 2 - 0.2 * flip.pile, true).d).toBeLessThan(0)
    expect(flipHinge(shape, { ...flip, pile: 40 }).z).toBeGreaterThan(flipHinge(shape, { ...flip, pile: 10 }).z)
  })

  it('turns the folded part all the way over away from the line, and curls it near the line', () => {
    const h = flipHinge(shape, flip)
    const far = foldYZ(h, h.y + 80, h.z - 30)
    expect(far.turn).toBeCloseTo(FLIP_FOLD, 6)
    // a turn keeps the distance to the line
    expect(Math.hypot(far.y - h.y, far.z - h.z)).toBeCloseTo(Math.hypot(80, 30), 6)
    // toward the wrist and out over the back
    expect(far.y).toBeLessThan(h.y)
    expect(far.z).toBeGreaterThan(h.z)
    const near = foldYZ(h, h.y + 2, h.z)
    expect(near.turn).toBeLessThan(0.1)
    const shut = foldYZ(h, h.y + 80, h.z - 30, 0)
    expect([shut.y, shut.z]).toEqual([h.y + 80, h.z - 30])
  })

  it('flip-top shut: the paw as it is, the toe fur on the palm starting at the opening', () => {
    const o = flipOpening(shape, false)
    const shut = openPaw(mesh, shape, flip, 0)
    expect(Array.from(shut.mesh.positions)).toEqual(Array.from(mesh.positions))
    expect(shut.mesh.indices.length).toBe(mesh.indices.length)
    expect(shut.hand).toBe(false)
    const m = shut.mesh
    let toes = 0
    for (let v = 0; v < m.region.length; v++) {
      const [x, y, z] = [m.positions[v * 3], m.positions[v * 3 + 1], m.positions[v * 3 + 2]]
      if (z >= 0 || mesh.region[v] === REGION.pad || mesh.region[v] === REGION.band) {
        expect(m.region[v]).toBe(mesh.region[v])
        continue
      }
      const f = openingField(o, x, y)
      if (f < -1) expect(m.region[v], `${x},${y}`).toBe(REGION.toes)
      if (f > 1) expect(m.region[v], `${x},${y}`).toBe(REGION.fur)
      if (m.region[v] === REGION.toes) toes++
    }
    expect(toes).toBeGreaterThan(100)
    // keeping the toe border: the colours are the paw's own
    expect(openPaw(mesh, shape, flipBorder, 0).mesh.region).toEqual(mesh.region)
    // with one colour there is nothing to change
    expect(openPaw(mesh, shape, { ...flip, toeFur: false }, 0).mesh.region).toEqual(mesh.region)
  })

  it('flip-top open: the toes fold back over the back, the palm tears open along the opening, the back stays whole', () => {
    const h = flipHinge(shape, flip)
    const op = flipOpening(shape, false)
    const o = openPaw(mesh, shape, flip)
    expect(o.fold).toEqual(h)
    expect(o.hand).toBe(true)
    expect(o.tips).toHaveLength(0)
    const m = o.mesh
    // nothing reaches up to where the toes were
    expect(maxY(m)).toBeLessThan(maxY(mesh) - 40)
    // on the palm, what is above the opening turned; what is below it stayed
    for (let v = 0; v < m.region.length; v++) {
      const [x, y, z] = [mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]]
      if (z >= -3) continue
      const f = openingField(op, x, y)
      if (f < -3) expect(m.flow![v * 3 + 1], `${x},${y}`).toBeLessThan(0)
      if (f > 3) expect(m.flow![v * 3 + 1], `${x},${y}`).toBe(1)
    }
    // what turned all the way lies over the back, its fur toward the wrist
    let turned = 0
    for (let v = 0; v < m.region.length; v++) {
      if (m.flow![v * 3 + 1] > -0.9) continue
      turned++
      expect(m.positions[v * 3 + 2]).toBeGreaterThan(h.z - 2)
    }
    expect(turned).toBeGreaterThan(m.region.length * 0.15)
    // the opening: some triangles go, not many
    const kept = m.indices.length / 3
    const all = mesh.indices.length / 3
    expect(kept).toBeLessThan(all)
    expect(kept).toBeGreaterThan(all * 0.97)
    // the triangles that went were across the opening on the palm and the sides, none across the middle of the back
    const have = new Set<string>()
    for (let t = 0; t < m.indices.length; t += 3) have.add(`${m.indices[t]} ${m.indices[t + 1]} ${m.indices[t + 2]}`)
    let across = 0
    for (let t = 0; t < mesh.indices.length; t += 3) {
      const tri = [mesh.indices[t], mesh.indices[t + 1], mesh.indices[t + 2]]
      if (have.has(tri.join(' '))) {
        const turnedHere = tri.map((v) => m.flow![v * 3 + 1] < 0.999)
        if (turnedHere.some(Boolean) && !turnedHere.every(Boolean)) across++
        continue
      }
      const c = [0, 1, 2].map((k) => tri.reduce((s, v) => s + mesh.positions[v * 3 + k], 0) / 3)
      expect(Math.abs(c[0]) < 30 && c[2] > 15, `torn at ${c.map(Math.round)}`).toBe(false)
    }
    // the back bends across the fold line in one piece
    expect(across).toBeGreaterThan(20)
  })

  it('seen through, each finger out through a buttonhole curls to it, its tip out of the palm where the dome was', () => {
    const o = openPaw(mesh, shape, beans)
    const hand = wearerHand(beans, shape)
    const curled = handThroughHoles(hand, o.tips)
    for (const f of curled.fingers) {
      const t = o.tips.find((q) => q.finger === f.name)
      const before = hand.fingers.find((g) => g.name === f.name)!
      if (!t) {
        expect(f).toBe(before)
        continue
      }
      const end = f.bones.at(-1)!.b
      // out of the palm along its normal, inside the dome
      const out = (end[0] - t.centre[0]) * t.normal[0] + (end[1] - t.centre[1]) * t.normal[1] + (end[2] - t.centre[2]) * t.normal[2]
      expect(out, f.name).toBeGreaterThan(0)
      expect(out, f.name).toBeLessThanOrEqual(t.size[2] + 1e-9)
      expect(Math.hypot(end[0] - t.centre[0], end[1] - t.centre[1], end[2] - t.centre[2]), f.name).toBeLessThan(t.size[2] + 1)
      // it starts at its knuckle as before
      expect(f.bones[0].a).toEqual(before.bones[0].a)
    }
    expect(handThroughHoles(hand, [])).toBe(hand)
    // seen through, the hand's own fingertips stand in for the domes
    const see = buildPawObjects(o.mesh, beans, { furry: false, open: o, seeThrough: true })
    expect(meshes(see.group).filter((x) => x.geometry instanceof SphereGeometry)).toHaveLength(0)
    see.dispose()
  })

  it('buttonholes: a dark slit under each bean, gaping round the fingertip pushed out through it when open', () => {
    const holes = buttonholes(shape, beans)
    const slits = (m: PawMesh) => m.region.filter((r) => r === REGION.slit).length
    const shut = openPaw(mesh, shape, beans, 0)
    const o = openPaw(mesh, shape, beans)
    expect(o.fold).toBeNull()
    expect(o.hand).toBe(false)
    expect(shut.tips).toHaveLength(0)
    expect(o.tips.map((t) => t.finger)).toEqual(['thumb', 'index'])
    expect(o.tips.map((t) => t.toe)).toEqual(['thumb', 'second'])
    expect(slits(shut.mesh)).toBeGreaterThan(4)
    expect(slits(o.mesh)).toBeGreaterThan(2 * slits(shut.mesh))
    // the surface stays where it was; the slits are on the palm, along the buttonholes
    expect(Array.from(o.mesh.positions)).toEqual(Array.from(mesh.positions))
    for (let v = 0; v < o.mesh.region.length; v++) {
      if (o.mesh.region[v] !== REGION.slit) continue
      const [x, y, z] = [mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]]
      expect(z).toBeLessThan(0)
      expect(Math.min(...holes.map((h) => boxDistance(h, x, y))), `${x},${y}`).toBeLessThan(12)
    }
    for (const t of o.tips) {
      const h = holes.find((q) => q.toe === t.toe)!
      expect(Math.hypot(t.centre[0] - h.c[0], t.centre[1] - h.c[1])).toBeLessThan(1)
      // out of the palm
      expect(t.normal[2]).toBeLessThan(-0.5)
      expect(t.size[2]).toBeGreaterThan(8)
      expect(t.size[1]).toBeLessThan(h.half)
    }
    // the toe fur reaches round the boxes; the pads stay pads
    for (let v = 0; v < o.mesh.region.length; v++) {
      const [x, y, z] = [mesh.positions[v * 3], mesh.positions[v * 3 + 1], mesh.positions[v * 3 + 2]]
      if (z >= 0 || mesh.normals[v * 3 + 2] > 0.3 || mesh.region[v] !== REGION.fur) continue
      if (palmToeField(shape, holes, x, y) < -1) expect([REGION.toes, REGION.slit]).toContain(o.mesh.region[v])
    }
    expect(o.mesh.region.filter((r) => r === REGION.pad).length).toBe(mesh.region.filter((r) => r === REGION.pad).length)
  })

  it('draws the lining only inside an open flip-top, the hand out of it and the claws on the folded toes', () => {
    const d = { ...flip, claws: true }
    const o = openPaw(mesh, shape, d)
    const objects = buildPawObjects(o.mesh, d, { furry: false, open: o })
    const all = meshes(objects.group)
    expect(all.some((x) => (x.material as MeshStandardMaterial).side === BackSide)).toBe(true)
    expect(all.filter((x) => x.geometry instanceof CapsuleGeometry).length).toBeGreaterThanOrEqual(6)
    const claws = all.filter((x) => x.geometry instanceof ConeGeometry)
    expect(claws).toHaveLength(4)
    for (const c of claws) {
      expect(c.position.y).toBeLessThan(o.fold!.y)
      expect(c.position.z).toBeGreaterThan(o.fold!.z)
    }
    objects.dispose()
    // see-through: the view draws the hand itself, and the faint paw needs no lining
    const see = buildPawObjects(o.mesh, d, { furry: false, open: o, seeThrough: true })
    const seen = meshes(see.group)
    expect(seen.some((x) => x.geometry instanceof CapsuleGeometry)).toBe(false)
    expect(seen.some((x) => (x.material as MeshStandardMaterial).side === BackSide)).toBe(false)
    see.dispose()
    // shut: no lining, no hand
    const s = openPaw(mesh, shape, d, 0)
    const closed = meshes(buildPawObjects(s.mesh, d, { furry: false, open: s }).group)
    expect(closed.some((x) => (x.material as MeshStandardMaterial).side === BackSide)).toBe(false)
    expect(closed.some((x) => x.geometry instanceof CapsuleGeometry)).toBe(false)
  })

  it('draws the fingertips out of open buttonholes, and none when shut', () => {
    const o = openPaw(mesh, shape, beans)
    const objects = buildPawObjects(o.mesh, beans, { furry: true, open: o })
    expect(meshes(objects.group).filter((x) => x.geometry instanceof SphereGeometry)).toHaveLength(2)
    objects.dispose()
    const s = openPaw(mesh, shape, beans, 0)
    expect(meshes(buildPawObjects(s.mesh, beans, { furry: false, open: s }).group).filter((x) => x.geometry instanceof SphereGeometry)).toHaveLength(0)
  })

  it('grows strands on the folded toes their own way, and none in the slits', () => {
    const f = pawFurSurfaces(openPaw(mesh, shape, flip).mesh, flip)
    expect(f.some((s) => s.flow[1] < -0.9)).toBe(true)
    expect(f.some((s) => s.flow[1] > 0.99)).toBe(true)
    const o = openPaw(mesh, shape, beans)
    let bare = 0
    for (let t = 0; t < o.mesh.indices.length; t += 3) if ([0, 1, 2].some((k) => o.mesh.region[o.mesh.indices[t + k]] === REGION.slit)) bare++
    const furred = pawFurSurfaces(o.mesh, beans).reduce((n, s) => n + s.mesh.indices.length / 3, 0)
    const closed = pawFurSurfaces(mesh, beans).reduce((n, s) => n + s.mesh.indices.length / 3, 0)
    expect(bare).toBeGreaterThan(0)
    // the slits' triangles go bare (some were bare already, touching a pad)
    expect(furred).toBeLessThan(closed)
    expect(furred).toBeGreaterThanOrEqual(closed - bare)
  })
})

describe('finger escapes in the pattern', () => {
  const SA = 6.35
  const sides = (p: ReturnType<typeof buildHandpawPattern>) => {
    const m = new Map<string, number[]>()
    for (const [k, len] of Object.entries(p.edges)) m.set(k.split(' ')[0], [...(m.get(k.split(' ')[0]) ?? []), len])
    return m
  }
  // As in the handpaw tests, but where a cut meets the rim at a shallow angle the piece's outline cuts the corner off a
  // little (the zero lines of the two fields run within a grid cell of each other for a few millimetres), shortening
  // its edges on both sides of the corner. The side seams between a flip-top's flap and the back have such a corner at
  // each of their four ends: up to about 1.2 mm each.
  const agree = (ls: number[]) => ls.length === 2 && Math.abs(ls[0] - ls[1]) <= Math.max(5, 0.02 * Math.min(ls[0], ls[1]))

  it('flip-top: the palm cut along the opening, its edges hemmed and faced, the holds marked', () => {
    const p = buildHandpawPattern(flip, { seamAllowance: SA })
    const palm = p.pieces.find((q) => q.id === 'paw-palm')!
    const flap = p.pieces.find((q) => q.id === 'paw-palm-toes')!
    expect(flap.name).toBe('Palm toe flap')
    expect(flap.color).toBe(base.colors.toes)
    expect(p.pieces.some((q) => q.id === 'paw-flap-facing')).toBe(true)
    expect(palm.labels.map((l) => l.text)).toEqual(expect.arrayContaining(['open: hem', 'strap', 'strap', 'thumb loop']))
    expect(palm.labels.filter((l) => l.text === 'strap')).toHaveLength(2)
    expect(flap.labels.some((l) => l.text === 'faced edge')).toBe(true)
    // all the beans are on the flap, the palm pad below the opening
    expect(palm.guides.length).toBeGreaterThanOrEqual(1)
    expect(flap.guides.length).toBe(4)
    // two magnets in the toe tips and two on the back where they land
    const magnets = p.pieces.filter((q) => q.id.startsWith('paw-back')).flatMap((q) => q.labels.filter((l) => l.text === 'magnet'))
    expect(magnets).toHaveLength(4)
    // a short seam on each side where the flap meets the back's body fur, besides the sides and the tips
    expect(p.seams.map((s) => `${s.a}/${s.b}`)).toEqual(['Back/Palm', 'Back toes/Palm toe flap', 'Back/Palm toe flap', 'Back/Back toes', 'Back and palm/Cuff band'])
    for (const [letter, ls] of sides(p)) expect(agree(ls), letter).toBe(true)
    expect(p.notes).toEqual([])
  })

  it('flip-top keeping the toe border: a strip of body fur between the opening and the toe seam', () => {
    const p = buildHandpawPattern(flipBorder, { seamAllowance: SA })
    expect(p.pieces.map((q) => q.id)).toEqual(expect.arrayContaining(['paw-palm', 'paw-palm-flap', 'paw-palm-toes', 'paw-flap-facing']))
    const strip = p.pieces.find((q) => q.id === 'paw-palm-flap')!
    expect(strip.color).toBe(base.colors.fur)
    expect(strip.labels.some((l) => l.text === 'faced edge')).toBe(true)
    expect(p.pieces.find((q) => q.id === 'paw-palm-toes')!.name).toBe('Palm toes')
    expect(p.seams.some((s) => s.a === 'Palm flap' && s.b === 'Palm toes')).toBe(true)
    for (const [letter, ls] of sides(p)) expect(agree(ls), letter).toBe(true)
  })

  it('buttonholes: a box and slit under each chosen bean, the beans cut as usual', () => {
    const p = buildHandpawPattern(beans, { seamAllowance: SA })
    for (const id of ['thumb', 'second', 'third']) expect(p.pieces.find((q) => q.id === `paw-bean-${id}`)!.quantity).toBe(2)
    // in the toe fur round the beans
    expect(p.pieces.find((q) => q.id === 'paw-palm-toes')!.labels.filter((l) => l.text === 'slit')).toHaveLength(2)
    const one = buildHandpawPattern({ ...beans, toeFur: false }, { seamAllowance: SA })
    expect(one.pieces.find((q) => q.id === 'paw-palm')!.labels.filter((l) => l.text === 'slit')).toHaveLength(2)
    for (const [letter, ls] of sides(p)) expect(agree(ls), letter).toBe(true)
    expect(p.notes).toEqual([])
  })

  it('the seams match on both sides with the escapes at the extremes of the ranges', () => {
    const cases: Partial<HandpawDesign>[] = [
      { hand: { length: R.handLength.min, width: R.handWidth.min }, plump: R.plump.min },
      { hand: { length: R.handLength.max, width: R.handWidth.max }, plump: R.plump.max },
      { toeLength: R.toeLength.min, sideToes: R.sideToes.min, toeSize: R.toeSize.min, pairing: 'indexMiddle' },
      { toeLength: R.toeLength.max, sideToes: R.sideToes.max, toeSize: R.toeSize.max },
    ]
    for (const c of cases)
      for (const e of [escapes({ flip: true }), escapes({ flip: true, toeBorder: true }), escapes({ holes: ['thumb', 'index', 'middle', 'ring', 'little'] })]) {
        const p = buildHandpawPattern({ ...base, ...c, escapes: e }, { seamAllowance: SA })
        const s = sides(p)
        expect([...s.keys()].sort(), JSON.stringify([c, e])).toEqual(p.seams.map((q) => q.label).sort())
        for (const [letter, ls] of s) expect(agree(ls), `${JSON.stringify([c, e])} ${letter}: ${ls.map(Math.round).join('/')}`).toBe(true)
      }
  }, 60_000)

  it('warns when a buttonhole or the opening has little room', () => {
    const big = { ...base, padSize: R.padSize.max, beanSize: R.beanSize.max }
    const d = { ...big, escapes: escapes({ holes: ['thumb', 'index', 'little'] as FingerName[] }) }
    const cramped = buttonholes(pawShape(d), d)
      .filter((h) => h.room < 1)
      .map((h) => h.finger)
    expect(cramped).toContain('little')
    expect(buildHandpawPattern(d, { seamAllowance: SA }).notes.join(' ')).toContain(`room round the ${cramped.join(', ').replace(/, ([^,]*)$/, ' and $1')} buttonhole`)
  })
})

describe('finger escapes in the guide', () => {
  const guideFor = (d: HandpawDesign) => buildPawGuide(d, buildHandpawPattern(d, { seamAllowance: 6.35 }), 'x', 'mm')

  it('buttonholes: sew them before the pads go on, then how to use them', () => {
    const { guide, scenes } = guideFor(beans)
    const titles = guide.steps.map((s) => s.title)
    const at = (t: string) => titles.indexOf(t)
    expect(at('Sew the buttonholes')).toBeGreaterThan(at('Join the palm toes'))
    expect(at('Sew the pads on')).toBe(at('Sew the buttonholes') + 1)
    expect(at('Using the buttonholes')).toBeGreaterThan(at('Glove and batting'))
    expect(scenes[at('Sew the buttonholes')]).toMatchObject({ view: 'palm', fresh: [REGION.slit] })
    expect(scenes[at('Using the buttonholes')]).toMatchObject({ escapes: 'open', finished: true, view: 'palm' })
    expect(guide.steps[at('Sew the buttonholes')].parts).toEqual(['paw-palm-toes'])
    // every pad goes on in the usual step
    expect(guide.steps[at('Sew the pads on')].parts).toEqual(expect.arrayContaining(['paw-bean-thumb', 'paw-bean-second']))
    expect(guide.steps[at('Glove and batting')].text.join(' ')).toContain('thumb and index fingertips off the glove')
    expect(guide.materials.some((m) => /magnet/i.test(m.what))).toBe(false)
    expect(guide.materials.some((m) => /stabilizer/i.test(m.what))).toBe(true)
  })

  it('flip-top: face the flap, hem the opening, magnets, strap and thumb loop, then leave it open when sewing', () => {
    const { guide, scenes } = guideFor(flip)
    const titles = guide.steps.map((s) => s.title)
    const at = (t: string) => titles.indexOf(t)
    expect(at('Hem the palm opening')).toBe(at('Face the flap') + 1)
    expect(scenes[at('Hem the palm opening')]).toMatchObject({ escapes: 'open', view: 'palm' })
    expect(at('The magnets')).toBeGreaterThan(at('Hem the palm opening'))
    expect(at('Sew the back to the palm')).toBe(at('The hand strap and thumb loop') + 1)
    const sew = guide.steps[at('Sew the back to the palm')].text.join(' ')
    expect(sew).toContain('not sewn together')
    expect(sew).toMatch(/seam C where the flap meets them/)
    expect(guide.steps[at('The hand strap and thumb loop')].text.join(' ')).toMatch(/Seam A catches the ends/)
    const glove = guide.steps[at('Glove and batting')].text.join(' ')
    expect(glove).toContain('tack the glove inside the paw')
    expect(glove).toContain('Leave the glove free of the toes')
    expect(scenes[at('Using the flip-top')]).toMatchObject({ escapes: 'open', finished: true })
    expect(at('Using the flip-top')).toBe(titles.length - 2)
    expect(guide.materials.find((m) => /magnets/.test(m.what))!.amount).toBe('8 (4 per paw)')
    expect(guide.materials.find((m) => /elastic/.test(m.what))!.note).toMatch(/hand straps/)
    expect(guide.materials.find((m) => /gloves/.test(m.what))!.note).toMatch(/Fingerless/)
  })

  it('flip-top keeping the toe border: the flap is joined first, then faced', () => {
    const { guide } = guideFor(flipBorder)
    const titles = guide.steps.map((s) => s.title)
    const join = guide.steps[titles.indexOf('Join the palm toes')]
    expect(join.parts).toEqual(['paw-palm-flap', 'paw-palm-toes'])
    expect(join.text.join(' ')).toContain('Pin Palm toes to Palm flap')
    expect(titles.indexOf('Face the flap')).toBeGreaterThan(titles.indexOf('Join the palm toes'))
    expect(guide.steps[titles.indexOf('Face the flap')].parts).toEqual(['paw-palm-flap', 'paw-palm-toes', 'paw-flap-facing'])
  })

  it('no escapes: every picture shows the paw shut', () => {
    expect(guideFor(base).scenes.every((s) => !s.escapes)).toBe(true)
  })
})

describe('the open switch', () => {
  beforeEach(() => usePawUi.setState({ category: 'size', open: false }))

  it('opens the escapes on the way into the Grip panel and shuts them on the way out', () => {
    const ui = () => usePawUi.getState()
    ui().setCategory('grip')
    expect(ui().open).toBe(true)
    ui().setCategory('size')
    expect(ui().open).toBe(false)
    // elsewhere it stays as it was set
    ui().setOpen(true)
    ui().setCategory('toes')
    expect(ui().open).toBe(true)
    ui().setCategory('grip', 'grip')
    ui().setOpen(false)
    ui().setCategory('grip')
    expect(ui().open).toBe(false)
  })
})

describe('the bend slider', () => {
  it('keeps the preview bend between straight and fully bent, whatever panel is open', () => {
    const ui = () => usePawUi.getState()
    ui().setBend(0.4)
    expect(ui().bend).toBe(0.4)
    ui().setCategory('size')
    ui().setCategory('grip')
    expect(ui().bend).toBe(0.4)
    ui().setBend(1.7)
    expect(ui().bend).toBe(1)
    ui().setBend(-1)
    expect(ui().bend).toBe(0)
  })
})
