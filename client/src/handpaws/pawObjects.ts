import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  DataTexture,
  Group,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Material,
} from 'three'
import { FUR_LAYER, furDirections, furLayers, makeFurMaterial } from '../render/furMaterial'
import type { Vec3 } from '../geometry/vec'
import type { MeshArrays } from '../render/headGeometry'
import { isBackPaw, liningColor, toeColor, type HandpawDesign } from './design'
import { REGION, type PawMesh } from './mesh'
import { clawLength, clawPlacements, pawShape, type PawShape } from './shape'
import { foldYZ, turnYZ, type OpenPaw } from './escapes'
import { wearerHand, type FingerName, type WearerHand } from './hand'
import { backPaw, bentClaw, bentLoop, radiusAt } from './backPaw'

/** The parts of the design that change the paw's shape (the rest only recolour it). */
export function pawShapeKey(d: HandpawDesign): string {
  const { style, hand, pairing, plump, cuffLength, toeSize, toeLength, sideToes, padSize, beanSize, padPuff, cuffBand } = d
  return JSON.stringify({ style, hand, pairing, plump, cuffLength, toeSize, toeLength, sideToes, padSize, beanSize, padPuff, cuffBand })
}

export interface PawObjectOptions {
  /** Fur shells over the body and toes (else the bare colours). */
  furry: boolean
  /**
   * Hair strands are drawn over the paw (the realistic view, see RealisticFur): no shells, the skin under the fur is
   * darkened so the gaps between the hairs read as depth, and the claws stand out of the fur.
   */
  strands?: boolean
  /**
   * A coarser surface to grow the fur shells from. Each shell redraws the whole surface and the fur hides its fine
   * detail, so a coarse one looks the same and draws several times faster.
   */
  shellMesh?: PawMesh
  /** Both paws, side by side (the left one mirrored), instead of the right one. */
  pair?: boolean
  /** A see-through paw in flat colours, to look at the hand inside. */
  seeThrough?: boolean
  /** Regions drawn in this colour instead of their own (a guide picture's highlight), and the rest greyed. */
  highlight?: { regions: number[]; color: string; claws?: boolean; loops?: boolean } | null
  /** The finger escapes, open or shut (`mesh` is then their surface): the fingertips, hand and folded claws. */
  open?: OpenPaw | null
  /** A back-of-hand paw's fingers bent this far (0 to 1; `mesh` is then bent to match): its claws and loops follow. */
  bend?: number
}

export interface PawObjects {
  group: Group
  /**
   * When there are fur shells: draw half of them, twice as far apart (`true`), or all of them. A quicker, coarser fur
   * for slow devices while the view moves.
   */
  thinShells: ((thin: boolean) => void) | null
  dispose: () => void
}

const LINING = '#d8d2c8'
const SKIN = '#e7b494'

/** Linear-light multiplier for the skin under hair strands (as on the head). */
export const SKIN_UNDER_STRANDS = 0.045

/** The fur mask: fur grows on the body and toes, not the pads or the ribbing. */
const furUv = (region: Uint8Array): Float32Array => {
  const uv = new Float32Array(region.length * 2)
  for (let i = 0; i < region.length; i++) {
    const r = region[i]
    uv[i * 2] = r === REGION.fur || r === REGION.toes ? 0.75 : 0.25
    uv[i * 2 + 1] = 0.5
  }
  return uv
}

