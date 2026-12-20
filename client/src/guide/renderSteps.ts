import {
  AmbientLight,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  Box3,
  Matrix4,
  type Material,
} from 'three'
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js'
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js'
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js'
import type { Design } from '../model/design'
import { designHead } from '../model/designHead'
import { buildRegions, pointInPoly } from '../model/regions'
import type { HeadModel } from '../model/headModel'
import type { PatternPiece, PatternResult } from '../pattern/buildPattern'
import { meshPolygon } from '../pattern/meshPiece'
import { lockCutList, patternLockShapes, spineAt } from '../pattern/lockPieces'
import { locksOf } from '../model/hair'
import { lockThickness, lockWidth, type LockShape } from '../model/hairLocks'
import { buildLockMesh } from '../render/lockGeometry'
import { buildHeadMesh, type MeshArrays } from '../render/headGeometry'
import { buildEyeMesh, mirrorX } from '../render/featureGeometry'
import { paintEyeTexture } from '../render/paintTexture'
import type { PdfJpeg } from '../printout/pdfDocument'
import { pieceKind, type Guide, type StepScene } from './assembly'

/**
 * Pictures for the assembly guide, drawn like building-block instructions: the pieces already in
 * place in their own colours, the pieces a step adds outlined in orange, and the camera turned
 * toward them. Pieces are the pattern's own 3D shapes (`PatternResult.shapes`), so each picture
 * shows exactly the panels that step names.
 *
 * Runs on the main thread (it needs WebGL) with one offscreen renderer for all the pictures.
 */

export interface GuideImages {
  cover: PdfJpeg | null
  steps: (PdfJpeg | null)[]
}

export interface RenderOptions {
  width?: number
  height?: number
  /** Called after each picture, to report progress and give the page a chance to breathe. */
  onProgress?: (done: number, total: number) => void
}

const FRESH = '#ff7a1a'
const EDGE = '#2b2f38'
const FOAM = '#efd88f'
const SHELL = '#d5d9e0'
/** How far the fur stands off the base (mm), so a glued-on coat does not fight the base for depth. */
const FUR_LIFT = 1.5
const NOSE_LIFT = 3

interface Part {
  group: Group
  /** Boundary edges, already lifted off the surface (pairs of points). */
  edges: Float32Array
  box: Box3
  /** Where this picture moves the part to (the printed jaw, swung open), if anywhere. */
  pose?: Matrix4
}

/** How far the printed jaw is drawn open in the step that fits it. */
const JAW_OPEN = (28 * Math.PI) / 180

const posedEdges = (p: Part) => {
  if (!p.pose) return p.edges
  const out = p.edges.slice()
  const v = new Vector3()
  for (let i = 0; i < out.length; i += 3) {
    v.set(out[i], out[i + 1], out[i + 2]).applyMatrix4(p.pose)
    out[i] = v.x
    out[i + 1] = v.y
    out[i + 2] = v.z
  }
  return out
}
const posedBox = (p: Part) => (p.pose ? p.box.clone().applyMatrix4(p.pose) : p.box)

export async function renderGuideImages(
  design: Design,
  pattern: Pick<PatternResult, 'pieces' | 'shapes'>,
  guide: Guide,
  opts: RenderOptions = {},
): Promise<GuideImages> {
  const W = opts.width ?? 1200
  const H = opts.height ?? 900
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const renderer = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(1)
  renderer.setSize(W, H, false)
  renderer.setClearColor(0xffffff, 1)
  const disposables: { dispose(): void }[] = [renderer]
  try {
    const world = new GuideWorld(design, pattern, disposables)
    const total = guide.steps.length + 1
    const steps: (PdfJpeg | null)[] = []
    for (let i = 0; i < guide.steps.length; i++) {
      steps.push(await world.render(renderer, guide.steps[i].scene, W, H))
      opts.onProgress?.(i + 1, total)
      await idle()
    }
    // The cover: everything, nothing highlighted.
    const last = guide.steps[guide.steps.length - 1]?.scene
    const cover = last
      ? await world.render(renderer, { ...last, done: [...last.done, ...last.fresh], fresh: [], freshBase: false, freshJaw: false, freshEyes: false, nose: true }, W, H, true)
      : null
    opts.onProgress?.(total, total)
    return { cover, steps }
  } finally {
    for (const d of disposables) d.dispose()
    renderer.forceContextLoss()
  }
}

