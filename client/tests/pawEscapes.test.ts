import { beforeEach, describe, expect, it } from 'vitest'
import { BackSide, CapsuleGeometry, Color, ConeGeometry, Mesh, MeshStandardMaterial, SphereGeometry, type Object3D } from 'three'
import { defaultHandpaws, type HandpawDesign } from '../src/handpaws/design'
import { evalPaw, nearestPad, pawShape, toeField } from '../src/handpaws/shape'
import { buildPawMesh, REGION, type PawMesh } from '../src/handpaws/mesh'
import { escapesKey, FLIP_FOLD, flipHinge, foldYZ, hasEscapes, openPaw } from '../src/handpaws/escapes'
import { buildPawObjects, pawFurSurfaces } from '../src/handpaws/pawObjects'
import { buildHandpawPattern } from '../src/handpaws/pattern'
import { buildPawGuide } from '../src/handpaws/guide'
import { usePawUi } from '../src/components/paws/pawUi'

const base = defaultHandpaws()
const flip: HandpawDesign = { ...base, escapes: { beans: [], flip: true } }
const beans: HandpawDesign = { ...base, escapes: { beans: ['thumb', 'second'], flip: false } }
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

describe('finger escapes opened', () => {
  it('knows which designs have an escape, and keys them', () => {
    expect(hasEscapes(base)).toBe(false)
    expect(hasEscapes(flip)).toBe(true)
    expect(hasEscapes(beans)).toBe(true)
    expect(new Set([escapesKey(base), escapesKey(flip), escapesKey(beans)]).size).toBe(3)
  })

  it('folds the flip-top along a line level with where the opening meets the paw’s edge, just off the back', () => {
    const h = flipHinge(shape, base.pile)
    expect(h.y).toBeGreaterThan(shape.palmPad.y)
    expect(h.y).toBeLessThan(shape.bodyTop)
    // the palm's toe flap reaches the edge there, on one side at least, and on neither side a little lower
    const edgeAt = (side: number, y: number) => {
      let e = 0
      for (let x = 0; x < shape.hi[0]; x += 0.5) {
        if (evalPaw(shape, side * x, y, 0, true).d > 0) break
        e = side * x
      }
      return e
    }
    expect([-1, 1].some((s) => toeField(shape, edgeAt(s, h.y), h.y, true) < 0)).toBe(true)
    expect([-1, 1].every((s) => toeField(shape, edgeAt(s, h.y - 3), h.y - 3, true) >= 0)).toBe(true)
    // out from the back's surface, by a little more for long fur
    expect(evalPaw(shape, 0, h.y, h.z, true).d).toBeGreaterThan(0)
    expect(evalPaw(shape, 0, h.y, h.z - 2 - 0.2 * base.pile, true).d).toBeLessThan(0)
    expect(flipHinge(shape, 40).z).toBeGreaterThan(flipHinge(shape, 10).z)
  })

  it('turns the folded part all the way over away from the line, and curls it near the line', () => {
    const h = flipHinge(shape, base.pile)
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

  it('flip-top: the toes fold back over the back, the palm tears open along the opening, the back stays whole', () => {
    const h = flipHinge(shape, flip.pile)
    const shut = openPaw(mesh, shape, flip, 0)
    expect(Array.from(shut.mesh.positions)).toEqual(Array.from(mesh.positions))
    expect(shut.mesh.indices.length).toBe(mesh.indices.length)
    expect(shut.hand).toBe(false)

    const o = openPaw(mesh, shape, flip)
    expect(o.fold).toEqual(h)
    expect(o.hand).toBe(true)
    expect(o.flaps).toHaveLength(0)
    const m = o.mesh
    expect(m.region).toEqual(mesh.region)
    // nothing reaches up to where the toes were
    expect(maxY(m)).toBeLessThan(maxY(mesh) - 40)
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

  it('bean flaps: each lifts off its toe about its end toward the tip, over the trimmed patch, the fingertip and the slit', () => {
    const o = openPaw(mesh, shape, beans)
    expect(o.fold).toBeNull()
    expect(o.hand).toBe(false)
    expect(o.flaps.map((f) => f.toe)).toEqual(['thumb', 'second'])
    expect(o.tips.map((f) => f.toe)).toEqual(['thumb', 'second'])
    for (const f of o.flaps) {
      const pad = shape.pads.find((q) => q.toe === f.toe)!
      const [ru] = f.size
      // off the palm, out of the paw
      expect(evalPaw(shape, ...f.centre, true).d).toBeGreaterThan(0)
      expect(f.centre[2]).toBeLessThan(0)
      // still at its sewn end: past the bean's tip end, not far from it
      const tipEnd = [pad.cx + pad.oval!.u[0] * ru, pad.cy + pad.oval!.u[1] * ru]
      expect(Math.hypot(f.centre[0] - tipEnd[0], f.centre[1] - tipEnd[1])).toBeLessThan(ru + 6)
      // its axes stay square
      const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
      expect(Math.abs(dot(f.along, f.across))).toBeLessThan(1e-6)
      expect(Math.abs(dot(f.along, f.normal))).toBeLessThan(1e-6)
    }
    for (const t of o.tips) {
      const toe = shape.toes.find((q) => q.id === t.toe)!
      expect(Math.hypot(t.centre[0] - toe.x, t.centre[1] - toe.y)).toBeLessThan(toe.r)
      expect(t.size[2]).toBeGreaterThan(4)
    }
    // shut, each flap lies on its bean
    for (const f of openPaw(mesh, shape, beans, 0).flaps) {
      const pad = shape.pads.find((q) => q.toe === f.toe)!
      expect(Math.hypot(f.centre[0] - pad.cx, f.centre[1] - pad.cy)).toBeLessThan(3)
      expect(f.normal[2]).toBeLessThan(-0.5)
    }
    // under the flap beans the palm is flat and bare; the other pads are as they were
    const m = o.mesh
    let slit = 0
    for (let v = 0; v < m.region.length; v++) {
      const [x, y, z] = [m.positions[v * 3], m.positions[v * 3 + 1], m.positions[v * 3 + 2]]
      const near = nearestPad(shape, x, y)
      const onFlap = near.i > 0 && beans.escapes.beans.includes(shape.pads[near.i].toe!)
      if (m.region[v] === REGION.slit) {
        slit++
        expect(onFlap).toBe(true)
        expect(Math.abs(evalPaw(shape, x, y, z, true).d)).toBeLessThan(0.6)
      }
      if (onFlap && z < 0) expect(m.region[v]).not.toBe(REGION.pad)
    }
    expect(slit).toBeGreaterThan(20)
    expect(m.region.filter((r) => r === REGION.pad).length).toBeGreaterThan(0)
  })

  it('draws the lining inside an open flip-top, the hand out of it and the claws on the folded toes', () => {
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
  })

  it('draws the open bean flaps and fingertips, the flaps in the highlight when asked', () => {
    const o = openPaw(mesh, shape, beans)
    const objects = buildPawObjects(o.mesh, beans, { furry: true, open: o })
    expect(meshes(objects.group).filter((x) => x.geometry instanceof SphereGeometry)).toHaveLength(4)
    objects.dispose()
    const hl = buildPawObjects(o.mesh, beans, { furry: false, open: o, highlight: { regions: [], color: '#ff7a1a', flaps: true } })
    const colours = meshes(hl.group)
      .filter((x) => x.geometry instanceof SphereGeometry)
      .map((x) => (x.material as MeshStandardMaterial).color.getHexString())
    expect(colours.filter((c) => c === new Color('#ff7a1a').getHexString())).toHaveLength(2)
    hl.dispose()
  })

  it('grows strands on the folded toes their own way, and none on the trimmed patches', () => {
    const f = pawFurSurfaces(openPaw(mesh, shape, flip).mesh, flip)
    expect(f.some((s) => s.flow[1] < -0.9)).toBe(true)
    expect(f.some((s) => s.flow[1] > 0.99)).toBe(true)
    const o = openPaw(mesh, shape, beans)
    let bare = 0
    for (let t = 0; t < o.mesh.indices.length; t += 3) if ([0, 1, 2].some((k) => o.mesh.region[o.mesh.indices[t + k]] === REGION.slit)) bare++
    const furred = pawFurSurfaces(o.mesh, beans).reduce((n, s) => n + s.mesh.indices.length / 3, 0)
    const closed = pawFurSurfaces(mesh, beans).reduce((n, s) => n + s.mesh.indices.length / 3, 0)
    expect(bare).toBeGreaterThan(0)
    expect(furred).toBeLessThanOrEqual(closed)
  })
})

describe('finger escapes in the guide', () => {
  const guideFor = (d: HandpawDesign) => buildPawGuide(d, buildHandpawPattern(d, { seamAllowance: 6.35 }), 'x', 'mm')

  it('bean flaps: make them, sew the other pads, then cut the slits and sew the flaps on, with pictures of them', () => {
    const { guide, scenes } = guideFor(beans)
    const titles = guide.steps.map((s) => s.title)
    const at = (t: string) => titles.indexOf(t)
    expect(at('Make the bean flaps')).toBeGreaterThanOrEqual(0)
    expect(at('Sew the pads on')).toBeGreaterThan(at('Make the bean flaps'))
    expect(at('Cut the slits and sew the flaps on')).toBe(at('Sew the pads on') + 1)
    expect(at('Using the bean flaps')).toBeGreaterThan(at('Glove and batting'))
    expect(scenes[at('Make the bean flaps')]).toMatchObject({ escapes: 'shut', fresh: ['flaps'] })
    expect(scenes[at('Cut the slits and sew the flaps on')]).toMatchObject({ escapes: 'open', fresh: ['flaps', REGION.slit] })
    expect(scenes[at('Using the bean flaps')]).toMatchObject({ escapes: 'open', finished: true, view: 'palm' })
    // the flap beans go on in their own step
    expect(guide.steps[at('Sew the pads on')].parts.some((id) => id.startsWith('paw-bean-thumb'))).toBe(false)
    expect(guide.steps[at('Cut the slits and sew the flaps on')].parts).toEqual(['paw-bean-thumb', 'paw-bean-second'])
    const text = guide.steps[at('Glove and batting')].text.join(' ')
    expect(text).toContain('thumb and index fingertips off the glove')
  })

  it('flip-top: face the flap, hem the opening, leave it open when sewing, and how to use it', () => {
    const { guide, scenes } = guideFor(flip)
    const titles = guide.steps.map((s) => s.title)
    const at = (t: string) => titles.indexOf(t)
    expect(at('Hem the palm opening')).toBe(at('Face the toe flap') + 1)
    expect(scenes[at('Hem the palm opening')]).toMatchObject({ escapes: 'open', view: 'palm' })
    expect(guide.steps[at('Sew the back to the palm')].text.join(' ')).toContain('not sewn together')
    expect(guide.steps[at('Glove and batting')].text.join(' ')).toContain('Leave the glove free of the toes')
    expect(scenes[at('Using the flip-top')]).toMatchObject({ escapes: 'open', finished: true })
    expect(at('Using the flip-top')).toBe(titles.length - 2)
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
