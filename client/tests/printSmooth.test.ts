import { describe, expect, it } from 'vitest'
import { inflateRawSync } from 'node:zlib'
import polygonClipping, { type Polygon } from 'polygon-clipping'
import { buildPrint, type PrintSettingsLike } from '../src/print/buildPrint'
import { smoothSurface, smoothingParams, taubin } from '../src/print/smooth'
import { deflateEntries, zip } from '../src/print/files'
import { printZip } from '../src/print/runPrint'
import { isWatertight, thicken, triangleDistance, type Solid } from '../src/print/solid'
import { HALF_DOMAIN } from '../src/render/splitHead'
import type { Design } from '../src/model/design'
import { loadStyledPresets } from './presetLoader'
import { bedFlatness, deviation, facets, nearOutline, openings, plainSurface, printRegions, shell, symmetry, truthDistance, volumeOf, wallVsOff } from './printChecks'

const NORMAL = { boundary: 4, interior: 6 }
const SMOOTH = smoothingParams('smooth', 'normal')!
const STORE: PrintSettingsLike = { wall: 2.4, bed: [220, 220, 250], split: true, resolution: 'normal', inset: 0, includeEars: true, includeEyes: true, jawHinge: 'bolt' }
const BASES = (['toony', 'realistic'] as const).flatMap((style) => loadStyledPresets(style).map((p) => ({ name: `${style} ${p.id}`, design: p.design })))

function design(name: string, feat: Partial<Design['features']>): Design {
  const d = structuredClone(BASES.find((b) => b.name === name)!.design)
  d.features = { ...d.features, baseType: 'printed', ...feat }
  return d
}

describe('print smoothing: the smoother', () => {
  it('does not spread a non-finite vertex to its neighbours', () => {
    const N = 21
    const pos = new Float64Array(3 * N * N)
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) pos.set([c, r, Math.sin(c) * 0.2], 3 * (r * N + c))
    pos[3 * (10 * N + 10) + 2] = NaN
    const idx: number[] = []
    for (let r = 0; r < N - 1; r++)
      for (let c = 0; c < N - 1; c++) {
        const a = r * N + c
        idx.push(a, a + 1, a + N + 1, a, a + N + 1, a + N)
      }
    taubin(pos, Uint32Array.from(idx), N * N, Int32Array.from({ length: N * N }, (_, i) => i), () => false, { iterations: 20, fade: 1 })
    let bad = 0
    for (let i = 0; i < N * N; i++) if (!Number.isFinite(pos[3 * i] + pos[3 * i + 1] + pos[3 * i + 2])) bad++
    expect(bad).toBe(1)
  })

  // an ellipsoid with the head's parameterisation: u = 0..pi around the left half (x = 0 at both ends), v = 0..1 pole to pole
  const A = 80,
    B = 100,
    C = 140
  const ell = {
    evalUV(u: number, v: number): [number, number, number] {
      const s = Math.sin(Math.PI * v)
      return [-A * s * Math.sin(u), B * s * Math.cos(u), C * Math.cos(Math.PI * v)]
    },
  }
  const eye: Polygon = [Array.from({ length: 25 }, (_, k) => [1.1 + 0.12 * Math.cos((2 * Math.PI * k) / 24), 0.3 + 0.12 * Math.sin((2 * Math.PI * k) / 24)] as [number, number])]
  const neck: Polygon = [[[-0.1, 0.8], [3.3, 0.8], [3.3, 1.1], [-0.1, 1.1], [-0.1, 0.8]]]
  const geomL = polygonClipping.difference(HALF_DOMAIN, eye, neck)

  it('remeshes finely and smooths without shrinking, keeping the openings, the centre line and the symmetry', () => {
    const off = plainSurface(ell, geomL, NORMAL)
    const S = smoothSurface(ell, geomL, NORMAL, SMOOTH)
    const sm = S.solid
    expect(smoothSurface(ell, geomL, NORMAL, SMOOTH).solid.positions).toEqual(sm.positions)
    // the outlines of the openings are where they were
    const op = openings(off, sm)
    expect(op.loops).toBe(op.loopsRef)
    expect(op.off).toBeLessThan(1e-6)
    expect(op.missing).toBeLessThan(1e-6)
    // exactly symmetric, the centre line exactly on x = 0
    const sy = symmetry(sm)
    expect(sy.centre).toBeGreaterThan(20)
    expect(sy.offCentre).toBe(0)
    expect(sy.unmirrored).toBe(0)
    // on the ellipsoid (signed radial distance), and no shrinking on average
    const n = sm.positions.length / 3
    let signed = 0,
      worst = 0
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [sm.positions[3 * i], sm.positions[3 * i + 1], sm.positions[3 * i + 2]]
      const d = Math.hypot(x, y, z) * (1 - 1 / Math.hypot(x / A, y / B, z / C))
      signed += d / n
      worst = Math.max(worst, Math.abs(d))
    }
    expect(worst).toBeLessThan(0.05)
    expect(signed).toBeGreaterThan(-0.005)
    expect(signed).toBeLessThan(0.03)
    // finer, and no sharp facets (the unsmoothed mesh has a fan of slivers at the pole)
    expect(n).toBeGreaterThan(4 * (off.positions.length / 3))
    const fs = facets(sm.positions, sm.indices)
    expect(fs.degenerate).toBe(0)
    expect(fs.maxDihedral).toBeLessThan(10)
    expect(fs.maxDihedral).toBeLessThan(facets(off.positions, off.indices).maxDihedral)
    // a closed, outward shell once the wall is added
    const sh = shell(sm, 2.4, 0, S.offset)
    expect(sh.watertight).toBe(true)
    expect(sh.volume).toBeGreaterThan(0)
  }, 30000)
})