class GuideWorld {
  private scene = new Scene()
  private camera = new PerspectiveCamera(28, 4 / 3, 5, 8000)
  private parts = new Map<string, Part>()
  private model: HeadModel
  private center: Vector3
  private shell: Part | null = null
  private jaw: Part | null = null
  private eyes: Part | null = null
  private nose: Part | null = null
  private regions: ReturnType<typeof buildRegions>
  private pieces: Map<string, PatternPiece>
  private shapes: Map<string, NonNullable<PatternResult['shapes']>[number]>
  private fresh: LineSegments2
  private edgeLines: LineSegments2
  private freshMat: LineMaterial
  private edgeMat: LineMaterial

  private design: Design
  private disposables: { dispose(): void }[]

  constructor(design: Design, pattern: Pick<PatternResult, 'pieces' | 'shapes'>, disposables: { dispose(): void }[]) {
    this.design = design
    this.disposables = disposables
    this.model = designHead(design)
    this.regions = buildRegions(this.model, design)
    this.pieces = new Map(pattern.pieces.map((p) => [p.id, p]))
    this.shapes = new Map((pattern.shapes ?? []).map((s) => [s.id, s]))
    const hm = buildHeadMesh(this.model, 60, 50)
    const box = new Box3()
    for (let i = 0; i < hm.positions.length; i += 3) box.expandByPoint(new Vector3(hm.positions[i], hm.positions[i + 1], hm.positions[i + 2]))
    this.center = box.getCenter(new Vector3())

    this.scene.add(new HemisphereLight(0xffffff, 0x8a8f99, 1.6))
    this.scene.add(new AmbientLight(0xffffff, 0.25))
    const key = new DirectionalLight(0xffffff, 1.6)
    key.position.set(-0.6, 1.2, 1)
    this.camera.add(key)
    key.target.position.set(0, 0, -1)
    this.camera.add(key.target)
    this.scene.add(this.camera)

    this.freshMat = new LineMaterial({ color: new Color(FRESH).getHex(), linewidth: 4, worldUnits: false })
    this.edgeMat = new LineMaterial({ color: new Color(EDGE).getHex(), linewidth: 1.4, worldUnits: false, transparent: true, opacity: 0.55 })
    this.fresh = new LineSegments2(new LineSegmentsGeometry(), this.freshMat)
    this.edgeLines = new LineSegments2(new LineSegmentsGeometry(), this.edgeMat)
    this.fresh.renderOrder = 2
    this.edgeLines.renderOrder = 1
    this.scene.add(this.fresh, this.edgeLines)
    disposables.push(this.freshMat, this.edgeMat, this.fresh.geometry, this.edgeLines.geometry)
  }

  private material(color: string, map?: CanvasTexture): Material {
    const m = new MeshStandardMaterial({ color: map ? 0xffffff : new Color(color), map: map ?? null, roughness: 0.88, metalness: 0, side: DoubleSide })
    this.disposables.push(m)
    return m
  }

