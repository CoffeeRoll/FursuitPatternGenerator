import { describe, expect, it } from 'vitest'
import { buildPattern, type PatternPiece } from '../src/pattern/buildPattern'
import { buildPrint } from '../src/print/buildPrint'
import { crc32, toStl, zip } from '../src/print/files'
import { type Solid, isWatertight, signedVolume, splitByPlane, thicken, weld } from '../src/print/solid'
import { HeadModel, THETA_MOUTH } from '../src/model/headModel'
import { buildRegions } from '../src/model/regions'
import { buildMouth } from '../src/model/mouth'
import { defaultFeatures, sanitizeDesign, type Design } from '../src/model/design'
import { loadPresets } from './presetLoader'
import { EarModel } from '../src/model/earModel'
import { RHO_PLATE, SOCKET, eyeOutlineXY, followMeEye } from '../src/model/followMe'
import { defaultParams, sanitizeParams } from '../src/model/params'
import { buildEyeMesh } from '../src/render/featureGeometry'

const preset = (id: string): Design => structuredClone(loadPresets().find((p) => p.id === id)!.design)
const draft = { seamAllowance: 6.35, quality: 'draft' as const }
const PRINT = { wall: 2.4, bed: [220, 220, 250] as [number, number, number], split: true, resolution: 'draft' as const, inset: 0, includeEars: true, includeEyes: true }

function bbox(pts: [number, number][]) {
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}

describe('design features', () => {
  it('fills in default features for old designs', () => {
    const d = sanitizeDesign({ ...preset('wolf'), features: undefined })
    expect(d.features).toEqual(defaultFeatures())
  })

  it('rejects unknown feature values', () => {
    const d = sanitizeDesign({ ...preset('wolf'), features: { teeth: 'sharks', baseType: 'clay', movingJaw: 'yes' } })
    expect(d.features.teeth).toBe('none')
    expect(d.features.baseType).toBe('foam')
    expect(d.features.movingJaw).toBe(false)
  })
})