describe('print smoothing on every base (head and jaw surfaces at the default level; flat eyes, moving jaw)', () => {
  it.each(BASES.map((b) => [b.name] as const))('%s', (name) => {
    const d = design(name, { movingJaw: true, eyeStyle: 'flat' })
    const R = printRegions(d)
    const truth = truthDistance(R.model)
    for (const geomL of [R.headL, R.jawL]) {
      if (!geomL) continue
      const off = plainSurface(R.model, geomL, NORMAL)
      const S = smoothSurface(R.model, geomL, NORMAL, SMOOTH)
      const sm = S.solid
      // openings: eyes, neck, jaw and hinge holes keep their outline (the flat lens, sockets, jaw and bosses fit them)
      const op = openings(off, sm)
      expect(op.loops, name).toBe(op.loopsRef)
      expect(op.off, name).toBeLessThan(0.05)
      expect(op.missing, name).toBeLessThan(0.05)
      // centre line on x = 0, mirror symmetric (the halves are glued edge to edge)
      const sy = symmetry(sm)
      expect(sy.offCentre, name).toBe(0)
      expect(sy.unmirrored, name).toBe(0)
      // the flat eye beds stay flat (the flat lens sits against them)
      expect(bedFlatness(R.model, sm.positions).max, name).toBeLessThan(1e-6)
      // close to the model's surface, not shrunk, and next to the openings hardly moved
      const dv = deviation(truth, sm.positions, nearOutline(sm, 2))
      expect(dv.signed, name).toBeGreaterThan(-0.005)
      expect(dv.mean, name).toBeLessThan(0.05)
      expect(dv.max, name).toBeLessThan(1.5)
      expect(dv.maxMasked, name).toBeLessThan(0.5)
      // the shell: closed, outward, no degenerate triangles, no smaller, no sharper facets than without smoothing
      // (that mesh's worst are folded slivers)
      const s = shell(sm, 2.4, 0, S.offset)
      const o = shell(off, 2.4)
      expect(s.watertight, name).toBe(o.watertight)
      // the volume as printed, with the wall floor: without it the wall, offset along the unsmoothed shell's
      // directions, is thinner across the grooves the fine mesh follows and the coarse one bridges (what the floor
      // is for; toony cat jaw: 0.9989 x Off's without the floor, 1.001 with it, 1.004 offset along its own normals)
      const fl = shell(sm, 2.4, 0, S.offset, S.wallFloor(2.4, 0))
      const vol = volumeOf(fl.solid.positions, fl.solid.indices)
      expect(vol, name).toBeGreaterThan(0.999 * o.volume)
      expect(vol, name).toBeLessThan(1.03 * o.volume)
      expect(s.degenerate, name).toBe(0)
      expect(s.outer.maxDihedral, name).toBeLessThan(Math.max(60, o.outer.maxDihedral + 20))
      // the inside: no triangle turned over away from the openings, no more self-intersections than without
      // smoothing (give or take the finer mesh at the same crossings beside an opening), the wall as thick
      innerAsGood(name, s, o)
      // and so is the shell as printed, with the wall floor; its openings' inner edges no deeper than the read-me says
      innerAsGood(`${name} with the floor`, fl, o)
      expect(fl.degenerate, name).toBe(0)
      rimDepth(name, off, o.solid, sm, fl.solid)
    }
  }, 60000)
})

/**
 * The inner edges of the openings (the inner layer's outlines) of the printed shell `sh` against those of the shell
 * without smoothing `o`: the wall floor pushes inner vertices deeper, an opening's rim face too, by at most "about
 * 0.8 mm" (README, the ZIP's read-me): the jaw fits the head's jaw opening, the eye parts the eye openings.
 */
function rimDepth(name: string, off: Solid, o: Solid, surface: Solid, sh: Solid) {
  const op = openings(layerOf(off, o, 1), layerOf(surface, sh, 1))
  expect(op.loops, name).toBe(op.loopsRef)
  expect(op.off, name).toBeLessThan(0.8)
  expect(op.missing, name).toBeLessThan(0.8)
}