  private mesh(positions: Float32Array, indices: Uint32Array, mat: Material, uvs?: Float32Array): Mesh {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(positions, 3))
    if (uvs) g.setAttribute('uv', new BufferAttribute(uvs, 2))
    g.setIndex(new BufferAttribute(indices, 1))
    g.computeVertexNormals()
    this.disposables.push(g)
    return new Mesh(g, mat)
  }

  private lockShapes: Map<string, LockShape> | null = null

  /** A hair lock (`lock:<label>`) as it lies on the head: its tube, outlined along its edges and across its root. */
  private lockPart(id: string, label: string): Part | null {
    const hair = locksOf(this.design.hair)
    if (!hair) return null
    if (!this.lockShapes) {
      this.lockShapes = new Map()
      for (const g of lockCutList(hair, patternLockShapes(this.model, this.design, hair), this.design.colors.base))
        for (const m of g.members) this.lockShapes.set(m.label, m.shape)
    }
    const shape = this.lockShapes.get(label)
    if (!shape) return null
    const m = buildLockMesh(shape)
    const group = new Group()
    group.add(this.mesh(m.positions, m.indices, this.material(shape.lock.color ?? hair.color ?? this.design.colors.base)))
    const edges: number[] = []
    const N = 24
    let prev: [number, number, number][] | null = null
    for (let i = 0; i <= N; i++) {
      const f = i / N
      const fr = spineAt(shape, f * shape.pose.length)
      const w = lockWidth(shape.lock, f) / 2
      const h = lockThickness(shape.lock, f, shape.pile) / 2 + 0.6
      const pts = [-1, 1].map((k) => [0, 1, 2].map((c) => fr.p[c] + fr.side[c] * w * k + fr.up[c] * h) as [number, number, number])
      if (i === 0) edges.push(...pts[0], ...pts[1])
      if (prev) for (let k = 0; k < 2; k++) edges.push(...prev[k], ...pts[k])
      prev = pts
    }
    if (prev && Math.hypot(prev[0][0] - prev[1][0], prev[0][1] - prev[1][1], prev[0][2] - prev[1][2]) > 1) edges.push(...prev[0], ...prev[1])
    const box = new Box3().setFromObject(group)
    const p: Part = { group, edges: new Float32Array(edges), box }
    this.parts.set(id, p)
    this.scene.add(group)
    return p
  }

  /** A piece of the pattern on the head, with its mirror twin when it is cut as a pair. */
  private part(id: string): Part | null {
    const cached = this.parts.get(id)
    if (cached) return cached
    if (id.startsWith('lock:')) return this.lockPart(id, id.slice(5))
    const shape = this.shapes.get(id)
    const piece = this.pieces.get(id)
    if (!shape || !piece) return null
    const kind = pieceKind(piece)
    const lift = kind === 'coat' || kind === 'hair' || kind === 'cheek' ? FUR_LIFT : 0
    // Patches lie on another piece's surface (the Inner ear on the Ear front, the Ear fluff on the Inner ear),
    // cut from it along other lines: drawn a little in front of it (in depth, whichever way the ear faces) so
    // the two do not z-fight.
    const layer = /^fur:earFluff/.test(id) ? 2 : /^fur:earInner/.test(id) && [...this.pieces.keys()].some((k) => k.startsWith('fur:earFront')) ? 1 : 0
    const color = piece.group === 'foam' ? FOAM : piece.color
    const copies = shape.mirror ? [shape.positions, mirrorPositions(shape.positions)] : [shape.positions]
    const group = new Group()
    const edges: number[] = []
    const box = new Box3()
    copies.forEach((src, k) => {
      const idx = k === 1 ? flipWinding(shape.indices) : shape.indices
      const n = outwardNormals(src, idx, this.center)
      const pos = lift ? offset(src, n, lift) : src
      const mat = this.material(color)
      if (layer) Object.assign(mat, { polygonOffset: true, polygonOffsetFactor: -2 * layer, polygonOffsetUnits: -8 * layer })
      group.add(this.mesh(pos, idx, mat))
      boundaryEdges(pos, n, idx, 0.6, edges)
      for (let i = 0; i < pos.length; i += 3) box.expandByPoint(new Vector3(pos[i], pos[i + 1], pos[i + 2]))
    })
    const p: Part = { group, edges: new Float32Array(edges), box }
    this.parts.set(id, p)
    this.scene.add(group)
    return p
  }

  /**
   * The printed base: the head's surface with the eye and neck openings cut out, and with a moving
   * jaw, the jaw as its own part (it prints separately).
   */
  private shellParts(): { head: Part; jaw: Part | null } {
    if (this.shell) return { head: this.shell, jaw: this.jaw }
    const hm = buildHeadMesh(this.model, 160, 130)
    const holes = [[this.regions.eyes.L], [this.regions.eyes.R], ...this.regions.neck]
    const jawPolys = this.regions.jaw ? [this.regions.jaw.L, this.regions.jaw.R] : []
    const head: number[] = []
    const jaw: number[] = []
    const uv = hm.uvs
    for (let t = 0; t < hm.indices.length; t += 3) {
      let u = 0
      let v = 0
      for (let k = 0; k < 3; k++) {
        u += uv[hm.indices[t + k] * 2]
        v += uv[hm.indices[t + k] * 2 + 1]
      }
      const theta = -Math.PI + (2 * Math.PI * u) / 3
      v /= 3
      if (holes.some((h) => pointInPoly(theta, v, h))) continue
      const tri = [hm.indices[t], hm.indices[t + 1], hm.indices[t + 2]]
      if (jawPolys.some((h) => pointInPoly(theta, v, h))) jaw.push(...tri)
      else head.push(...tri)
    }
    const part = (idx: number[]): Part => {
      const I = new Uint32Array(idx)
      const group = new Group()
      group.add(this.mesh(hm.positions, I, this.material(SHELL)))
      const edges: number[] = []
      boundaryEdges(hm.positions, outwardNormals(hm.positions, I, this.center), I, 0.6, edges)
      this.scene.add(group)
      return { group, edges: new Float32Array(edges), box: new Box3().setFromObject(group) }
    }
    this.shell = part(head)
    this.jaw = jaw.length ? part(jaw) : null
    return { head: this.shell, jaw: this.jaw }
  }

  private eyesPart(): Part {
    if (this.eyes) return this.eyes
    const d = this.design
    const eye = buildEyeMesh(this.model, d.features.eyeStyle)
    const group = new Group()
    const edges: number[] = []
    const irisR = d.features.heterochromia ? d.colors.irisRight : d.colors.iris
    const sides: [MeshArrays, string][] = [
      [eye.mesh, d.colors.iris],
      [mirrorX(eye.mesh), irisR],
    ]
    for (const [m, iris] of sides) {
      const c = document.createElement('canvas')
      c.width = c.height = 256
      paintEyeTexture(c, d, { a: eye.a, b: eye.b, R: eye.R }, iris)
      const tex = new CanvasTexture(c)
      tex.colorSpace = SRGBColorSpace
      tex.flipY = false
      this.disposables.push(tex)
      group.add(this.mesh(m.positions, m.indices, this.material('#ffffff', tex), m.uvs))
      boundaryEdges(m.positions, outwardNormals(m.positions, m.indices, this.center), m.indices, 0.6, edges)
    }
    if (eye.socket) {
      for (const s of [eye.socket, mirrorX(eye.socket)]) group.add(this.mesh(s.positions, s.indices, this.material(d.colors.eyeSocket)))
    }
    this.eyes = { group, edges: new Float32Array(edges), box: new Box3().setFromObject(group) }
    this.scene.add(group)
    return this.eyes
  }

  private nosePart(): Part {
    if (this.nose) return this.nose
    const group = new Group()
    const surface = { eval: (u: number, v: number) => this.model.evalUV(u, v), orientation: 1 as const }
    for (const poly of this.regions.nose) {
      try {
        const pm = meshPolygon(surface, poly, { boundary: 2, interior: 4 })
        const P = new Float32Array(pm.mesh.positions.length * 3)
        pm.mesh.positions.forEach((p, i) => P.set(p, i * 3))
        const I = new Uint32Array(pm.mesh.triangles.length * 3)
        pm.mesh.triangles.forEach((t, i) => I.set(t, i * 3))
        const pos = offset(P, outwardNormals(P, I, this.center), NOSE_LIFT)
        group.add(this.mesh(pos, I, this.material(this.design.colors.nose)))
      } catch {
        // A nose that will not mesh is left out of the picture.
      }
    }
    this.nose = { group, edges: new Float32Array(), box: new Box3().setFromObject(group) }
    this.scene.add(this.nose.group)
    return this.nose
  }

  async render(renderer: WebGLRenderer, s: StepScene, W: number, H: number, hero = false): Promise<PdfJpeg | null> {
    for (const p of this.parts.values()) p.group.visible = false
    for (const p of [this.shell, this.jaw, this.eyes, this.nose]) if (p) p.group.visible = false

    const shown: Part[] = []
    const fresh: Part[] = []
    const show = (p: Part | null, isFresh: boolean) => {
      if (!p) return
      p.group.visible = true
      shown.push(p)
      if (isFresh) fresh.push(p)
    }
    for (const id of s.done) show(this.part(id), false)
    for (const id of s.fresh) show(this.part(id), true)
    if (s.base) {
      const shell = this.shellParts()
      show(shell.head, !!s.freshBase)
      show(shell.jaw, !!s.freshBase || !!s.freshJaw)
      if (shell.jaw) {
        // Swing the jaw open about its hinge, at the back of its top edge, to show it moves.
        const b = shell.jaw.box
        const hinge = new Vector3(0, b.max.y, b.min.z + (b.max.z - b.min.z) * 0.08)
        shell.jaw.pose = s.freshJaw
          ? new Matrix4().makeTranslation(hinge.x, hinge.y, hinge.z).multiply(new Matrix4().makeRotationX(JAW_OPEN)).multiply(new Matrix4().makeTranslation(-hinge.x, -hinge.y, -hinge.z))
          : undefined
        const g = shell.jaw.group
        g.matrixAutoUpdate = false
        g.matrix.copy(shell.jaw.pose ?? new Matrix4())
        g.matrixWorldNeedsUpdate = true
      }
    }
    if (s.eyes) show(this.eyesPart(), !!s.freshEyes)
    if (s.nose) show(this.nosePart(), false)
    if (!shown.length) return null

    const outline = (ps: Part[]) => {
      const n = ps.reduce((a, p) => a + p.edges.length, 0)
      const out = new Float32Array(n)
      let o = 0
      for (const p of ps) {
        out.set(posedEdges(p), o)
        o += p.edges.length
      }
      return out
    }
    const freshEdges = outline(fresh)
    const doneEdges = outline(shown.filter((p) => !fresh.includes(p)))
    setSegments(this.fresh, freshEdges)
    setSegments(this.edgeLines, doneEdges)
    this.freshMat.resolution.set(W, H)
    this.edgeMat.resolution.set(W, H)

    this.frame(shown, fresh, W / H, hero || !!s.frontView, !!s.freshJaw, !!s.fromAbove)
    renderer.render(this.scene, this.camera)
    return jpeg(renderer.domElement)
  }

  /** Aim the camera: a three-quarter view, turned toward what this step adds (not for the cover or a step seen from the front). */
  private frame(shown: Part[], fresh: Part[], aspect: number, hero: boolean, sideOn = false, above = false) {
    const box = new Box3()
    for (const p of shown) box.union(posedBox(p))
    const c = box.getCenter(new Vector3())
    const radius = Math.max(40, box.getSize(new Vector3()).length() / 2)
    // A hinge reads best from the side, a little below the head.
    const dir = sideOn ? new Vector3(0.92, -0.08, 0.38).normalize() : new Vector3(0.55, 0.22, 0.8).normalize()
    if (!hero && !sideOn && fresh.length) {
      const fb = new Box3()
      for (const p of fresh) fb.union(posedBox(p))
      const fc = fb.getCenter(new Vector3())
      const to = fc.sub(this.center)
      to.y *= 0.6
      if (to.length() > 0.12 * radius) dir.add(to.normalize().multiplyScalar(1.4)).normalize()
    }
    // hair locks lie over the top of the head: look down on them
    const minY = above ? 0.75 : 0.12
    if (!sideOn && dir.y < minY) {
      dir.y = minY
      dir.normalize()
    }
    const cam = this.camera
    cam.aspect = aspect
    const half = (cam.fov * Math.PI) / 360
    const fit = Math.min(half, Math.atan(Math.tan(half) * aspect))
    const dist = radius / Math.sin(fit)
    cam.position.copy(c).addScaledVector(dir, dist)
    cam.near = Math.max(1, dist - radius * 2)
    cam.far = dist + radius * 2
    cam.up.set(0, 1, 0)
    cam.lookAt(c)
    cam.zoom = 1
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
    // Zoom in until the parts' corners fill the picture (the sphere above leaves a wide margin).
    let m = 0
    const v = new Vector3()
    for (const p of shown) {
      const b = posedBox(p)
      for (let k = 0; k < 8; k++) {
        v.set(k & 1 ? b.max.x : b.min.x, k & 2 ? b.max.y : b.min.y, k & 4 ? b.max.z : b.min.z).project(cam)
        m = Math.max(m, Math.abs(v.x), Math.abs(v.y))
      }
    }
    if (m > 0) {
      cam.zoom = Math.min(3, 0.92 / m)
      cam.updateProjectionMatrix()
    }
  }
}