/** The paw as three.js objects: the body (coloured by region), fur shells and claws. */
export function buildPawObjects(mesh: PawMesh, design: HandpawDesign, opts: PawObjectOptions): PawObjects {
  const disposables: { dispose: () => void }[] = []
  const group = new Group()
  const regionColor: Record<number, Color> = {
    [REGION.fur]: new Color(design.colors.fur),
    [REGION.toes]: new Color(toeColor(design)),
    [REGION.pad]: new Color(design.colors.pads),
    [REGION.band]: new Color(design.cuffBand ? design.colors.cuff : design.colors.fur),
    // a buttonhole's slit: the shadow inside it, or on dark fur a pale line, so it shows
    [REGION.slit]: slitColor(toeColor(design)),
    // a back-of-hand paw: its lining, the wearer's hand, and the elastic or the glove
    [REGION.lining]: new Color(liningColor(design)),
    [REGION.skin]: new Color(SKIN),
    [REGION.strap]: new Color(design.colors.cuff),
    [REGION.glove]: new Color(design.colors.cuff),
    [REGION.cap]: new Color(liningColor(design)),
  }
  const hl = opts.highlight
  const grey = new Color('#c9ccd3')
  const hlColor = hl ? new Color(hl.color) : null
  const see = !!opts.seeThrough && !hl
  const strands = !!opts.strands && !hl && !see
  const furry = opts.furry && !hl && !strands && !see
  const colorsOf = (m: PawMesh, shade: boolean) => {
    const colors = new Float32Array(m.region.length * 3)
    for (let i = 0; i < m.region.length; i++) {
      const r = m.region[i]
      let c = regionColor[r] ?? regionColor[REGION.fur]
      // the wearer's hand isn't part of what is sewn: kept in a paler skin colour
      if (hl) c = hl.regions.includes(r) ? hlColor! : grey.clone().lerp(c, r === REGION.skin ? 0.6 : 0.25)
      const k = shade && (r === REGION.fur || r === REGION.toes) ? SKIN_UNDER_STRANDS : 1
      colors[i * 3] = c.r * k
      colors[i * 3 + 1] = c.g * k
      colors[i * 3 + 2] = c.b * k
    }
    return colors
  }
  const geometryOf = (m: PawMesh, shade: boolean) => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(m.positions, 3))
    g.setAttribute('normal', new BufferAttribute(m.normals, 3))
    g.setAttribute('color', new BufferAttribute(colorsOf(m, shade), 3))
    g.setAttribute('uv', new BufferAttribute(furUv(m.region), 2))
    g.setIndex(new BufferAttribute(m.indices, 1))
    g.computeBoundingSphere()
    disposables.push(g)
    return g
  }
  const g = geometryOf(mesh, strands)
  const skin = new MeshStandardMaterial({ vertexColors: true, roughness: furry || strands ? 0.75 : 0.85 })
  if (see) seeThroughMaterial(skin)
  disposables.push(skin)

  const back = isBackPaw(design)
  const bend = opts.bend ?? 0
  const paw = new Group()
  let thinShells: PawObjects['thinShells'] = null
  const body = new Mesh(g, skin)
  // the realistic view's key-light shadow is cast by the skin
  body.userData.skin = true
  paw.add(body)
  const open = opts.open ?? null
  if (open?.fold && open.amount > 0 && !see) {
    // inside the opening: the lining
    const lining = new MeshStandardMaterial({ color: LINING, roughness: 0.9, side: BackSide })
    disposables.push(lining)
    paw.add(new Mesh(g, lining))
  }
  if (furry) {
    let shellMesh = opts.shellMesh && opts.shellMesh !== mesh ? opts.shellMesh : null
    // a back-of-hand paw's hand, straps and glove grow no fur: shells over the paw alone draw far quicker
    if (back) shellMesh = furredPart(shellMesh ?? mesh)
    const sg = shellMesh ? geometryOf(shellMesh, false) : g
    const sm = shellMesh ?? mesh
    sg.setAttribute('furDir', new BufferAttribute(furDirections(sm.normals, PAW_FLOW, sm.flow, 0.35), 3))
    const mask = new DataTexture(new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1)
    mask.magFilter = LinearFilter
    mask.minFilter = LinearFilter
    mask.needsUpdate = true
    disposables.push(mask)
    // diffuse light only: a third cheaper per pixel, and this rough fur hardly shines anyway
    const fur = makeFurMaterial({ color: '#ffffff', mask, lambert: true })
    fur.material.vertexColors = true
    disposables.push(fur.material)
    const layers = furLayers(design.pile)
    fur.uniforms.uFurLen.value = design.pile
    fur.uniforms.uFurLayers.value = layers
    fur.uniforms.uFurSpacing.value = 0.95
    fur.uniforms.uFurGravity.value.set(0, -0.2, 0)
    const shells = new InstancedMesh(sg, fur.material, layers)
    const id = new Matrix4()
    for (let i = 0; i < layers; i++) shells.setMatrixAt(i, id)
    shells.frustumCulled = false
    // kept out of the contact shadow: drawn by cameras that enable the fur layer
    shells.layers.set(FUR_LAYER)
    shells.userData.furLayers = layers
    thinShells = (thin) => {
      const n = thin ? Math.ceil(layers / 2) : layers
      fur.uniforms.uFurLayers.value = n
      // both paws of a pair (the left one is a copy)
      group.traverse((o) => {
        if (o instanceof InstancedMesh && o.userData.furLayers) o.count = n
      })
    }
    disposables.push(shells)
    paw.add(shells)
  }
  if (design.claws) {
    const shape = pawShape(design)
    const len = furry || strands ? clawLength(design.pile) : 17
    const mat: Material = new MeshStandardMaterial({ color: hl ? (hl.claws ? hl.color : '#9da2ad') : design.colors.claws, roughness: 0.35, metalness: 0.05 })
    if (see) seeThroughMaterial(mat)
    disposables.push(mat)
    const cone = new ConeGeometry(7, len, 18, 8)
    // curved toward the palm
    const pa = cone.getAttribute('position')
    for (let i = 0; i < pa.count; i++) {
      const t = (pa.getY(i) + len / 2) / len
      pa.setZ(i, pa.getZ(i) - t * t * 5)
    }
    cone.computeVertexNormals()
    cone.translate(0, len / 2, 0)
    disposables.push(cone)
    const up = new Vector3(0, 1, 0)
    const bp = back ? backPaw(design) : null
    for (const c of bp ? bp.claws : clawPlacements(shape)) {
      const claw = new Mesh(cone, mat)
      let { base, dir } = bp ? bentClaw(bp, c, bend) : c
      if (open?.fold) {
        // on the folded-back toes
        const f = foldYZ(open.fold, base[1], base[2], open.amount)
        base = [base[0], f.y, f.z]
        dir = turnYZ(dir, f.turn)
      }
      claw.position.set(...base)
      claw.quaternion.setFromUnitVectors(up, new Vector3(...dir))
      paw.add(claw)
    }
  }
  if (back) {
    // the elastic loops round the fingers
    const bp = backPaw(design)
    if (bp.loops.length) {
      const mat = new MeshStandardMaterial({ color: hl ? (hl.loops ? hl.color : grey.clone().lerp(new Color(design.colors.cuff), 0.25)) : design.colors.cuff, roughness: 0.6 })
      disposables.push(mat)
      for (const l of bp.loops) {
        const c = bp.chains[l.chain]
        const tube = 1.6
        const ring = new TorusGeometry(radiusAt(c, l.u) + tube * 0.7, tube, 8, 36)
        disposables.push(ring)
        const f = bentLoop(bp, l, bend)
        const m = new Mesh(ring, mat)
        m.matrixAutoUpdate = false
        // the torus lies in its xy plane: x across the finger, z along it
        const side = new Vector3(...f.axis)
        const along = new Vector3(...f.along)
        m.matrix.makeBasis(side, along.clone().cross(side).normalize(), along).setPosition(...f.centre)
        paw.add(m)
      }
    }
  }
  if (open?.tips.length && !see) {
    // the fingertips out through the buttonholes (seen through, the hand's own fingers come out through them)
    const ball = new SphereGeometry(1, 32, 16)
    disposables.push(ball)
    const tipMat: Material = new MeshStandardMaterial({ color: hl ? grey.clone().lerp(new Color(SKIN), 0.25) : SKIN, roughness: 0.7 })
    if (see) seeThroughMaterial(tipMat)
    disposables.push(tipMat)
    for (const o of open.tips) {
      const e = new Mesh(ball, tipMat)
      e.matrixAutoUpdate = false
      e.matrix
        .makeBasis(new Vector3(...o.along), new Vector3(...o.across), new Vector3(...o.normal))
        .scale(new Vector3(...o.size))
        .setPosition(...o.centre)
      paw.add(e)
    }
  }
  if (open?.hand && !see) {
    // the fingers out of an open flip-top
    const skinMat = new MeshStandardMaterial({ color: hl ? grey.clone().lerp(new Color(SKIN), 0.25) : SKIN, roughness: 0.7 })
    disposables.push(skinMat)
    const hand = handGroup(wearerHand(design, pawShape(design)), () => skinMat)
    disposables.push(hand)
    paw.add(hand.group)
  }
  if (opts.pair) {
    const gap = pairGap(pawShape(design))
    paw.position.x = gap
    const left = paw.clone()
    left.scale.x = -1
    left.position.x = -gap
    group.add(paw, left)
  } else group.add(paw)
  return { group, thinShells, dispose: () => disposables.forEach((d) => d.dispose()) }
}