function innerAsGood(name: string, s: ReturnType<typeof shell>, o: ReturnType<typeof shell>, turned = 0, wall = 2.4, beside = 0) {
  expect(s.turnedAway, name).toBeLessThanOrEqual(o.turnedAway + turned)
  // (and beside the openings: the rim keeps its own depth, its neighbours do not step down from it)
  expect(s.turned - s.turnedAway, name).toBeLessThanOrEqual(o.turned - o.turnedAway + beside)
  // (+4, a residual: at extra without an inset the realistic cat's, toony husky's and toony dragon's heads have up to
  // two mirrored pairs of pleats in the outer surface 1-2 mm from an opening, where the shell without smoothing has
  // none; they share no corner, so the crease rounding's fold guard, which looks at neighbouring triangles, does not
  // see them; the safety net allows 8)
  expect(s.selfIntersections, name).toBeLessThanOrEqual(o.selfIntersections + 4)
  expect(s.wall.min, name).toBeGreaterThan(Math.min(o.wall.min, 0.9 * wall) - 0.1)
}

describe('print smoothing with an inset (the wall offset along the unsmoothed shell\'s directions, then untangled)', () => {
  // the tightest inset curves at the default level, and the worst cases of a sweep over all bases at both levels and
  // insets 0, 3 and 6 (lip pads, cat at extra; dragon at extra inset 6; husky at inset 3; jaw opening, otter at extra;
  // the feathering's ceiling beside the jaw's openings, toony cat at extra inset 6).
  // Last column: inner triangles turned over beyond the shell without smoothing allowed, one mirrored pair, inside the
  // wall at an inset, where the wall floor pushes the inner layer past a concave crease's focal distance (the shell
  // without smoothing turns 6 there on the dragon): a gentler fade of the floor's pushes (FEATHER 0.1) turns none on
  // the husky but 10 on the dragon, a steeper one the reverse
  it.each([
    ['toony wolf', 'smooth', [3, 6], 0],
    ['toony fox', 'smooth', [3, 6], 0],
    ['realistic wolf', 'smooth', [3, 6], 0],
    ['realistic dragon', 'smooth', [3, 6], 0],
    ['realistic husky', 'smooth', [3], 2],
    ['realistic dragon', 'extra', [6], 2],
    ['realistic cat', 'extra', [0, 3, 6], 0],
    ['realistic otter', 'extra', [0, 6], 0],
    ['toony cat', 'extra', [6], 0],
  ] as const)('%s at %s, insets %j', (name, level, insets, turned) => insetCase(name, level, insets, turned), 60000)

  // at Draft detail with a 5 mm wall the wall floor pushes inner vertices beside the head's jaw opening most of a wall
  // deeper; without an inset their neighbours follow them down (66 inner triangles turned over when the openings'
  // ceiling held them, 4 without smoothing), but the rim keeps its depth, and two mirrored pairs of triangles beside
  // it turn (the safety net allows two pairs); at an inset of 6 mm the pushes right beside the rim turn many inner
  // triangles over, and the safety net prints that head without smoothing, with a warning
  it('realistic fox at extra, Draft detail, 5 mm wall, insets [0, 6] (the head unsmoothed at 6)', () => insetCase('realistic fox', 'extra', [0, 6], 0, 'draft', 5, [6], 4), 180000)
})

const DRAFT = { boundary: 6, interior: 10 }