function setSegments(lines: LineSegments2, pts: Float32Array) {
  const g = lines.geometry as LineSegmentsGeometry
  lines.visible = pts.length > 0
  if (!pts.length) return
  g.setPositions(pts)
  lines.computeLineDistances()
}

function mirrorPositions(p: Float32Array): Float32Array {
  const q = p.slice()
  for (let i = 0; i < q.length; i += 3) q[i] = -q[i]
  return q
}

function flipWinding(idx: Uint32Array): Uint32Array {
  const out = idx.slice()
  for (let i = 0; i < out.length; i += 3) {
    out[i + 1] = idx[i + 2]
    out[i + 2] = idx[i + 1]
  }
  return out
}

/** Vertex normals, turned to face away from the head's centre (pieces come in either winding). */
export function outwardNormals(pos: Float32Array, idx: Uint32Array, c: { x: number; y: number; z: number }): Float32Array {
  const n = new Float32Array(pos.length)
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3
    const b = idx[t + 1] * 3
    const d = idx[t + 2] * 3
    const ux = pos[b] - pos[a]
    const uy = pos[b + 1] - pos[a + 1]
    const uz = pos[b + 2] - pos[a + 2]
    const vx = pos[d] - pos[a]
    const vy = pos[d + 1] - pos[a + 1]
    const vz = pos[d + 2] - pos[a + 2]
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    for (const o of [a, b, d]) {
      n[o] += nx
      n[o + 1] += ny
      n[o + 2] += nz
    }
  }
  let sign = 0
  for (let i = 0; i < n.length; i += 3) {
    const l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1
    n[i] /= l
    n[i + 1] /= l
    n[i + 2] /= l
    sign += n[i] * (pos[i] - c.x) + n[i + 1] * (pos[i + 1] - c.y) + n[i + 2] * (pos[i + 2] - c.z)
  }
  if (sign < 0) for (let i = 0; i < n.length; i++) n[i] = -n[i]
  return n
}