/** The wearer's hand as capsules: the fingers (each in the material `mat` gives it) and the palm. */
export function handGroup(hand: WearerHand, mat: (finger: FingerName | 'palm') => Material): { group: Group; dispose: () => void } {
  const group = new Group()
  const geometries: BufferGeometry[] = []
  const up = new Vector3(0, 1, 0)
  for (const f of hand.fingers)
    for (const c of f.bones) {
      const a = new Vector3(...c.a)
      const b = new Vector3(...c.b)
      const geo = new CapsuleGeometry(c.r, a.distanceTo(b), 8, 16)
      geometries.push(geo)
      const m = new Mesh(geo, mat(f.name))
      m.position.copy(a).add(b).multiplyScalar(0.5)
      m.quaternion.copy(new Quaternion().setFromUnitVectors(up, b.clone().sub(a).normalize()))
      group.add(m)
    }
  // the palm: a capsule flattened to the hand's width
  const { palm } = hand
  const pa = new Vector3(...palm.a)
  const pb = new Vector3(...palm.b)
  const geo = new CapsuleGeometry(palm.halfThick, pa.distanceTo(pb), 8, 24)
  geometries.push(geo)
  const pm = new Mesh(geo, mat('palm'))
  pm.position.copy(pa).add(pb).multiplyScalar(0.5)
  pm.scale.set(palm.halfWidth / palm.halfThick, 1, 1)
  group.add(pm)
  return { group, dispose: () => geometries.forEach((g) => g.dispose()) }
}