/** `falls`: the insets at which the head comes out worse than without smoothing, so that the safety net prints it unsmoothed. */
function insetCase(name: string, level: 'smooth' | 'extra', insets: readonly number[], turned: number, resolution: 'normal' | 'draft' = 'normal', wall = 2.4, falls: number[] = [], beside = 0) {
  const d = design(name, { movingJaw: true, eyeStyle: 'flat' })
  const R = printRegions(d, wall)
  for (const [geomL, head] of [[R.headL, true], [R.jawL, false]] as const) {
    if (!geomL) continue
    const res = resolution === 'draft' ? DRAFT : NORMAL
    const off = plainSurface(R.model, geomL, res)
    const S = smoothSurface(R.model, geomL, res, smoothingParams(level, resolution)!)
    for (const inset of insets) {
      // both layers' outlines stay where they are without smoothing (the lens, sockets, jaw lip and bosses fit them)
      const o = thicken(off, wall, inset)
      const sm = thicken(S.solid, wall, inset, S.offset)
      for (const layer of [0, 1]) {
        const op = openings(layerOf(off, o, layer), layerOf(S.solid, sm, layer))
        expect(op.loops, `${name} inset ${inset}`).toBe(op.loopsRef)
        expect(op.off, `${name} inset ${inset}`).toBeLessThan(0.05)
        expect(op.missing, `${name} inset ${inset}`).toBeLessThan(0.05)
      }
      // with the wall floor (as buildPrint thickens): the outer layer is the same; inner vertices only go deeper,
      // along their own direction (so a rim keeps its outline's footprint)
      const floor = S.wallFloor(wall, inset)
      const fl = thicken(S.solid, wall, inset, S.offset, floor)
      const n = S.solid.positions.length / 3
      expect(fl.positions.slice(0, 3 * n), `${name} inset ${inset}`).toEqual(sm.positions.slice(0, 3 * n))
      let across = 0,
        up = 0
      for (let i = 0; i < n; i++) {
        const m = [0, 1, 2].map((k) => fl.positions[3 * (n + i) + k] - sm.positions[3 * (n + i) + k])
        const d = [0, 1, 2].map((k) => S.offset[3 * i + k])
        const l = Math.hypot(d[0], d[1], d[2]) || 1
        const along = (m[0] * d[0] + m[1] * d[1] + m[2] * d[2]) / l
        across = Math.max(across, Math.hypot(m[0] - (along * d[0]) / l, m[1] - (along * d[1]) / l, m[2] - (along * d[2]) / l))
        up = Math.max(up, along)
      }
      expect(across, `${name} inset ${inset}`).toBeLessThan(1e-6)
      expect(up, `${name} inset ${inset}`).toBeLessThan(1e-9)
      const s = shell(S.solid, wall, inset, S.offset, floor)
      const so = shell(off, wall, inset)
      expect(s.watertight, name).toBe(true)
      if (head && falls.includes(inset)) {
        expect(s.turnedAway, `${name} inset ${inset}`).toBeGreaterThan(so.turnedAway + 4)
        const r = buildPrint(d, { ...STORE, resolution, wall, inset, smoothing: level })
        expect(r.warnings.filter((w) => w.startsWith('Smoothing was skipped for the head')), `${name} inset ${inset}`).toHaveLength(1)
        continue
      }
      innerAsGood(`${name} inset ${inset}`, s, so, turned, wall, beside)
      expect(s.degenerate, `${name} inset ${inset}`).toBeLessThanOrEqual(so.degenerate)
      rimDepth(`${name} inset ${inset}`, off, so.solid, S.solid, s.solid)
    }
  }
}


describe('print smoothing keeps the wall', () => {
  // the jaws that came out thinner than without smoothing (the fine outer layer bends toward the inner one in the
  // lower-lip groove under the rim and at the mouth corners), at every inset
  it.each(['toony rabbit', 'toony cat', 'realistic rabbit'].map((n) => [n] as const))('%s jaw: nowhere thinner than without smoothing at the same spot', (name) => {
    for (const inset of [0, 3, 6]) {
      const R = printRegions(design(name, { movingJaw: true, eyeStyle: 'flat' }), 2.4, inset)
      const off = plainSurface(R.model, R.jawL!, NORMAL)
      const S = smoothSurface(R.model, R.jawL!, NORMAL, SMOOTH)
      const sm = thicken(S.solid, 2.4, inset, S.offset, S.wallFloor(2.4, inset))
      const w = wallVsOff(off, thicken(off, 2.4, inset), S.solid, sm)
      expect(w.worst, `${name} inset ${inset}`).toBeLessThan(0.05)
      expect(w.short, `${name} inset ${inset}`).toBe(0)
      expect(w.min, `${name} inset ${inset}`).toBeGreaterThan(w.minOff - 0.05)
      expect(isWatertight(sm), `${name} inset ${inset}`).toBe(true)
    }
  }, 120000)

  // at Draft detail (10 mm chords) and with a thin wall, the smoothed surface lies up to ~4 mm from the unsmoothed
  // one's chords on tight curves (the dragons' brows, the rabbit's mouth corners): further than a wall
  it.each([
    ['realistic dragon', 'head', 'draft', 'extra', 2.4],
    ['toony dragon', 'head', 'draft', 'smooth', 2.4],
    ['realistic dragon', 'head', 'normal', 'smooth', 1.2],
    ['toony rabbit', 'jaw', 'normal', 'smooth', 1.2],
  ] as const)('%s %s at %s detail, %s, a %s mm wall: nowhere thinner either', (name, part, resn, level, wall) => {
    const R = printRegions(design(name, { movingJaw: true, eyeStyle: 'flat' }), wall, 0)
    const geom = part === 'jaw' ? R.jawL! : R.headL
    const res = { draft: { boundary: 6, interior: 10 }, normal: NORMAL }[resn]
    const off = plainSurface(R.model, geom, res)
    const S = smoothSurface(R.model, geom, res, smoothingParams(level, resn)!)
    const sm = thicken(S.solid, wall, 0, S.offset, S.wallFloor(wall, 0))
    const w = wallVsOff(off, thicken(off, wall, 0), S.solid, sm)
    expect(w.worst).toBeLessThan(0.05)
    expect(w.short).toBe(0)
    expect(sm.thinner).toBe(0)
    expect(w.min).toBeGreaterThan(w.minOff - 0.05)
    expect(isWatertight(sm)).toBe(true)
  }, 120000)

  it('says how many inner vertices it could not bring to the floor (the safety net then prints the part unsmoothed)', () => {
    // a flat 20 mm square offset along given directions: straight in, or almost sideways (no depth along them gets
    // the wall to the floor)
    const N = 11
    const P: number[] = []
    const I: number[] = []
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) P.push(2 * i, 2 * j, 0)
    for (let j = 0; j < N - 1; j++)
      for (let i = 0; i < N - 1; i++) {
        const a = j * N + i
        I.push(a, a + 1, a + N + 1, a, a + N + 1, a + N)
      }
    const thinner = (d: number[]) => {
      const D = new Float64Array(3 * N * N)
      for (let i = 0; i < N * N; i++) D.set(d.map((x) => x / Math.hypot(...d)), 3 * i)
      return thicken({ positions: P, indices: I }, 2.4, 0, D, () => 2.4).thinner
    }
    expect(thinner([0, 0, 1])).toBe(0)
    expect(thinner([1, 0, 0.05])).toBeGreaterThan(50)
    expect(thicken({ positions: P, indices: I }, 2.4).thinner).toBeUndefined()
  })
})