function offset(pos: Float32Array, n: Float32Array, d: number): Float32Array {
  const out = new Float32Array(pos.length)
  for (let i = 0; i < pos.length; i++) out[i] = pos[i] + n[i] * d
  return out
}

/** Edges used by one triangle only (a piece's outline and holes), lifted `lift` mm along the normals. */
export function boundaryEdges(pos: Float32Array, n: Float32Array, idx: Uint32Array, lift: number, out: number[]) {
  const count = new Map<string, [number, number, number]>()
  for (let t = 0; t < idx.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = idx[t + k]
      const b = idx[t + ((k + 1) % 3)]
      const key = a < b ? `${a},${b}` : `${b},${a}`
      const e = count.get(key)
      if (e) e[2]++
      else count.set(key, [a, b, 1])
    }
  }
  for (const [a, b, c] of count.values()) {
    if (c !== 1) continue
    for (const v of [a, b]) out.push(pos[v * 3] + n[v * 3] * lift, pos[v * 3 + 1] + n[v * 3 + 1] * lift, pos[v * 3 + 2] + n[v * 3 + 2] * lift)
  }
}

function jpeg(canvas: HTMLCanvasElement): Promise<PdfJpeg | null> {
  return new Promise((resolve) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) return resolve(null)
        resolve({ bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height })
      },
      'image/jpeg',
      0.88,
    )
  })
}

const idle = () => new Promise<void>((r) => setTimeout(r, 0))
