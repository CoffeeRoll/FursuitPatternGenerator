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
import { furDirections, furLayers, makeFurMaterial } from '../render/furMaterial'
import { toeColor, type HandpawDesign } from './design'
import { REGION, type PawMesh } from './mesh'
import { clawLength, clawPlacements, pawShape } from './shape'

/** The parts of the design that change the paw's shape (the rest only recolour it). */
export function pawShapeKey(d: HandpawDesign): string {
  const { hand, pairing, plump, cuffLength, toeSize, padSize, beanSize, padPuff, cuffBand } = d
  return JSON.stringify({ hand, pairing, plump, cuffLength, toeSize, padSize, beanSize, padPuff, cuffBand })
}

export interface PawObjectOptions {
  /** Fur shells over the body and toes (else the bare colours). */
  furry: boolean
  /** Both paws, side by side (the left one mirrored), instead of the right one. */
  pair?: boolean
  /** Regions drawn in this colour instead of their own (a guide picture's highlight), and the rest greyed. */
  highlight?: { regions: number[]; color: string; claws?: boolean } | null
}

export interface PawObjects {
  group: Group
  dispose: () => void
}

const LINING = '#d8d2c8'

/** The paw as three.js objects: the body (coloured by region), fur shells and claws. */
export function buildPawObjects(mesh: PawMesh, design: HandpawDesign, opts: PawObjectOptions): PawObjects {
  const disposables: { dispose: () => void }[] = []
  const group = new Group()
  const count = mesh.region.length
  const regionColor: Record<number, Color> = {
    [REGION.fur]: new Color(design.colors.fur),
    [REGION.toes]: new Color(toeColor(design)),
    [REGION.pad]: new Color(design.colors.pads),
    [REGION.band]: new Color(design.cuffBand ? design.colors.cuff : design.colors.fur),
  }
  const hl = opts.highlight
  const grey = new Color('#c9ccd3')
  const hlColor = hl ? new Color(hl.color) : null
  const colors = new Float32Array(count * 3)
  const uv = new Float32Array(count * 2)
  for (let i = 0; i < count; i++) {
    const r = mesh.region[i]
    let c = regionColor[r] ?? regionColor[REGION.fur]
    if (hl) c = hl.regions.includes(r) ? hlColor! : grey.clone().lerp(c, 0.25)
    colors[i * 3] = c.r
    colors[i * 3 + 1] = c.g
    colors[i * 3 + 2] = c.b
    // the fur mask: fur grows on the body and toes, not the pads or the ribbing
    uv[i * 2] = r === REGION.fur || r === REGION.toes ? 0.75 : 0.25
    uv[i * 2 + 1] = 0.5
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(mesh.positions, 3))
  g.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
  g.setAttribute('color', new BufferAttribute(colors, 3))
  g.setAttribute('uv', new BufferAttribute(uv, 2))
  g.setIndex(new BufferAttribute(mesh.indices, 1))
  g.computeBoundingSphere()
  disposables.push(g)
  const skin = new MeshStandardMaterial({ vertexColors: true, roughness: opts.furry ? 0.75 : 0.85 })
  disposables.push(skin)

  const paw = new Group()
  paw.add(new Mesh(g, skin))
  if (opts.furry && !hl) {
    g.setAttribute('furDir', new BufferAttribute(furDirections(mesh.normals, [0, 1, 0], undefined, 0.35), 3))
    const mask = new DataTexture(new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1)
    mask.magFilter = LinearFilter
    mask.minFilter = LinearFilter
    mask.needsUpdate = true
    disposables.push(mask)
    const fur = makeFurMaterial({ color: '#ffffff', mask })
    fur.material.vertexColors = true
    disposables.push(fur.material)
    const layers = furLayers(design.pile)
    fur.uniforms.uFurLen.value = design.pile
    fur.uniforms.uFurLayers.value = layers
    fur.uniforms.uFurSpacing.value = 0.95
    fur.uniforms.uFurGravity.value.set(0, -0.2, 0)
    const shells = new InstancedMesh(g, fur.material, layers)
    const id = new Matrix4()
    for (let i = 0; i < layers; i++) shells.setMatrixAt(i, id)
    shells.frustumCulled = false
    disposables.push(shells)
    paw.add(shells)
  }
  if (design.claws) {
    const shape = pawShape(design)
    const len = opts.furry && !hl ? clawLength(design.pile) : 17
    const mat: Material = new MeshStandardMaterial({ color: hl ? (hl.claws ? hl.color : '#9da2ad') : design.colors.claws, roughness: 0.35, metalness: 0.05 })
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
    const shape = pawShape(design)
    const gap = shape.bodyWidth * 0.62 + 24
    paw.position.x = gap
    const left = paw.clone()
    left.scale.x = -1
    left.position.x = -gap
    group.add(paw, left)
  } else group.add(paw)
  return { group, dispose: () => disposables.forEach((d) => d.dispose()) }
}

export { LINING }