/** One layer of a thickened surface (0 = outer, 1 = inner) as an open surface with the surface's triangles. */
function layerOf(surface: Solid, sh: Solid, layer: number): Solid {
  const n = surface.positions.length / 3
  return { positions: sh.positions.slice(3 * n * layer, 3 * n * (layer + 1)), indices: surface.indices }
}

describe('print smoothing: printed parts', () => {
  const VARIANTS: [string, string, Partial<Design['features']>, Partial<PrintSettingsLike>][] = [
    ['toony wolf, moving jaw on bolts', 'toony wolf', { movingJaw: true }, { jawHinge: 'bolt' }],
    ['toony cat, moving jaw on printed pins, follow-me eyes', 'toony cat', { movingJaw: true, eyeStyle: 'followMe' }, { jawHinge: 'pins' }],
    ['realistic wolf, domed eyes, fine, not split', 'realistic wolf', { eyeStyle: 'domed' }, { resolution: 'fine', split: false, bed: [400, 400, 400] }],
    ['toony dragon, inset 6, wall 1.2, draft, follow-me eyes', 'toony dragon', { eyeStyle: 'followMe' }, { inset: 6, wall: 1.2, resolution: 'draft' }],
    ['realistic rabbit, wall 5, a 180 mm bed', 'realistic rabbit', { eyeStyle: 'flat' }, { wall: 5, bed: [180, 180, 180] }],
    ['realistic bear, moving jaw, follow-me eyes, fine', 'realistic bear', { movingJaw: true, eyeStyle: 'followMe' }, { resolution: 'fine' }],
  ]
  it.each(VARIANTS)('%s: only the head and jaw parts change, and they stay closed, outward and the same size', (_, name, feat, set) => {
    const d = design(name, feat)
    const s = { ...STORE, ...set }
    const off = buildPrint(d, s)
    const sm = buildPrint(d, { ...s, smoothing: 'smooth' })
    expect(sm.parts.map((p) => p.name)).toEqual(off.parts.map((p) => p.name))
    expect(sm.warnings).toEqual(off.warnings)
    for (const [i, p] of sm.parts.entries()) {
      const o = off.parts[i]
      if (p.kind === 'ear') {
        // the same exact surfaces on a finer grid: closed, outward, the same size on the bed, a little fuller
        expect(p.watertight, p.name).toBe(true)
        expect(p.fits, p.name).toBe(o.fits)
        expect(volumeOf(p.positions, p.indices) / volumeOf(o.positions, o.indices), p.name).toBeGreaterThan(1)
        expect(volumeOf(p.positions, p.indices) / volumeOf(o.positions, o.indices), p.name).toBeLessThan(1.02)
        const a = boxOf(p.printPositions)
        const b = boxOf(o.printPositions)
        for (let k = 0; k < 3; k++) expect(Math.abs(a[k] - b[k]), p.name).toBeLessThan(0.05)
        expect(p.indices.length, p.name).toBeGreaterThan(8 * o.indices.length)
        continue
      }
      if (p.kind !== 'head' && p.kind !== 'jaw') {
        // eyes, sockets, plates and pins: the very same parts (they fit the model's surface as before)
        expect(Buffer.from(p.printPositions.buffer).equals(Buffer.from(o.printPositions.buffer)), p.name).toBe(true)
        expect(Buffer.from(p.indices.buffer).equals(Buffer.from(o.indices.buffer)), p.name).toBe(true)
        continue
      }
      expect(p.watertight, p.name).toBe(o.watertight)
      expect(p.fits, p.name).toBe(o.fits)
      expect(volumeOf(p.positions, p.indices), p.name).toBeGreaterThan(0)
      expect(p.volume / o.volume, p.name).toBeGreaterThan(0.995)
      expect(p.volume / o.volume, p.name).toBeLessThan(1.03)
      // the cuts leave a few slivers in the cut planes, as without smoothing
      const deg = facets(p.positions, p.indices).degenerate / (p.indices.length / 3)
      expect(deg, p.name).toBeLessThan(Math.max(0.002, (2 * facets(o.positions, o.indices).degenerate) / (o.indices.length / 3)))
      expect(p.indices.length, p.name).toBeGreaterThan(o.indices.length)
    }
  }, 120000)

  it('prints the ears on a finer grid: no facet bands, and the base still sits on the head', () => {
    for (const name of ['toony cat', 'toony rabbit']) {
      const d = design(name, {})
      const off = buildPrint(d, STORE)
      const sm = buildPrint(d, { ...STORE, smoothing: 'smooth' })
      const seat = (r: typeof off) => {
        // the head's parts, and the ear vertices within .5 mm of them (the base)
        const P: number[] = []
        const I: number[] = []
        for (const h of r.parts.filter((p) => p.kind === 'head')) {
          const b = P.length / 3
          for (const x of h.positions) P.push(x)
          for (const i of h.indices) I.push(i + b)
        }
        const near = triangleDistance(P, I, 1).near
        return (p: (typeof r.parts)[number]) => {
          const g: number[] = []
          for (let v = 0; v < p.positions.length; v += 3) {
            const x = near(p.positions[v], p.positions[v + 1], p.positions[v + 2])
            if (x < 0.5) g.push(x)
          }
          return g
        }
      }
      const so = seat(off)
      const ss = seat(sm)
      const ears = sm.parts.filter((p) => p.kind === 'ear')
      expect(ears.length).toBeGreaterThan(1)
      for (const p of ears) {
        const o = off.parts.find((q) => q.name === p.name)!
        // facets: the 90th percentile of the angles between neighbouring triangles (the ear's rim left out)
        const f = dihedral90(p.positions, p.indices)
        expect(f, p.name).toBeLessThan(0.45 * dihedral90(o.positions, o.indices))
        expect(f, p.name).toBeLessThan(2)
        // the base: three times the vertices, each as close to the head as without smoothing (Off: .04-.08 mm)
        const go = so(o)
        const gs = ss(p)
        expect(gs.length, p.name).toBe(3 * go.length)
        if (go.length) expect(Math.max(...gs), p.name).toBeLessThanOrEqual(Math.max(0.02, ...go))
      }
    }
  }, 60000)
  it('without the setting, or set to off, builds the parts exactly as before', () => {
    const d = design('toony cat', { movingJaw: true })
    const a = buildPrint(d, STORE)
    const b = buildPrint(d, { ...STORE, smoothing: 'off' })
    expect(b.parts.length).toBe(a.parts.length)
    for (const [i, p] of b.parts.entries()) expect(Buffer.from(p.printPositions.buffer).equals(Buffer.from(a.parts[i].printPositions.buffer)), p.name).toBe(true)
  }, 30000)

  it('builds a head within a few seconds at each level', () => {
    const d = design('toony wolf', {})
    for (const [level, budget] of [['smooth', 15000], ['extra', 25000]] as const) {
      const t = performance.now()
      const r = buildPrint(d, { ...STORE, smoothing: level })
      expect(performance.now() - t, level).toBeLessThan(budget)
      expect(r.parts.every((p) => p.watertight)).toBe(true)
    }
  }, 60000)
})