describe('asymmetric designs', () => {
  it('pairs mirror-image pieces when the design is symmetric', () => {
    const r = buildPattern(preset('husky'), draft)
    expect(r.pieces.filter((p) => / \((left|right)\)$/.test(p.name))).toEqual([])
  })

  it('cuts one-sided markings as separate left/right pieces', () => {
    const d = preset('husky')
    const mk = d.markings.find((m) => m.enabled && m.type !== 'earTips')!
    mk.side = 'left'
    const r = buildPattern(d, draft)
    const marked = r.pieces.filter((p) => p.name.includes(mk.name))
    expect(marked.length).toBeGreaterThan(0)
    for (const p of marked) {
      expect(p.quantity).toBe(1)
      expect(p.name).toMatch(/\(left\)$/)
    }
    // the right side of those panels is plain fur, cut once
    expect(r.pieces.some((p) => p.group === 'fur' && /\(right\)$/.test(p.name))).toBe(true)
    const ids = r.pieces.map((p) => p.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('makes separate ears when only one ear has a tip', () => {
    const d = preset('fox')
    const tip = d.markings.find((m) => m.type === 'earTips')
    expect(tip).toBeDefined()
    tip!.enabled = true
    tip!.side = 'right'
    const r = buildPattern(d, draft)
    const ears = r.pieces.filter((p) => /^(Ear back|Inner ear)/.test(p.name))
    expect(ears.some((p) => p.name.includes(tip!.name) && p.name.endsWith('(right)'))).toBe(true)
    expect(ears.some((p) => p.name.includes(tip!.name) && p.name.endsWith('(left)'))).toBe(false)
    for (const p of ears) expect(p.quantity).toBe(1)
  })
})

describe('mouth corner', () => {
  it('ends the mouth about under the centre of the eye (seen from the front), with the muzzle seam further back', () => {
    for (const { id, design } of loadPresets()) {
      const m = new HeadModel(design.params)
      const muzzle = m.zFront - m.zFace
      const x = Math.abs(m.point(m.zMouthCorner, THETA_MOUTH)[0])
      const eyeX = Math.abs(m.eye.center[0])
      expect(x, id).toBeGreaterThan(eyeX - 6)
      // Very wide muzzles stop short of it: the mouth never runs further than this along the muzzle.
      expect(x, id).toBeLessThan(eyeX + 16)
      expect(m.zMouthCorner, id).toBeGreaterThan(m.eye.param.z + 5)
      expect(m.zMouthCorner, id).toBeLessThan(m.zFront - 0.4 * muzzle)
      expect(m.zSeamCorner, id).toBeLessThanOrEqual(m.zMouthCorner)
    }
    // The slider still moves it, and the seam follows it back.
    const p = preset('wolf').params
    const back = new HeadModel({ ...p, mouthCornerOffset: -60 })
    expect(back.zMouthCorner).toBeLessThan(new HeadModel(p).zMouthCorner - 40)
    expect(back.zSeamCorner).toBeLessThanOrEqual(back.zMouthCorner)
  })

  it('starts the lip line at the mouth corner', () => {
    const d = preset('wolf')
    d.features = { ...d.features, movingJaw: true }
    const m = new HeadModel(d.params)
    const regions = buildRegions(m, d)
    expect(m.zOfV(regions.lip[0][1])).toBeCloseTo(m.zMouthCorner, 0)
  })
})

describe('moving jaw, mouth and teeth', () => {
  const d = preset('wolf')
  d.features = { ...d.features, movingJaw: true, teeth: 'full', tongue: true }
  const r = buildPattern(d, draft)
  const named = (re: RegExp, group?: string) => r.pieces.filter((p) => re.test(p.name) && (!group || p.group === group))

  it('builds a separate lower jaw region', () => {
    const model = new HeadModel(d.params)
    const regions = buildRegions(model, d)
    expect(regions.jaw).not.toBeNull()
    expect(regions.lip.length).toBeGreaterThan(10)
  })

  it('leaves the lip line open on the upper and lower pieces', () => {
    expect(named(/^Muzzle side/, 'fur').some((p) => p.labels.some((l) => l.text === 'Upper lip edge'))).toBe(true)
    expect(named(/^Lower jaw/, 'fur').some((p) => p.labels.some((l) => l.text === 'Lower lip edge'))).toBe(true)
    expect(named(/^Lower jaw/, 'foam').some((p) => p.labels.some((l) => l.text === 'Jaw back · hinge'))).toBe(true)
  })

  it('adds the mouth lining, tongue and teeth', () => {
    for (const re of [/^Mouth roof/, /^Mouth bed/, /^Mouth back/, /^Tongue$/, /^Upper teeth/, /^Lower teeth/]) {
      expect(named(re).length, String(re)).toBe(1)
    }
    const palate = named(/^Mouth roof/)[0]
    const b = bbox(palate.outline)
    // symmetric about its centre line
    const cx = (b.minX + b.maxX) / 2
    const left = palate.outline.filter((p) => p[0] < cx).length
    const right = palate.outline.filter((p) => p[0] > cx).length
    expect(Math.abs(left - right)).toBeLessThanOrEqual(2)
    for (const p of named(/^(Mouth|Tongue)/)) {
      expect(p.outline.flat().every(Number.isFinite), p.name).toBe(true)
      expect(Math.min(...p.outline.map((q) => q[0]))).toBeCloseTo(0, 6)
    }
  })

  it('sizes the palate to the lip line', () => {
    const model = new HeadModel(d.params)
    const m = buildMouth(model, buildRegions(model, d))
    const palate = named(/^Mouth roof/)[0]
    const b = bbox(palate.outline)
    // width at the back = distance between the mouth corners
    expect(b.maxX - b.minX).toBeCloseTo(2 * m.lip[0][0], 0)
  })

  it('adds fangs without a moving jaw', () => {
    const d2 = preset('wolf')
    d2.features = { ...d2.features, teeth: 'fangs' }
    const r2 = buildPattern(d2, draft)
    const fang = r2.pieces.find((p) => p.name === 'Fang')
    expect(fang?.quantity).toBe(4)
    expect(r2.pieces.some((p) => /^Mouth/.test(p.name))).toBe(false)
  })
})

const area = (pts: [number, number][]) => {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const [x0, y0] = pts[i]
    const [x1, y1] = pts[(i + 1) % pts.length]
    a += x0 * y1 - x1 * y0
  }
  return Math.abs(a / 2)
}

describe('eyes', () => {
  it('draws iris and pupil guides inside the eye template', () => {
    const d = preset('cat')
    d.features = { ...d.features, eyeStyle: 'domed' }
    const r = buildPattern(d, draft)
    const eye = r.pieces.find((p) => p.id === 'template:eye')!
    expect(eye.guides.length).toBe(2)
    const outer = bbox(eye.outline)
    for (const g of eye.guides) {
      const gb = bbox(g)
      expect(gb.minX).toBeGreaterThan(outer.minX)
      expect(gb.maxX).toBeLessThan(outer.maxX)
    }
    // pupil inside the iris
    expect(bbox(eye.guides[1]).maxX - bbox(eye.guides[1]).minX).toBeLessThan(bbox(eye.guides[0]).maxX - bbox(eye.guides[0]).minX)
  })

  it('gives follow-me eyes a flat artwork template the size of the eye plate', () => {
    const d = preset('cat')
    d.features = { ...d.features, eyeStyle: 'followMe' }
    const r = buildPattern(d, draft)
    const eye = r.pieces.find((p) => p.id === 'template:eye')!
    expect(eye.name).toBe('Follow-me eye')
    expect(eye.info.some((l) => /socket/.test(l))).toBe(true)
    // the visible area, then iris and pupil, nested inside the outline
    expect(eye.guides.length).toBe(3)
    const outer = bbox(eye.outline)
    const widths = eye.guides.map((g) => bbox(g).maxX - bbox(g).minX)
    expect(widths[0]).toBeLessThan(outer.maxX - outer.minX)
    expect(widths[1]).toBeLessThan(widths[0])
    expect(widths[2]).toBeLessThan(widths[1])
    // true size: the eye plate's outline, flat (same area as the outline in the eye's plane)
    const model = new HeadModel(d.params)
    const ring = Array.from({ length: 96 }, (_, i) => eyeOutlineXY(model, (2 * Math.PI * i) / 96, RHO_PLATE))
    expect(Math.abs(area(eye.outline) / area(ring) - 1)).toBeLessThan(0.01)
  })
})

describe('follow-me eyes', () => {
  it('sets a flat eye the follow-me depth behind the opening', () => {
    for (const id of ['wolf', 'cat', 'ferret']) {
      const d = preset(id)
      const model = new HeadModel(d.params)
      const e = model.eye
      const eye = buildEyeMesh(model, 'followMe')
      expect(eye.socket).not.toBeNull()
      const zs: number[] = []
      for (let i = 0; i < eye.mesh.positions.length; i += 3) {
        const p: [number, number, number] = [eye.mesh.positions[i], eye.mesh.positions[i + 1], eye.mesh.positions[i + 2]]
        zs.push((p[0] - e.center[0]) * e.normal[0] + (p[1] - e.center[1]) * e.normal[1] + (p[2] - e.center[2]) * e.normal[2])
      }
      // flat
      expect(Math.max(...zs) - Math.min(...zs)).toBeLessThan(1e-3)
      // depth below the shallowest point of the socket's rim
      const fm = followMeEye(model)
      expect(Math.min(...fm.rim) - zs[0]).toBeCloseTo(d.params.followMeDepth, 3)
      // and behind the head surface everywhere
      for (let i = 0; i < eye.mesh.positions.length; i += 3) {
        expect(model.radialOffset([eye.mesh.positions[i], eye.mesh.positions[i + 1], eye.mesh.positions[i + 2]])).toBeLessThan(0)
      }
    }
  })

  it('reads the old follow-me dish depth from saved designs', () => {
    expect(sanitizeParams({ eyeConcavity: 14 }).followMeDepth).toBe(14)
    expect(sanitizeParams({ eyeConcavity: 14, followMeDepth: 12 }).followMeDepth).toBe(12)
    expect(defaultParams().followMeDepth).toBe(10)
  })
})

describe('base type', () => {
  it('drops the foam pieces for a printed base', () => {
    const d = preset('cat')
    d.features = { ...d.features, baseType: 'printed' }
    const r = buildPattern(d, draft)
    expect(r.pieces.some((p) => p.group === 'foam')).toBe(false)
    expect(r.pieces.some((p) => p.group === 'fur')).toBe(true)
  })
})

describe('automatic splitting', () => {
  const worst = (ps: PatternPiece[]) => Math.max(...ps.filter((p) => p.group === 'fur').map((p) => p.stats.maxStretch))
  it('splits high-stretch pieces and lowers the worst stretch', () => {
    const d = preset('cat')
    d.features = { ...d.features, movingJaw: true }
    const off = buildPattern(d, { ...draft, autoSplit: 0 })
    // The smooth head needs little stretch, so ask for a strict limit to make it split.
    const on = buildPattern(d, { ...draft, autoSplit: 0.06 })
    expect(on.pieces.length).toBeGreaterThan(off.pieces.length)
    // Pieces too small to split (under 1500 mm²) keep their stretch, so the worst one may stay.
    expect(worst(on.pieces)).toBeLessThanOrEqual(worst(off.pieces))
    const over = (ps: PatternPiece[]) => ps.filter((p) => p.group === 'fur' && p.stats.maxStretch > 0.06).length
    expect(over(on.pieces)).toBeLessThan(over(off.pieces))
    expect(on.warnings.some((w) => /split/.test(w))).toBe(true)
    // split pieces still have their seams lettered
    for (const s of on.seams) expect(on.pieces.some((p) => p.labels.some((l) => l.text === s.label))).toBe(true)
  }, 30000)
})

function cube(size = 10): Solid {
  const s = size
  const positions = [0, 0, 0, s, 0, 0, s, s, 0, 0, s, 0, 0, 0, s, s, 0, s, s, s, s, 0, s, s]
  const indices = [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]
  return { positions, indices }
}

describe('solid utilities', () => {
  it('splits a closed solid into two closed solids', () => {
    const c = cube()
    expect(isWatertight(c)).toBe(true)
    expect(signedVolume(c)).toBeCloseTo(1000, 6)
    const [a, b] = splitByPlane(c, [1, 1, 0.3], 9)
    expect(isWatertight(a)).toBe(true)
    expect(isWatertight(b)).toBe(true)
    expect(signedVolume(a) + signedVolume(b)).toBeCloseTo(1000, 4)
    expect(signedVolume(a)).toBeGreaterThan(0)
    expect(signedVolume(b)).toBeGreaterThan(0)
  })

  it('thickens an open surface into a closed shell', () => {
    // open box (no lid): five faces of a cube
    const c = cube()
    const open = weld({ positions: c.positions, indices: c.indices.slice(0, 6).concat(c.indices.slice(12)) })
    const shell = thicken(open, 1)
    expect(isWatertight(shell)).toBe(true)
    expect(signedVolume(shell)).toBeGreaterThan(0)
  })

  it('writes binary STL and ZIP files', () => {
    const c = cube()
    const stl = toStl('cube', c.positions, c.indices)
    expect(stl.length).toBe(84 + 50 * 12)
    expect(new DataView(stl.buffer).getUint32(80, true)).toBe(12)
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
    const z = zip([
      { name: 'a.stl', data: stl },
      { name: 'b.txt', data: new TextEncoder().encode('hi') },
    ])
    const dv = new DataView(z.buffer)
    expect(dv.getUint32(0, true)).toBe(0x04034b50)
    expect(dv.getUint32(z.length - 22, true)).toBe(0x06054b50)
    expect(dv.getUint16(z.length - 12, true)).toBe(2)
  })
})

describe.each(['wolf', 'bear', 'rabbit'])('printable base for %s', (id) => {
  for (const movingJaw of [false, true]) {
    it(`gives closed parts that fit the bed (moving jaw: ${movingJaw})`, () => {
      const d = preset(id)
      d.features = { ...d.features, movingJaw }
      const r = buildPrint(d, PRINT)
      expect(r.parts.filter((p) => p.kind === 'head').length).toBeGreaterThanOrEqual(2)
      expect(r.parts.some((p) => p.kind === 'jaw')).toBe(movingJaw)
      for (const p of r.parts) {
        expect(p.watertight, p.name).toBe(true)
        expect(p.fits, p.name).toBe(true)
        expect(p.volume, p.name).toBeGreaterThan(0)
        const min = [0, 1, 2].map((k) => Math.min(...Array.from(p.printPositions.filter((_, i) => i % 3 === k))))
        for (const v of min) expect(v).toBeCloseTo(0, 3)
      }
      // a 2.4 mm shell of a ~25 cm head is a few hundred cm^3
      const shell = r.parts.filter((p) => p.kind === 'head' || p.kind === 'jaw').reduce((s, p) => s + p.volume, 0) / 1000
      expect(shell).toBeGreaterThan(200)
      expect(shell).toBeLessThan(1500)
    }, 30000)
  }
})

describe('fur preview helpers', () => {
  it('projects the fur flow onto the surface', async () => {
    const { furDirections, furLayers } = await import('../src/render/furMaterial')
    // normals: +z, +y, and one parallel to the flow
    const d = furDirections([0, 0, 1, 0, 1, 0, 0, 0, -1], [0, -0.35, -1])
    // on a front-facing point the comb points down
    expect(d[0]).toBeCloseTo(0)
    expect(d[1]).toBeCloseTo(-1)
    expect(d[2]).toBeCloseTo(0)
    // on top of the head it points back
    expect(d[5]).toBeCloseTo(-1)
    for (let i = 0; i < 2; i++) expect(Math.hypot(d[3 * i], d[3 * i + 1], d[3 * i + 2])).toBeCloseTo(1)
    expect(furLayers(2)).toBe(10)
    expect(furLayers(22)).toBe(24)
    expect(furLayers(200)).toBe(32)
  })
})

describe('follow-me eye sockets', () => {
  it('adds a closed socket per eye that sits behind the fur surface', () => {
    for (const id of ['wolf', 'cat', 'rabbit']) {
      const d = preset(id)
      d.features = { ...d.features, eyeStyle: 'followMe' }
      const r = buildPrint(d, { ...PRINT, split: false, includeEars: false })
      const sockets = r.parts.filter((p) => p.kind === 'socket')
      expect(sockets.map((p) => p.name)).toEqual(['Eye socket left', 'Eye socket right'])
      const model = new HeadModel(d.params)
      for (const s of sockets) {
        expect(s.watertight, s.name).toBe(true)
        expect(s.fits, s.name).toBe(true)
        expect(s.volume, s.name).toBeGreaterThan(300)
        // nothing pokes out through the fur surface
        const sign = s.name.endsWith('left') ? 1 : -1
        let worst = -Infinity
        for (let i = 0; i < s.positions.length; i += 3) {
          worst = Math.max(worst, model.radialOffset([sign * s.positions[i], s.positions[i + 1], s.positions[i + 2]]))
        }
        expect(worst, `${id} ${s.name}`).toBeLessThan(0)
        // printed standing on its flat sleeve end
        let onBed = 0
        for (let i = 2; i < s.printPositions.length; i += 3) if (s.printPositions[i] < 1e-3) onBed++
        expect(onBed).toBeGreaterThanOrEqual(2 * 96)
      }
    }
  }, 30000)

  it('holds a flat eye plate at the follow-me depth, deeper for a deeper setting', () => {
    const lengths: number[] = []
    for (const depth of [8, 16]) {
      const d = preset('wolf')
      d.features = { ...d.features, eyeStyle: 'followMe', baseType: 'printed' }
      d.params.followMeDepth = depth
      const r = buildPrint(d, { ...PRINT, split: false, includeEars: false })
      const plate = r.parts.find((p) => p.name === 'Eye plate left')!
      const socket = r.parts.find((p) => p.name === 'Eye socket left')!
      expect(plate.watertight).toBe(true)
      // a flat plate
      expect(Math.min(...plate.size)).toBeCloseTo(SOCKET.plate, 3)
      expect(socket.note).toMatch(/flange/)
      lengths.push(socket.size[2])
    }
    expect(lengths[1] - lengths[0]).toBeGreaterThan(7)
  }, 30000)

  it('fits a foam base: a plain tube when the foam leaves no room behind it for a flange', () => {
    // the bear's eyes sit on a flat face, so 12.7 mm foam is thicker than the 10 mm depth all round
    const d = preset('bear')
    d.features = { ...d.features, eyeStyle: 'followMe', baseType: 'foam' }
    const r = buildPrint(d, { ...PRINT, split: false, includeEars: false })
    const socket = r.parts.find((p) => p.name === 'Eye socket left')!
    expect(socket.watertight).toBe(true)
    expect(socket.note).not.toMatch(/flange/)
    d.params.followMeDepth = 24
    const deep = buildPrint(d, { ...PRINT, split: false, includeEars: false }).parts.find((p) => p.name === 'Eye socket left')!
    expect(deep.watertight).toBe(true)
    expect(deep.note).toMatch(/flange/)
  }, 30000)

  it('is only made for follow-me eyes', () => {
    const d = preset('wolf')
    d.features = { ...d.features, eyeStyle: 'domed' }
    const r = buildPrint(d, { ...PRINT, split: false, includeEars: false })
    expect(r.parts.some((p) => p.kind === 'socket')).toBe(false)
    d.features.eyeStyle = 'followMe'
    expect(buildPrint(d, { ...PRINT, split: false, includeEars: false, includeEyes: false }).parts.some((p) => p.kind === 'socket')).toBe(false)
  }, 30000)
})

describe('ears', () => {
  it.each(loadPresets().map((p) => [p.id, p.design] as const))('%s ears sit on the head with no gap and no clipping', (_id, design) => {
    const model = new HeadModel(design.params)
    const ear = new EarModel(design.params).fitTo(model)
    const T = ear.transform(model)
    for (const surf of ['inner', 'outer'] as const) {
      for (let i = 0; i <= 24; i++) {
        const w = -1 + i / 12
        // The base lies on the head's surface...
        expect(Math.abs(model.radialOffset(T(ear[surf](w, 0))))).toBeLessThan(0.5)
        // ...and nothing above it dips into the head.
        for (let j = 1; j <= 12; j++) expect(model.radialOffset(T(ear[surf](w, 0.02 + j * 0.05)))).toBeGreaterThan(-0.5)
      }
    }
  })

  it('the 3D view buries the base slightly so no seam shows', () => {
    const design = preset('wolf')
    const model = new HeadModel(design.params)
    const ear = new EarModel(design.params).fitTo(model, 1.5)
    const T = ear.transform(model)
    for (let i = 0; i <= 10; i++) expect(model.radialOffset(T(ear.inner(-1 + i / 5, 0)))).toBeLessThan(-1)
  })
})
