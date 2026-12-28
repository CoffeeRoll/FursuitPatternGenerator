import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  DataTexture,
  Group,
  InstancedMesh,
  LinearFilter,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Vector3,
  type Material,
} from 'three'
import { FUR_LAYER, furDirections, furLayers, makeFurMaterial } from '../render/furMaterial'
import type { Vec3 } from '../geometry/vec'
import type { MeshArrays } from '../render/headGeometry'
import { toeColor, type HandpawDesign } from './design'
import { REGION, type PawMesh } from './mesh'
import { clawLength, clawPlacements, pawShape, type PawShape } from './shape'

/** The parts of the design that change the paw's shape (the rest only recolour it). */
export function pawShapeKey(d: HandpawDesign): string {
  const { hand, pairing, plump, cuffLength, toeSize, toeLength, sideToes, padSize, beanSize, padPuff, cuffBand } = d
  return JSON.stringify({ hand, pairing, plump, cuffLength, toeSize, toeLength, sideToes, padSize, beanSize, padPuff, cuffBand })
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
  highlight?: { regions: number[]; color: string; claws?: boolean } | null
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
      if (hl) c = hl.regions.includes(r) ? hlColor! : grey.clone().lerp(c, 0.25)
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

  const paw = new Group()
  let thinShells: PawObjects['thinShells'] = null
  const body = new Mesh(g, skin)
  // the realistic view's key-light shadow is cast by the skin
  body.userData.skin = true
  paw.add(body)
  if (furry) {
    const shellMesh = opts.shellMesh && opts.shellMesh !== mesh ? opts.shellMesh : null
    const sg = shellMesh ? geometryOf(shellMesh, false) : g
    sg.setAttribute('furDir', new BufferAttribute(furDirections((shellMesh ?? mesh).normals, PAW_FLOW, undefined, 0.35), 3))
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
    for (const c of clawPlacements(shape)) {
      const claw = new Mesh(cone, mat)
      claw.position.set(...c.base)
      claw.quaternion.setFromUnitVectors(up, new Vector3(...c.dir))
      paw.add(claw)
    }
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
    // a corner on a pad or the band keeps the triangle bare
    if ([a, b, c].some((r) => r === REGION.pad || r === REGION.band)) return -1
    return a === b || a === c ? a : b
  }
  return parts
    .map(({ region: want, color }) => {
      const remap = new Int32Array(region.length).fill(-1)
      const tris: number[] = []
      let n = 0
      for (let t = 0; t < indices.length; t += 3) {
        if (owner(t) !== want) continue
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
      return {
        mesh: { positions, normals, uvs: new Float32Array(n * 2), indices: new Uint32Array(tris) },
        flow: PAW_FLOW,
        color,
        pile: design.pile,
      }
    })
    .filter((s) => s.mesh.indices.length > 0)
}

export { LINING }