describe('print smoothing: the safety net', () => {
  // (inset 6 mm: without an inset this head no longer crosses itself once smoothed, since the crease rounding undoes
  // the moves that fold the surface; with cheeks at the maximum at inset 6 the toony dragon's head and the toony
  // cat's jaw cross themselves too, and the realistic dragon's wall comes out thinner)
  it('prints the head unsmoothed, with a warning, where smoothing would make it cross itself (cheeks at the maximum, inset 6 mm)', () => {
    const d = design('toony fox', { movingJaw: true })
    d.params = { ...d.params, cheekSize: 70, cheekSpread: 140, cheekDefinition: 1 }
    const t = performance.now()
    const sm = buildPrint(d, { ...STORE, inset: 6, smoothing: 'smooth' })
    expect(performance.now() - t).toBeLessThan(20000)
    const off = buildPrint(d, { ...STORE, inset: 6 })
    expect(sm.warnings.filter((w) => w.startsWith('Smoothing was skipped for the head'))).toHaveLength(1)
    const heads = (r: typeof sm) => r.parts.filter((p) => p.kind === 'head').map((p) => [p.name, p.positions.length, p.indices.length, p.watertight])
    expect(heads(sm)).toEqual(heads(off))
  }, 60000)

  // (insets 0 and 3: there the smoothed head no longer crosses itself more often than the one without smoothing, but
  // many more of its inner triangles are turned over, 92 against 34 without an inset, and some have next to no area)
  it.each([0, 3])('prints the head no worse than without smoothing, or unsmoothed with a warning (cheeks at the maximum, inset %i mm)', (inset) => {
    const d = design('toony fox', { movingJaw: true })
    d.params = { ...d.params, cheekSize: 70, cheekSpread: 140, cheekDefinition: 1 }
    const r = buildPrint(d, { ...STORE, inset, smoothing: 'smooth' })
    // (unsmoothed, the head parts are the ones without smoothing: see the test above)
    if (r.warnings.some((w) => w.startsWith('Smoothing was skipped for the head'))) return
    const R = printRegions(d, 2.4, inset)
    const off = plainSurface(R.model, R.headL, NORMAL)
    const S = smoothSurface(R.model, R.headL, NORMAL, SMOOTH)
    const s = shell(S.solid, 2.4, inset, S.offset, S.wallFloor(2.4, inset))
    const so = shell(off, 2.4, inset)
    innerAsGood(`inset ${inset}`, s, so, 4)
    expect(s.degenerate, `inset ${inset}`).toBeLessThanOrEqual(so.degenerate + 4)
  }, 60000)

  it('prints the jaw unsmoothed too when a cut of the smoothed jaw would leave a part open (no muzzle)', () => {
    const d = design('toony cat', { movingJaw: true })
    d.params = { ...d.params, muzzleLength: 0 }
    const sm = buildPrint(d, { ...STORE, smoothing: 'smooth' })
    const off = buildPrint(d, STORE)
    expect(sm.warnings.filter((w) => w.startsWith('Smoothing was skipped for the lower jaw'))).toHaveLength(1)
    const parts = (r: typeof sm) => r.parts.filter((p) => p.kind === 'head' || p.kind === 'jaw').map((p) => [p.name, p.positions.length, p.indices.length, p.watertight])
    expect(parts(sm)).toEqual(parts(off))
  }, 60000)
})