/** A faint, see-through surface that leaves what is inside it in view. */
function seeThroughMaterial(m: Material) {
  m.transparent = true
  m.opacity = 0.28
  m.depthWrite = false
}

/** How far each paw of a pair sits from the middle (mm). */
export const pairGap = (shape: PawShape) => shape.bodyWidth * 0.62 + 24

/** Where the paws are drawn: the right paw as built, or a pair with the left one mirrored. */
export function pawPlacements(shape: PawShape, pair: boolean): Matrix4[] {
  if (!pair) return [new Matrix4()]
  const gap = pairGap(shape)
  return [new Matrix4().makeTranslation(gap, 0, 0), new Matrix4().makeTranslation(-gap, 0, 0).multiply(new Matrix4().makeScale(-1, 1, 1))]
}

/** The way the paw's fur lies: toward the toes. */
export const PAW_FLOW: Vec3 = [0, 1, 0]

/** A furred part of the paw for the hair strands: its surface, colour and pile. */
export interface PawFurSurface {
  mesh: MeshArrays
  flow: Vec3
  color: string
  pile: number
}

/**
 * The paw's fur for the realistic view: the body and the toes as separate surfaces (their colours can differ), without
 * the pads or the ribbing. A triangle goes with the region most of its corners are in.
 */
export function pawFurSurfaces(mesh: PawMesh, design: HandpawDesign): PawFurSurface[] {
  const parts: { region: number; color: string }[] = [
    { region: REGION.fur, color: design.colors.fur },
    { region: REGION.toes, color: toeColor(design) },
  ]
  const { region, indices } = mesh
  const owner = (t: number) => {
    const a = region[indices[t]]
    const b = region[indices[t + 1]]
    const c = region[indices[t + 2]]
    // a corner off the fur (a pad, the band, a slit; a back-of-hand paw's lining, hand, straps or glove) keeps the triangle bare
    if ([a, b, c].some((r) => r !== REGION.fur && r !== REGION.toes)) return -1
    return a === b || a === c ? a : b
  }
  // an open flip-top's folded toes lie the other way: a surface of their own
  const flow = mesh.flow
  const folded = (t: number) => !!flow && flow[indices[t] * 3 + 1] < 0
  const groups = parts.flatMap((p) => (flow ? [false, true] : [false]).map((f) => ({ ...p, folded: f })))
  return groups
    .map(({ region: want, color, folded: wantFolded }) => {
      const remap = new Int32Array(region.length).fill(-1)
      const tris: number[] = []
      let n = 0
      const sum: Vec3 = [0, 0, 0]
      for (let t = 0; t < indices.length; t += 3) {
        if (owner(t) !== want || folded(t) !== wantFolded) continue
        if (flow) for (let k = 0; k < 3; k++) sum[k] += flow[indices[t] * 3 + k]
        for (let k = 0; k < 3; k++) {
          const v = indices[t + k]
          if (remap[v] < 0) remap[v] = n++
          tris.push(remap[v])
        }
      }
      const positions = new Float32Array(n * 3)
      const normals = new Float32Array(n * 3)
      for (let v = 0; v < region.length; v++) {
        const i = remap[v]
        if (i < 0) continue
        for (let k = 0; k < 3; k++) {
          positions[i * 3 + k] = mesh.positions[v * 3 + k]
          normals[i * 3 + k] = mesh.normals[v * 3 + k]
        }
      }
      const l = Math.hypot(...sum)
      return {
        mesh: { positions, normals, uvs: new Float32Array(n * 2), indices: new Uint32Array(tris) },
        flow: flow && l > 0 ? ([sum[0] / l, sum[1] / l, sum[2] / l] as Vec3) : PAW_FLOW,
        color,
        pile: design.pile,
      }
    })
    .filter((s) => s.mesh.indices.length > 0)
}