describe('print ZIP', () => {
  it('deflates the files where that makes them smaller, and they inflate back to the same bytes', async () => {
    const data = new Uint8Array(200000).map((_, i) => (i * 7) % 256 ^ (i >> 9))
    const files = await deflateEntries([
      { name: 'part.stl', data },
      { name: 'README.txt', data: new TextEncoder().encode('hi') },
    ])
    expect(files[0].deflated!.length).toBeLessThan(data.length)
    expect(files[1].deflated).toBeUndefined()
    const z = zip(files)
    const dv = new DataView(z.buffer, z.byteOffset)
    expect(dv.getUint32(0, true)).toBe(0x04034b50)
    expect(dv.getUint16(8, true)).toBe(8)
    const csize = dv.getUint32(18, true)
    expect(dv.getUint32(22, true)).toBe(data.length)
    const body = z.subarray(30 + dv.getUint16(26, true), 30 + dv.getUint16(26, true) + csize)
    expect(Buffer.from(inflateRawSync(body)).equals(Buffer.from(data))).toBe(true)
    // the second file is stored as is, right after the first
    const o2 = 30 + dv.getUint16(26, true) + csize
    expect(dv.getUint16(o2 + 8, true)).toBe(0)
  })

  // (cheeks at the maximum: the toony fox's head falls back without an inset, see the safety net tests above)
  it('says in its README which of the head and jaw were printed without smoothing, and why', async () => {
    const preset = design('toony fox', { movingJaw: true })
    const cheeks = structuredClone(preset)
    cheeks.params = { ...cheeks.params, cheekSize: 70, cheekSpread: 140, cheekDefinition: 1 }
    const settings: PrintSettingsLike = { ...STORE, smoothing: 'smooth' }
    // the smoothing line names the shells kept smoothed (the flat eye beds only with the head) and how much deeper the
    // inner edges of the openings can sit at the chosen detail and wall
    for (const [what, d, unsmoothed, smoothing] of [
      [
        'cheeks at the maximum',
        cheeks,
        ['head'],
        'Smoothing: smooth (lower jaw surface remeshed to triangles of about 3 mm and smoothed). The outer outlines of the openings are unchanged and the wall is nowhere thinner; the inner edges of the openings can sit up to about 0.4 mm deeper, more on extreme shapes (up to about 1.8 mm).',
      ],
      [
        'the preset',
        preset,
        [],
        'Smoothing: smooth (head and jaw surfaces remeshed to triangles of about 3 mm and smoothed). The outer outlines of the openings and the flat eye beds are unchanged and the wall is nowhere thinner; the inner edges of the openings can sit up to about 0.4 mm deeper, more on extreme shapes (up to about 1.8 mm).',
      ],
    ] as const) {
      const r = buildPrint(d, settings)
      expect(r.unsmoothed.map((u) => u.part), what).toEqual(unsmoothed)
      const lines = (await zipText(await printZip(r, 'Fox', settings), 'README.txt')).split('\r\n')
      expect(lines.filter((l) => l.startsWith('Smoothing:')), what).toEqual([smoothing])
      const skipped = lines.filter((l) => l.startsWith('Printed without smoothing'))
      if (!unsmoothed.length) {
        expect(skipped, what).toEqual([])
        continue
      }
      // the reason is the warning's, in the same words
      const why = r.unsmoothed[0].why
      expect(r.warnings, what).toContain(`Smoothing was skipped for the head (${why}), so it is printed as without smoothing.`)
      expect(skipped, what).toEqual([
        `Printed without smoothing, as with Smoothing off (the safety net keeps smoothing only where it leaves a part no worse): the head, because ${why}.`,
      ])
    }
    // and when neither is smoothed, the smoothing line says so
    const none = await zipText(await printZip({ parts: [], warnings: [], unsmoothed: [{ part: 'head', why: 'the smoothed wall came out thinner' }], millis: 0 }, 'Fox', settings), 'README.txt')
    expect(none.split('\r\n').filter((l) => /^(Smoothing|Printed without)/.test(l))).toEqual([
      'Smoothing: smooth chosen, but not used (head shell as meshed at normal detail).',
      'Printed without smoothing, as with Smoothing off (the safety net keeps smoothing only where it leaves a part no worse): the head, because the smoothed wall came out thinner.',
    ])
    // one depth, the one for the chosen detail and wall; a design without a moving jaw is not told about a jaw
    const smoothingLine = async (s: PrintSettingsLike) =>
      (await zipText(await printZip({ parts: [], warnings: [], unsmoothed: [], millis: 0 }, 'Fox', s), 'README.txt')).split('\r\n').filter((l) => l.startsWith('Smoothing:'))
    expect(await smoothingLine({ ...settings, resolution: 'fine', wall: 5 })).toEqual([
      'Smoothing: smooth (head surface remeshed to triangles of about 2.4 mm and smoothed). The outer outlines of the openings and the flat eye beds are unchanged and the wall is nowhere thinner; the inner edges of the openings can sit up to about 0.2 mm deeper, more on extreme shapes (up to about 1.8 mm).',
    ])
    for (const [resolution, wall, mm] of [
      ['normal', 1.2, 0.4],
      ['normal', 2.5, 1.1],
      ['draft', 2.4, 1.1],
      ['fine', 1.2, 0.2],
    ] as const) {
      expect(await smoothingLine({ ...settings, resolution, wall }), `${resolution}, ${wall} mm wall`).toEqual([expect.stringContaining(` up to about ${mm} mm deeper, more on extreme shapes (up to about 1.8 mm).`)])
    }
    expect(await smoothingLine({ ...settings, smoothing: 'off' })).toEqual(['Smoothing: off (head shell as meshed at normal detail).'])
  }, 120000)
})

/** A file's text from a ZIP made by `zip` (each entry stored or deflated, sizes in its local header). */
async function zipText(blob: Blob, name: string): Promise<string> {
  const z = new Uint8Array(await blob.arrayBuffer())
  const dv = new DataView(z.buffer, z.byteOffset)
  for (let o = 0; o + 30 <= z.length && dv.getUint32(o, true) === 0x04034b50; ) {
    const size = dv.getUint32(o + 18, true)
    const n = dv.getUint16(o + 26, true)
    const start = o + 30 + n + dv.getUint16(o + 28, true)
    const body = z.subarray(start, start + size)
    if (new TextDecoder().decode(z.subarray(o + 30, o + 30 + n)) === name) return new TextDecoder().decode(dv.getUint16(o + 8, true) === 8 ? inflateRawSync(body) : body)
    o = start + size
  }
  throw new Error(`${name} is not in the ZIP`)
}

function boxOf(P: ArrayLike<number>): number[] {
  return [0, 1, 2].map((k) => {
    let lo = Infinity
    let hi = -Infinity
    for (let v = k; v < P.length; v += 3) {
      lo = Math.min(lo, P[v])
      hi = Math.max(hi, P[v])
    }
    return hi - lo
  })
}

/** 90th percentile of the angles (deg) between neighbouring triangles, of those below 40 deg (rims left out). */
function dihedral90(P: ArrayLike<number>, I: ArrayLike<number>): number {
  const nrm = (t: number) => {
    const [a, b, c] = [I[3 * t], I[3 * t + 1], I[3 * t + 2]]
    const u = [0, 1, 2].map((k) => P[3 * b + k] - P[3 * a + k])
    const v = [0, 1, 2].map((k) => P[3 * c + k] - P[3 * a + k])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const l = Math.hypot(n[0], n[1], n[2]) || 1
    return n.map((x) => x / l)
  }
  const edges = new Map<number, number[]>()
  for (let t = 0; t < I.length / 3; t++) {
    for (let k = 0; k < 3; k++) {
      const a = I[3 * t + k]
      const b = I[3 * t + ((k + 1) % 3)]
      const key = Math.min(a, b) * 4294967296 + Math.max(a, b)
      edges.set(key, [...(edges.get(key) ?? []), t])
    }
  }
  const d: number[] = []
  for (const l of edges.values()) {
    if (l.length !== 2) continue
    const p = nrm(l[0])
    const q = nrm(l[1])
    const x = (Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2]))) * 180) / Math.PI
    if (x < 40) d.push(x)
  }
  d.sort((a, b) => a - b)
  return d[Math.floor(0.9 * d.length)]
}