export { LINING }

/** The triangles of a mesh with fur on all their corners, as a mesh of their own. */
function furredPart(mesh: PawMesh): PawMesh {
  const { region, indices } = mesh
  const furred = (r: number) => r === REGION.fur || r === REGION.toes
  const remap = new Int32Array(region.length).fill(-1)
  const tris: number[] = []
  let n = 0
  for (let t = 0; t < indices.length; t += 3) {
    if (!furred(region[indices[t]]) && !furred(region[indices[t + 1]]) && !furred(region[indices[t + 2]])) continue
    for (let k = 0; k < 3; k++) {
      const v = indices[t + k]
      if (remap[v] < 0) remap[v] = n++
      tris.push(remap[v])
    }
  }
  const out: PawMesh = { positions: new Float32Array(n * 3), normals: new Float32Array(n * 3), indices: new Uint32Array(tris), region: new Uint8Array(n) }
  if (mesh.flow) out.flow = new Float32Array(n * 3)
  for (let v = 0; v < region.length; v++) {
    const i = remap[v]
    if (i < 0) continue
    out.region[i] = region[v]
    for (let k = 0; k < 3; k++) {
      out.positions[i * 3 + k] = mesh.positions[v * 3 + k]
      out.normals[i * 3 + k] = mesh.normals[v * 3 + k]
      if (mesh.flow) out.flow![i * 3 + k] = mesh.flow[v * 3 + k]
    }
  }
  return out
}

/** The colour a buttonhole's slit is drawn in on fur of this colour: darker, or lighter when the fur is too dark to show a shadow. */
export function slitColor(fur: string): Color {
  const c = new Color(fur)
  return c.getHSL({ h: 0, s: 0, l: 0 }).l < 0.22 ? c.lerp(new Color('#ffffff'), 0.4) : c.multiplyScalar(0.3)
}
