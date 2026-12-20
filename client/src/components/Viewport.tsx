import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { ContactShadows, Line, OrbitControls } from '@react-three/drei'
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  FrontSide,
  InstancedMesh,
  Matrix4,
  type PerspectiveCamera,
  type Texture,
  Vector3,
} from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { MeshArrays } from '../render/headGeometry'
import { meshOutline } from '../render/meshOutline'
import { SEAM_COLORS, SEAM_PASS_THROUGH } from '../state/seamActions'
import { useStore, type CameraView } from '../state/store'
import type { HeadScene, MouthScene } from '../hooks/useHeadScene'
import { poseMesh } from '../render/splitHead'
import { DEG, type Vec3, cross, normalize, sub } from '../geometry/vec'
import { furDirections, furLayers, makeFurMaterial } from '../render/furMaterial'
import { sampleFlow, type FlowField } from '../render/furFlow'
import { HEAD_FUR_FLOW, maxPile, pileAt } from '../model/fur'
import { PILE_MAX, earParamsFor } from '../model/design'
import { earObstacles, hairBaseModel, type LockShape } from '../model/hairLocks'
import type { HeadModel } from '../model/headModel'
import { LOCK_COMB, buildLocksCached, lockShade, lockShellPile, newLockCache, publishDrawnLengths, shadeHex } from '../render/lockGeometry'
import { useFurFlow } from '../hooks/useFurFlow'
import { RealisticFur, type FurSurface, type HairStrands } from './RealisticFur'
import { SeamEditor } from './SeamEditor'
import type { SeamLayer } from '../model/regions'
import { PickOutline, PiecePicker } from './PiecePicker'
import type { PickTarget } from '../model/picking'
import { Mannequin } from './Mannequin'
import { THROAT_U, buildSkirt, buildSkirtMesh, skirtPanels, type SkirtSurface } from '../model/neckSkirt'
import type { NeckSkirt } from '../model/design'
import { buildCheekFluffMesh, buildHairMesh, buildPatchMesh } from '../render/hairGeometry'
import { puffFurLook, puffOf } from '../model/hair'
import { TEMPLATE_FLOOR, wearerFrame } from '../model/mannequin'
import { TEMPLATE_EYE } from '../model/vision'
import type { HeadRegions } from '../model/regions'
import type { FurCheck } from '../pattern/buildPattern'
import type { VisionReport } from '../model/vision'

/** Fallback comb directions until the pattern's nap is known. */
const HEAD_FLOW: Vec3 = HEAD_FUR_FLOW
const EAR_FLOW: Vec3 = [0, 1, -0.25]
/** Fallback comb for the hair puff (it has its own per vertex). */
const HAIR_FLOW: Vec3 = [0, 0, -1]
/** Fallback comb for the cheek fluff (back and a little down). */
const CHEEK_FLOW: Vec3 = [0, -0.3, -1]
/** The neck skirt's fur is combed down. */
const SKIRT_FLOW: Vec3 = [0, -1, 0]

/**
 * Shell-texture fur over a mesh: one instanced draw, one instance per shell.
 * `length` is the pile at mask value 1; `pile` is the longest pile drawn (sets the shell count).
 */
function FurShells({
  mesh,
  map,
  color,
  mask,
  flow,
  length,
  pile,
  lift = 0,
  comb = 1,
}: {
  mesh: MeshArrays
  map?: Texture
  color?: string
  mask?: Texture
  flow: Vec3
  length: number
  pile: number
  /** Fur that stands up (0..1). */
  lift?: number
  /** How hard the fur is combed along the flow (1 = as the head's fur). */
  comb?: number
}) {
  const geom = useMemo(() => {
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(mesh.positions, 3))
    g.setAttribute('uv', new BufferAttribute(mesh.uvs, 2))
    g.setIndex(new BufferAttribute(mesh.indices, 1))
    if (mesh.normals.length) g.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
    else g.computeVertexNormals()
    g.setAttribute('furDir', new BufferAttribute(furDirections(g.getAttribute('normal').array, flow, mesh.flow, lift, comb), 3))
    if (mesh.shade) g.setAttribute('color', new BufferAttribute(shadeColors(mesh.shade), 3))
    return g
  }, [mesh, flow, lift, comb])
  useEffect(() => () => geom.dispose(), [geom])
  const shaded = !!mesh.shade
  const fur = useMemo(() => {
    const f = makeFurMaterial({ map, color, mask })
    f.material.vertexColors = shaded
    return f
  }, [map, color, mask, shaded])
  useEffect(() => () => fur.material.dispose(), [fur])
  const layers = furLayers(pile)
  fur.uniforms.uFurLen.value = length
  fur.uniforms.uFurLayers.value = layers
  const inst = useMemo(() => {
    const m = new InstancedMesh(geom, fur.material, layers)
    const id = new Matrix4()
    for (let i = 0; i < layers; i++) m.setMatrixAt(i, id)
    m.frustumCulled = false
    return m
  }, [geom, fur, layers])
  useEffect(() => () => inst.dispose(), [inst])
  return <primitive object={inst} />
}

function useGeometry(mesh: MeshArrays) {
  const geom = useMemo(() => new BufferGeometry(), [])
  useEffect(() => {
    geom.setAttribute('position', new BufferAttribute(mesh.positions, 3))
    geom.setAttribute('uv', new BufferAttribute(mesh.uvs, 2))
    geom.setIndex(new BufferAttribute(mesh.indices, 1))
    if (mesh.normals.length) geom.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
    else geom.computeVertexNormals()
    if (mesh.shade) geom.setAttribute('color', new BufferAttribute(shadeColors(mesh.shade), 3))
    else geom.deleteAttribute('color')
    geom.computeBoundingSphere()
  }, [geom, mesh])
  useEffect(() => () => geom.dispose(), [geom])
  return geom
}

interface FurView {
  mask: Texture
  /** Longest pile on the head (mm). */
  pile: number
  /** Nap from the pattern, if worked out yet. */
  field: FlowField | null
}

/** Attach the pattern's nap to a head-layout mesh (before posing). */
function withFlow(mesh: MeshArrays, field: FlowField | null | undefined): MeshArrays {
  return field ? { ...mesh, flow: sampleFlow(field, mesh.uvs) } : mesh
}

/**
 * Skin shading under the fur: furred areas (by the pile mask) are darkened so gaps between the
 * hairs read as depth, while bare areas such as the nose keep their painted colour.
 */
function useSkinShade(mask: Texture, shade: number) {
  const uniforms = useRef({ uFurMask: { value: mask }, uFurShade: { value: shade } })
  useEffect(() => {
    uniforms.current.uFurMask.value = mask
    uniforms.current.uFurShade.value = shade
  }, [mask, shade])
  return useCallback(
    (shader: { uniforms: Record<string, { value: unknown }>; fragmentShader: string }) => {
      shader.uniforms.uFurMask = uniforms.current.uFurMask
      shader.uniforms.uFurShade = uniforms.current.uFurShade
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uFurMask;\nuniform float uFurShade;')
        .replace(
          '#include <map_fragment>',
          '#include <map_fragment>\n  diffuseColor.rgb *= mix(1.0, uFurShade, smoothstep(0.0, 0.03, texture2D(uFurMask, vMapUv).r));',
        )
    },
    [],
  )
}

/** Linear-light multipliers for the skin under strands (Realistic) and under shells (Fluffy). */
const SKIN_UNDER_STRANDS = 0.045
const SKIN_UNDER_SHELLS = 0.153

function Head({
  mesh,
  texture,
  furMask,
  wireframe,
  ghost,
  fur,
  strands,
}: {
  mesh: MeshArrays
  texture: Texture
  /** Pile mask: where the head has fur. */
  furMask: Texture
  wireframe: boolean
  ghost: boolean
  fur?: FurView | null
  /** Hair strands are drawn over this head: darken the skin under them. */
  strands?: boolean
}) {
  const geom = useGeometry(mesh)
  const furry = !!fur && !wireframe && !ghost
  const skinShade = useSkinShade(furMask, strands ? SKIN_UNDER_STRANDS : furry ? SKIN_UNDER_SHELLS : 1)
  const field = furry ? fur.field : null
  const furMesh = useMemo(() => (mesh.flow ? mesh : withFlow(mesh, field)), [mesh, field])
  return (
    <group>
      {furry && <FurShells mesh={furMesh} map={texture} mask={fur.mask} flow={HEAD_FLOW} length={PILE_MAX} pile={fur.pile} />}
      <mesh geometry={geom} castShadow receiveShadow userData={{ skin: true, headSurface: true }}>
        {/* Keyed: switching to see-through needs a new shader (three bakes opacity in). */}
        <meshStandardMaterial
          key={ghost ? 'ghost' : 'solid'}
          map={texture}
          onBeforeCompile={skinShade}
          alphaTest={ghost ? 0.1 : 0.5}
          side={FrontSide}
          roughness={0.92}
          metalness={0}
          wireframe={wireframe}
          transparent={ghost}
          opacity={ghost ? 0.38 : 1}
          depthWrite={!ghost}
        />
      </mesh>
      {!wireframe && !ghost && (
        <mesh geometry={geom}>
          <meshStandardMaterial map={texture} color="#3b3330" alphaTest={0.5} side={BackSide} roughness={1} />
        </mesh>
      )}
    </group>
  )
}

const EYE_PICK = { left: { kind: 'eye', side: 'left', part: 'iris' }, right: { kind: 'eye', side: 'right', part: 'iris' } } as const satisfies Record<string, PickTarget>
const SOCKET_PICK = { left: { kind: 'eye', side: 'left', part: 'socket' }, right: { kind: 'eye', side: 'right', part: 'socket' } } as const satisfies Record<string, PickTarget>

function Part({
  mesh,
  color,
  map,
  roughness = 0.9,
  wireframe,
  furPile,
  strands,
  flow = EAR_FLOW,
  ghost = false,
  ghostOpacity = 0.38,
  lift,
  comb,
  pick,
  eyeArt,
  passThrough = false,
}: {
  mesh: MeshArrays
  color?: string
  map?: Texture
  roughness?: number
  wireframe?: boolean
  /** Fur pile (the surface is wound to face outward). */
  furPile?: number
  /** Hair strands are drawn over this part: darken it. */
  strands?: boolean
  /** Direction the fur is combed. */
  flow?: Vec3
  /** See-through, like the head in the Wearer view. */
  ghost?: boolean
  /** Opacity when see-through. */
  ghostOpacity?: number
  /** Fur that stands up (0..1). */
  lift?: number
  /** How hard the fur is combed along the flow (hair locks; default 1). */
  comb?: number
  /** What a click on this part picks for the colour and pile card. */
  pick?: PickTarget
  /** Eye artwork (texture half-extent and iris radius, mm): a click finds the iris or pupil. */
  eyeArt?: { R: number; iris: number }
  /** Move seam and Draw seam reach the head through this part (the hair and cheek fluff in the Seams tab). */
  passThrough?: boolean
}) {
  const geom = useGeometry(mesh)
  const furry = !!furPile && !wireframe
  return (
    <>
      {furry && <FurShells mesh={mesh} color={color} flow={flow} length={furPile} pile={furPile} lift={lift} comb={comb} />}
      <mesh geometry={geom} castShadow userData={{ skin: true, pick, eyeArt, passThrough }}>
        <meshStandardMaterial
          key={(ghost ? 'ghost' : 'solid') + (mesh.shade ? '-shaded' : '')}
          color={strands ? shade(color ?? '#888888', 0.55) : furry ? shade(color ?? '#888888', 0.55) : map ? '#ffffff' : color}
          map={map ?? null}
          vertexColors={!!mesh.shade}
          side={DoubleSide}
          roughness={roughness}
          wireframe={wireframe}
          transparent={ghost}
          opacity={ghost ? ghostOpacity : 1}
          depthWrite={!ghost}
        />
      </mesh>
    </>
  )
}

/** Opacity of the hair puff and cheek fluff in the Seams tab: faint, so the head's seams show through. */
const SEAMS_FAINT = 0.5

/** The open edges of parts that are their own pieces of fur, drawn like the colour seams: dark with a light edge. */
function PartOutlines({ meshes }: { meshes: MeshArrays[] }) {
  const lines = useMemo(
    () =>
      meshes.flatMap((m) => {
        const pts = meshOutline(m, 0.7)
        return meshOutline(m, 0.4)
          .map((edge, i) => ({ edge, pts: pts[i] }))
          .filter((l) => l.pts.length > 1)
      }),
    [meshes],
  )
  return (
    <group>
      {lines.map((l, i) => (
        <group key={i}>
          <Line points={l.edge} color={SEAM_COLORS.colourEdge} lineWidth={4.6} renderOrder={1} depthWrite={false} />
          <Line points={l.pts} color={SEAM_COLORS.colour} lineWidth={2} renderOrder={2} />
        </group>
      ))}
    </group>
  )
}

/** In the Seams tab: each hair lock's sewn root, drawn on the head as its sew line (a colour seam). */
function LockRootLines({ model, shapes }: { model: HeadModel; shapes: readonly LockShape[] }) {
  const lines = useMemo(() => {
    return shapes.map((sh) => {
      const [a, b] = sh.rootLine
      const pts: Vec3[] = []
      for (let i = 0; i <= 8; i++) {
        const t = i / 8
        const prm = model.paramOf([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t])
        const p = model.point(prm.z, prm.theta)
        const n = model.normal(prm.z, prm.theta)
        pts.push([p[0] + n[0] * 0.7, p[1] + n[1] * 0.7, p[2] + n[2] * 0.7])
      }
      return pts
    })
  }, [model, shapes])
  return (
    <group>
      {lines.map((pts, i) => (
        <group key={i}>
          <Line points={pts} color={SEAM_COLORS.colourEdge} lineWidth={4.6} renderOrder={1} depthWrite={false} />
          <Line points={pts} color={SEAM_COLORS.colour} lineWidth={2} renderOrder={2} />
        </group>
      ))}
    </group>
  )
}

/** A per-vertex brightness as an RGB colour attribute. */
function shadeColors(shade: Float32Array): Float32Array {
  const c = new Float32Array(shade.length * 3)
  for (let i = 0; i < shade.length; i++) c[3 * i] = c[3 * i + 1] = c[3 * i + 2] = shade[i]
  return c
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16)
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * k))
  return `rgb(${c[0]},${c[1]},${c[2]})`
}

/** Seam lines between the neck skirt pieces, just off the surface. */
/** The fur neck's seams; `sewn`: drawn like the colour seams (the Seams tab), else as fine dashes. */
function SkirtSeams({ surface, skirt, sewn = false }: { surface: SkirtSurface; skirt: NeckSkirt; sewn?: boolean }) {
  const lines = useMemo(() => {
    const off = (u: number, v: number): Vec3 => {
      const p = surface.eval(u, v)
      const a = surface.eval(u + 0.01, v)
      const b = surface.eval(u, Math.min(1, v + 0.01))
      const c = surface.eval(u, Math.max(0, v - 0.01))
      const n = normalize(cross(sub(b, c), sub(a, p)), [0, 0, 1])
      return [p[0] + n[0] * 1.2, p[1] + n[1] * 1.2, p[2] + n[2] * 1.2]
    }
    // Every run of edges between pieces (not the top or the hem), the mirrored pieces' included, once each.
    const wrap = (u: number) => Math.atan2(Math.sin(u), Math.cos(u))
    const key = (p: [number, number]) => `${Math.round(wrap(p[0]) * 100)},${Math.round(p[1] * 100)}`
    const runs = new Map<string, [number, number][]>()
    for (const panel of skirtPanels(skirt))
      for (const sign of panel.side === 'L' ? [1, -1] : [1]) {
        let run: [number, number][] = []
        const flush = () => {
          if (run.length > 1) {
            const k = [key(run[0]), key(run[run.length - 1]), key(run[run.length >> 1])].sort().join('|')
            runs.set(k, run)
          }
          run = []
        }
        const ring = panel.ring
        for (let i = 0; i + 1 < ring.length; i++) {
          const a = ring[i]
          const b = ring[i + 1]
          if ((a[1] === 0 && b[1] === 0) || (a[1] === 1 && b[1] === 1)) {
            flush()
            continue
          }
          if (run.length === 0) run.push([sign * a[0], a[1]])
          run.push([sign * b[0], b[1]])
        }
        flush()
      }
    // Each run in short steps so it follows the surface.
    return [...runs.values()].map((run) => {
      const pts: Vec3[] = []
      for (let i = 0; i + 1 < run.length; i++) {
        const [a, b] = [run[i], run[i + 1]]
        const steps = Math.max(1, Math.ceil(Math.abs(b[1] - a[1]) * 30))
        for (let j = i === 0 ? 0 : 1; j <= steps; j++) pts.push(off(a[0] + ((b[0] - a[0]) * j) / steps, a[1] + ((b[1] - a[1]) * j) / steps))
      }
      return pts
    })
  }, [surface, skirt])
  return (
    <>
      {lines.map((pts, i) => (
        sewn ? (
          <group key={i}>
            <Line points={pts} color={SEAM_COLORS.colourEdge} lineWidth={4.6} renderOrder={1} depthWrite={false} />
            <Line points={pts} color={SEAM_COLORS.colour} lineWidth={2} renderOrder={2} />
          </group>
        ) : (
          <Line key={i} points={pts} color="#2b2b33" lineWidth={1.2} dashed dashSize={4} gapSize={3} />
        )
      ))}
    </>
  )
}

/** The floor under the mannequin's cut-off chest. */
function floorUnderWearer(scene: HeadScene): number {
  const { center, scale } = wearerFrame(scene.model)
  return center[1] + (TEMPLATE_FLOOR - 2) * scale
}

const VIEWS: Record<Exclude<CameraView, 'eyes'>, [number, number, number]> = {
  'three-quarter': [520, 160, 620],
  front: [0, 40, 900],
  side: [900, 60, 40],
  top: [0, 900, 60],
  back: [-120, 160, -820],
}

/** How high ears can reach before the camera stands back to keep them in view. */
const EAR_ROOM = 240

/** Where the camera looks, and how far back it sits (1 = the head alone). */
interface Framing {
  drop: number
  zoom: number
}

/** Camera field of view: the usual view, and looking out as the wearer (wider, like the eye's own). */
const FOV = 32
const EYES_FOV = 80

function CameraRig({ framing, eyes }: { framing: Framing; eyes: Vec3 }) {
  const { camera, invalidate } = useThree()
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null
  const cam = useStore((s) => s.camera)
  const { drop, zoom } = framing
  const [ex, ey, ez] = eyes
  useEffect(() => {
    const persp = camera as PerspectiveCamera
    let target: Vector3
    if (cam.view === 'eyes') {
      // From between the wearer's eyes, looking straight ahead (the controls turn the view in place).
      camera.position.set(ex, ey, ez)
      target = new Vector3(ex, ey, ez + EYES_LOOK)
    } else {
      const [x, y, z] = VIEWS[cam.view]
      target = new Vector3(0, 10 - drop, 40)
      camera.position.set(x * zoom, (y - 10) * zoom + target.y, (z - 40) * zoom + 40)
    }
    // The field of view, set through the lens's focal length (this also updates the projection).
    const fov = cam.view === 'eyes' ? EYES_FOV : FOV
    persp.setFocalLength((0.5 * persp.getFilmHeight()) / Math.tan((fov * Math.PI) / 360))
    if (controls) {
      controls.target.copy(target)
      controls.update()
    } else camera.lookAt(target)
    invalidate()
  }, [cam, camera, controls, drop, zoom, ex, ey, ez, invalidate])
  return null
}

/**
 * The canvas draws on demand: three.js objects that React updates ask for a frame themselves,
 * but painted textures and meshes refilled in place do not, so ask for one after every render
 * of the viewport.
 */
function RedrawOnChange() {
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => invalidate())
  return null
}

/** Opacity of the eyes seen from inside (the wearer looks out through mesh). */
const EYE_MESH = 0.14

/** How far ahead of the wearer's eyes the Eyes camera turns about (mm): close, so it turns in place. */
const EYES_LOOK = 1

/** Straight-ahead sight lines from the wearer's eyes: green out through an opening, red where the foam stops them. */
function SightLines({ vision }: { vision: VisionReport }) {
  return (
    <>
      {[vision.lines.L, vision.lines.R].map((l, i) => {
        const end: Vec3 = l.clear ? [l.to[0], l.to[1], l.to[2] + 220] : l.to
        return (
          <group key={i}>
            <Line points={[l.from, end]} color={l.clear ? '#1f9d55' : '#d23b3b'} lineWidth={2.5} depthTest={false} renderOrder={10} />
            <mesh position={l.to} renderOrder={10}>
              <sphereGeometry args={[3.2, 16, 12]} />
              <meshBasicMaterial color={l.clear ? '#1f9d55' : '#d23b3b'} depthTest={false} />
            </mesh>
          </group>
        )
      })}
    </>
  )
}

function MouthParts({ mouthScene, angle, wireframe }: { mouthScene: MouthScene; angle: number; wireframe: boolean }) {
  const posed = useMemo(
    () => mouthScene.parts.map((p) => ({ ...p, mesh: p.jaw ? poseMesh(p.mesh, mouthScene.mouth.hinge, angle) : p.mesh })),
    [mouthScene, angle],
  )
  return (
    <>
      {posed.map((p, i) => (
        <Part key={i} mesh={p.mesh} color={p.color} roughness={0.7} wireframe={wireframe} />
      ))}
    </>
  )
}

function SplitHeadMeshes({
  texture,
  furMask,
  wireframe,
  ghost,
  fur,
  posed,
  strands,
}: {
  texture: Texture
  furMask: Texture
  wireframe: boolean
  ghost: boolean
  fur: FurView | null
  posed: { upper: MeshArrays; jaw: MeshArrays }
  strands: boolean
}) {
  return (
    <>
      <Head mesh={posed.upper} texture={texture} furMask={furMask} wireframe={wireframe} ghost={ghost} fur={fur} strands={strands} />
      <Head mesh={posed.jaw} texture={texture} furMask={furMask} wireframe={wireframe} ghost={ghost} fur={fur} strands={strands} />
    </>
  )
}

/** The two halves of a split head (moving jaw), with the nap attached, posed at the jaw angle. */
function usePosedSplit(mouthScene: MouthScene | null, angle: number, field: FlowField | null) {
  const split = mouthScene?.split ?? null
  const upperRest = useMemo(() => (split ? withFlow(split.upper, field) : null), [split, field])
  const jawRest = useMemo(() => (split ? withFlow(split.jaw, field) : null), [split, field])
  return useMemo(() => {
    if (!split || !mouthScene || !upperRest || !jawRest || angle <= 0) return null
    return {
      upper: poseMesh(upperRest, mouthScene.mouth.hinge, angle, split.upperWeights),
      jaw: poseMesh(jawRest, mouthScene.mouth.hinge, angle),
    }
  }, [split, mouthScene, upperRest, jawRest, angle])
}

export default function Viewport({
  scene,
  texture,
  furMask,
  eyeTexture,
  eyeTextureR,
  mouthScene,
  baseColor,
  paintVersion,
  seamEditor,
  bareShell,
  wearerSamples,
  vision,
  regions,
}: {
  scene: HeadScene
  texture: Texture
  furMask: Texture
  /** Bumped whenever the head texture and fur mask are repainted. */
  paintVersion: number
  eyeTexture: Texture
  eyeTextureR: Texture
  mouthScene: MouthScene | null
  baseColor: string
  /** Fur seam editing: the flat fur colours with the seams drawn on top. */
  /** In the Seams tab: the layer shown (the fur's pieces in colours, or the foam base's in foam shades). */
  seamEditor?: { regions: HeadRegions | null; check: FurCheck | null; layer: SeamLayer } | null
  /** Seams › Foam seams on a printed base: the bare printed shell, with no seams (it has none to edit). */
  bareShell?: boolean
  /** Fit check gap samples, to colour the wearer mannequin. */
  wearerSamples?: Float32Array | null
  /** Sight lines from the wearer's eyes, shown with the mannequin. */
  vision?: VisionReport | null
  /** The fur pieces, for clicking a piece to set its colour and pile. */
  regions?: HeadRegions | null
}) {
  const storeView = useStore((s) => s.view)
  // The foam layer shows the bare foam base: the ears faint, and no fur neck, hair or cheek fluff.
  const foamLayer = seamEditor?.layer === 'foam'
  const view = seamEditor
    ? { ...storeView, mode: foamLayer ? ('base' as const) : ('fur' as const), baseColors: false, fluffy: false, realistic: false, jawOpen: 0, showWearer: false, wireframe: false }
    : bareShell
      ? { ...storeView, mode: 'base' as const, baseColors: false, showSeams: false }
      : storeView
  // Looking out as the wearer: the head is solid and the eyes are see-through, like mesh.
  const pov = useStore((s) => s.camera.view) === 'eyes' && !seamEditor
  const ghost = view.showWearer && !pov
  const eyesAt = useMemo<Vec3>(() => {
    const { center, scale } = wearerFrame(scene.model)
    return [center[0], center[1] + TEMPLATE_EYE[1] * scale, center[2] + TEMPLATE_EYE[2] * scale]
  }, [scene.model])
  const angle = mouthScene?.split ? view.jawOpen * DEG : 0
  const design = useStore((s) => s.design)
  const realistic = view.mode === 'fur' && view.realistic && !view.wireframe && !ghost
  const fluffy = view.mode === 'fur' && view.fluffy && !realistic
  const field = useFurFlow(fluffy || realistic)
  const pile = maxPile(design)
  const fur = useMemo<FurView | null>(() => (fluffy ? { mask: furMask, pile, field } : null), [fluffy, furMask, pile, field])
  const earScale = design.fur.trim ? 0.8 : 1
  const earFur = (p: number) => (fur && !ghost ? p * earScale : undefined)
  const posed = usePosedSplit(mouthScene, angle, fluffy || realistic ? field : null)
  const headRest = useMemo(() => (realistic ? withFlow(scene.head, field) : null), [realistic, scene.head, field])
  const skirtKey = JSON.stringify(design.skirt)
  const editingSeams = !!seamEditor
  // In the Seams tab, Move seam and Draw seam reach the head through these parts (Paint still hits them).
  const through = (kind: PickTarget['kind']) => editingSeams && SEAM_PASS_THROUGH.has(kind)
  const skirt = useMemo(() => {
    if (!design.skirt.enabled) return null
    const surface = buildSkirt(scene.model, design.skirt)
    if (!surface) return null
    // With a throat colour the front is its own mesh.
    const split = design.skirt.throat !== null
    return {
      surface,
      mesh: split ? buildSkirtMesh(surface, THROAT_U, 2 * Math.PI - THROAT_U) : buildSkirtMesh(surface),
      throat: split ? buildSkirtMesh(surface, -THROAT_U, THROAT_U) : null,
      hemY: surface.hemY,
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene.model, skirtKey])
  const skirtColor = design.skirt.color ?? design.colors.base
  const throatColor = design.skirt.throat ?? skirtColor
  const hairKey = JSON.stringify(design.hair)
  const hair = useMemo(
    () => {
      const puff = puffOf(design.hair)
      return puff ? buildHairMesh(scene.model, puff) : null
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scene.model, hairKey],
  )
  const hairColor = design.hair.color ?? design.colors.base
  // Hair built from locks: each lock a lofted tube with short shell fur (also its pick proxy), and the optional base patch.
  const lockHair = design.hair.kind === 'locks' && design.hair.enabled ? design.hair : null
  const lockFurPile = view.mode === 'fur' && (view.fluffy || view.realistic) ? design.fur.pile : 0
  const topLockLayer = lockHair ? Math.max(0, ...lockHair.locks.map((k) => k.layer)) : 0
  const hasLocks = !!lockHair
  const lockEars = useMemo(
    () => (hasLocks ? earObstacles(scene.model, earParamsFor(design, 'left'), earParamsFor(design, 'right')) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scene.model, hasLocks, design.params, design.earRight],
  )
  // Shapes and tubes are kept per lock: a step of a slider or a one-lock edit re-solves only the locks it changes, and a
  // colour or pile edit none (they only change how the locks are drawn).
  const [lockCache] = useState(newLockCache)
  const lockShapeKey = lockHair
    ? JSON.stringify([lockHair.messiness, lockHair.seed, lockHair.length, lockHair.lift, lockHair.pile, lockHair.locks.map(({ color: _c, ...k }) => k)])
    : ''
  // a lock rests on the head fur at its root: a marking's own pile there, else the base pile
  const lockPileAt = useMemo(
    () => {
      if (!hasLocks || !regions || !lockFurPile) return undefined
      const model = scene.model
      return (p: Vec3) => {
        const { z, theta } = model.paramOf(p)
        return pileAt(design, regions, theta, model.vOfZ(z))
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scene.model, hasLocks, regions, lockFurPile, design.markings, design.furLayout.fills],
  )
  const locks = useMemo(
    () => {
      if (!lockHair || !lockEars) return null
      // locks lie on the head fur where it is drawn (Fluffy, Realistic), on the bare surface in Fur colours
      return buildLocksCached(lockCache, scene.model, lockHair, { ears: lockEars, furPile: lockFurPile, furPileAt: lockPileAt })
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scene.model, lockShapeKey, lockEars, lockFurPile, lockPileAt],
  )
  // the pick card shows a lock's length as drawn
  useEffect(() => publishDrawnLengths(locks?.shapes ?? []), [locks])
  // Realistic: the hair's own strands follow the solved locks (the head's strands are never regrown for the hair)
  const hairStrands = useMemo<HairStrands | null>(() => {
    if (!realistic || !lockHair || !locks) return null
    const color = new Map(lockHair.locks.map((k) => [k.id, k.color ?? hairColor]))
    return { shapes: locks.shapes, colors: locks.shapes.map((s) => color.get(s.id) ?? hairColor), messiness: lockHair.messiness, seed: lockHair.seed }
  }, [realistic, lockHair, locks, hairColor])
  // the base patch follows the roots only (as sewn), so the messiness, length and lift sliders do not rebuild it
  const lockBaseKey = lockHair?.base.enabled
    ? JSON.stringify([lockHair.base, lockHair.locks.map((k) => [k.root, k.rootWidth, k.rootTurn, k.direction, k.mirror])])
    : ''
  const lockBase = useMemo(
    () => {
      const base = lockHair ? hairBaseModel(scene.model, lockHair) : null
      return base ? buildPatchMesh(scene.model, base) : null
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scene.model, lockBaseKey],
  )
  const cheekKey = JSON.stringify(design.cheekFluff)
  const cheekFluff = useMemo(
    () => (design.cheekFluff.enabled ? buildCheekFluffMesh(scene.model, design.cheekFluff) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scene.model, cheekKey],
  )
  const cheekColor = design.cheekFluff.color ?? design.colors.base
  const earMeshes = useMemo(() => [...scene.earsL, ...scene.earsR].map((e) => e.mesh), [scene.earsL, scene.earsR])
  const sewnOn = useMemo(
    () => [...(hair ? [hair.mesh] : []), ...(lockBase ? [lockBase] : []), ...(cheekFluff ? [cheekFluff.left, cheekFluff.right] : [])],
    [hair, lockBase, cheekFluff],
  )
  // the hair's colour, pile and lift reach the strands only for a puff: lock edits do not regrow the head's strands
  const puffLook = hair ? puffFurLook(design) : null
  const puffColor = puffLook?.color ?? ''
  const puffPile = puffLook?.pile ?? 0
  const puffLift = puffLook?.lift ?? 0
  const surfaces = useMemo<FurSurface[]>(() => {
    if (!realistic) return []
    const heads = posed ? [posed.upper, posed.jaw] : headRest ? [headRest] : []
    return [
      ...heads.map((mesh) => ({ mesh, flow: HEAD_FLOW, textured: true })),
      ...[...scene.earsL, ...scene.earsR].map((e) => ({ mesh: e.mesh, flow: EAR_FLOW, color: e.color, pile: e.pile * earScale, lift: e.lift })),
      ...(skirt ? [{ mesh: skirt.mesh, flow: SKIRT_FLOW, color: skirtColor, pile: design.fur.pile }] : []),
      ...(skirt?.throat ? [{ mesh: skirt.throat, flow: SKIRT_FLOW, color: throatColor, pile: design.fur.pile }] : []),
      ...(hair ? [{ mesh: hair.mesh, flow: HAIR_FLOW, color: puffColor, pile: puffPile, lift: puffLift }] : []),
      ...(cheekFluff
        ? [cheekFluff.left, cheekFluff.right].map((mesh) => ({ mesh, flow: CHEEK_FLOW, color: cheekColor, pile: design.cheekFluff.pile, lift: design.cheekFluff.lift }))
        : []),
    ]
  }, [realistic, posed, headRest, scene.earsL, scene.earsR, earScale, skirt, skirtColor, throatColor, design.fur.pile, hair, puffColor, puffPile, puffLift, cheekFluff, cheekColor, design.cheekFluff.pile, design.cheekFluff.lift])
  // Frame the skirt and tall ears too: shift the view and stand back (rounded so small edits do not move the camera).
  const earTop = useMemo(() => {
    let top = -Infinity
    for (const e of [...scene.earsL, ...scene.earsR]) {
      const pos = e.mesh.positions
      for (let i = 1; i < pos.length; i += 3) top = Math.max(top, pos[i] + e.pile)
    }
    if (hair) {
      const pos = hair.mesh.positions
      const up = design.hair.pile * (0.3 + 0.7 * design.hair.lift)
      for (let i = 1; i < pos.length; i += 3) top = Math.max(top, pos[i] + up)
    }
    for (const l of locks?.meshes ?? []) {
      const pos = l.mesh.positions
      for (let i = 1; i < pos.length; i += 3) top = Math.max(top, pos[i] + 6)
    }
    return top
  }, [scene.earsL, scene.earsR, hair, locks, design.hair.pile, design.hair.lift])
  const framing = useMemo<Framing>(() => {
    // The Seams tab frames the head as it always has (the fur neck was not drawn there before): the
    // top of the neck shows under the chin, the rest when zoomed out, and the head stays as large as
    // in the other views without the neck, with the ears clear of the paint bar.
    const below = skirt && !editingSeams ? Math.max(0, -scene.model.B - skirt.hemY) : 0
    const above = Math.max(0, earTop - EAR_ROOM)
    if (!below && !above) return { drop: 0, zoom: 1 }
    const zoom = 1 + below / 600 + above / 400
    return { drop: Math.round((below - above) / 2 / 20) * 20, zoom: Math.round(zoom * 10) / 10 }
  }, [skirt, editingSeams, scene.model.B, earTop])
  // Click a part of the head to set its colour and pile (not while editing seams or looking out).
  const picking = view.mode === 'fur' && !editingSeams && !ghost && !pov
  const { a: eyeA, b: eyeB, R: eyeR } = scene.eyeSize
  const eyeArt = useMemo(() => ({ R: eyeR, iris: design.params.irisSize * Math.min(eyeA, eyeB) }), [eyeA, eyeB, eyeR, design.params.irisSize])
  const floor = Math.min(ghost ? floorUnderWearer(scene) : -scene.model.B - 40, skirt ? skirt.hemY - 30 : Infinity)
  return (
    <Canvas
      shadows
      dpr={realistic || fur ? [1, 1.5] : [1, 2]}
      // Draw only when something changed (the camera, the design, a texture), not every frame.
      frameloop="demand"
      camera={{ position: VIEWS['three-quarter'], fov: FOV, near: 5, far: 6000 }}
      gl={{ preserveDrawingBuffer: true, antialias: true }}
    >
      <color attach="background" args={['#eef0f4']} />
      <hemisphereLight args={['#ffffff', '#9aa0ad', 1.4]} />
      <directionalLight position={[400, 600, 500]} intensity={2.2} castShadow shadow-mapSize={[1024, 1024]} />
      <directionalLight position={[-500, 200, -300]} intensity={0.8} />
      <directionalLight position={[0, -300, 500]} intensity={0.35} />
      <group>
        {posed ? (
          <SplitHeadMeshes
            texture={texture}
            furMask={furMask}
            wireframe={view.wireframe}
            ghost={ghost}
            fur={fur}
            posed={posed}
            strands={realistic}
          />
        ) : (
          <Head mesh={scene.head} texture={texture} furMask={furMask} wireframe={view.wireframe} ghost={ghost} fur={fur} strands={realistic} />
        )}
        {realistic && (
          <RealisticFur surfaces={surfaces} texture={texture} furMask={furMask} version={paintVersion} quality={view.realisticQuality} hair={hairStrands} />
        )}
        {(view.mode === 'fur' || view.baseColors) && (
          <>
            {/* Follow-me eyes are printed artwork (matte); domed and flat eyes are glossy. */}
            <Part mesh={scene.eyeL} map={eyeTexture} roughness={scene.socketL ? 0.8 : 0.25} wireframe={view.wireframe} ghost={pov} ghostOpacity={EYE_MESH} pick={EYE_PICK.left} eyeArt={eyeArt} />
            <Part mesh={scene.eyeR} map={eyeTextureR} roughness={scene.socketL ? 0.8 : 0.25} wireframe={view.wireframe} ghost={pov} ghostOpacity={EYE_MESH} pick={EYE_PICK.right} eyeArt={eyeArt} />
            {scene.socketL && <Part mesh={scene.socketL} color={design.colors.eyeSocket} roughness={0.85} wireframe={view.wireframe} pick={SOCKET_PICK.left} />}
            {scene.socketR && <Part mesh={scene.socketR} color={design.colors.eyeSocket} roughness={0.85} wireframe={view.wireframe} pick={SOCKET_PICK.right} />}
            {mouthScene && <MouthParts mouthScene={mouthScene} angle={angle} wireframe={view.wireframe} />}
          </>
        )}
        {scene.earsL.map((e, i) =>
          // The ear fluff tuft is fur: it shows on the foam base only in colour.
          e.role === 'fluff' && view.mode === 'base' && !view.baseColors ? null : (
            <Part
              key={`l${i}`}
              mesh={e.mesh}
              color={view.mode === 'base' && !view.baseColors ? baseColor : e.color}
              wireframe={view.wireframe}
              furPile={earFur(e.pile)}
              strands={realistic}
              lift={e.lift}
              ghost={foamLayer}
              ghostOpacity={foamLayer ? SEAMS_FAINT : undefined}
              pick={{ kind: 'ear', part: e.role, side: 'left' }}
            />
          ),
        )}
        {scene.earsR.map((e, i) =>
          // The ear fluff tuft is fur: it shows on the foam base only in colour.
          e.role === 'fluff' && view.mode === 'base' && !view.baseColors ? null : (
            <Part
              key={`r${i}`}
              mesh={e.mesh}
              color={view.mode === 'base' && !view.baseColors ? baseColor : e.color}
              wireframe={view.wireframe}
              furPile={earFur(e.pile)}
              strands={realistic}
              lift={e.lift}
              ghost={foamLayer}
              ghostOpacity={foamLayer ? SEAMS_FAINT : undefined}
              pick={{ kind: 'ear', part: e.role, side: 'right' }}
            />
          ),
        )}
        {skirt && view.mode === 'fur' && (
          <Part
            mesh={skirt.mesh}
            color={skirtColor}
            wireframe={view.wireframe}
            furPile={fur && !ghost ? design.fur.pile : undefined}
            strands={realistic}
            flow={SKIRT_FLOW}
            ghost={ghost}
            passThrough={through('skirt')}
            pick={{ kind: 'skirt' }}
          />
        )}
        {skirt?.throat && view.mode === 'fur' && (
          <Part
            mesh={skirt.throat}
            color={throatColor}
            wireframe={view.wireframe}
            furPile={fur && !ghost ? design.fur.pile : undefined}
            strands={realistic}
            flow={SKIRT_FLOW}
            ghost={ghost}
            passThrough={through('throat')}
            pick={{ kind: 'throat' }}
          />
        )}
        {hair && view.mode === 'fur' && (
          <Part
            mesh={hair.mesh}
            color={hairColor}
            wireframe={view.wireframe}
            furPile={fur && !ghost ? design.hair.pile : undefined}
            strands={realistic}
            flow={HAIR_FLOW}
            lift={design.hair.lift}
            ghost={ghost || editingSeams}
            ghostOpacity={editingSeams ? SEAMS_FAINT : undefined}
            passThrough={through('hair')}
            pick={{ kind: 'hair' }}
          />
        )}
        {lockHair &&
          locks &&
          view.mode === 'fur' &&
          locks.meshes.map((l) => {
            const lock = lockHair.locks.find((k) => k.id === l.id)
            return (
              <Part
                key={l.mirrored ? `${l.id}'` : l.id}
                mesh={l.mesh}
                color={shadeHex(lock?.color ?? hairColor, lockShade(lock?.layer ?? 0, topLockLayer, l.id))}
                wireframe={view.wireframe}
                // in Realistic the lock is a dark core under its own strands
                furPile={fur && !realistic && !ghost ? lockShellPile(lock?.pile ?? lockHair.pile) : undefined}
                strands={realistic && !ghost}
                flow={HAIR_FLOW}
                lift={0}
                comb={LOCK_COMB}
                ghost={ghost || editingSeams}
                ghostOpacity={editingSeams ? SEAMS_FAINT : undefined}
                passThrough={through('hairLock')}
                pick={{ kind: 'hairLock', id: l.id }}
              />
            )
          })}
        {lockHair && lockBase && view.mode === 'fur' && (
          <Part
            mesh={lockBase}
            color={hairColor}
            wireframe={view.wireframe}
            furPile={(fur || realistic) && !ghost ? lockShellPile(lockHair.pile) : undefined}
            comb={LOCK_COMB}
            flow={HAIR_FLOW}
            lift={0}
            ghost={ghost || editingSeams}
            ghostOpacity={editingSeams ? SEAMS_FAINT : undefined}
            passThrough={through('hair')}
            pick={{ kind: 'hair' }}
          />
        )}
        {cheekFluff &&
          view.mode === 'fur' &&
          [cheekFluff.left, cheekFluff.right].map((mesh, i) => (
            <Part
              key={i}
              mesh={mesh}
              color={cheekColor}
              wireframe={view.wireframe}
              furPile={fur && !ghost ? design.cheekFluff.pile : undefined}
              strands={realistic}
              flow={CHEEK_FLOW}
              lift={design.cheekFluff.lift}
              ghost={ghost || editingSeams}
              ghostOpacity={editingSeams ? SEAMS_FAINT : undefined}
              passThrough={through('cheekFluff')}
              pick={{ kind: 'cheekFluff' }}
            />
          ))}
        {skirt && view.mode === 'fur' && (view.showSeams || editingSeams) && !fur && !realistic && !ghost && (
          <SkirtSeams surface={skirt.surface} skirt={design.skirt} sewn={editingSeams} />
        )}
        {/* In the Seams tab: the outline of each ear zone, and the hair's and cheek fluff's sew lines, drawn as colour seams. */}
        {editingSeams && !foamLayer && <PartOutlines meshes={earMeshes} />}
        {editingSeams && !foamLayer && sewnOn.length > 0 && <PartOutlines meshes={sewnOn} />}
        {editingSeams && !foamLayer && locks && view.mode === 'fur' && <LockRootLines model={scene.model} shapes={locks.shapes} />}
        {ghost && <Mannequin model={scene.model} samples={wearerSamples ?? null} />}
        {ghost && vision && <SightLines vision={vision} />}
        {picking && <PiecePicker regions={regions ?? null} />}
        {picking && !realistic && <PickOutline model={scene.model} regions={regions ?? null} overFur={!!fur} />}
        {seamEditor && <SeamEditor model={scene.model} regions={seamEditor.regions} check={seamEditor.check} />}
      </group>
      {/* A floor to look out at from the wearer's eyes, about where the wearer's feet are. */}
      {pov && <gridHelper args={[12000, 60, '#9aa3b5', '#c3c9d5']} position={[0, eyesAt[1] - 1550, 0]} />}
      <ContactShadows position={[0, floor, 0]} opacity={0.35} scale={900} blur={2.6} far={400} resolution={512} />
      <OrbitControls
        makeDefault
        enableDamping
        dampingFactor={0.2}
        minDistance={pov ? EYES_LOOK * 0.5 : 250}
        maxDistance={pov ? EYES_LOOK * 2 : 2500}
        enableZoom={!pov}
        enablePan={!pov}
        rotateSpeed={pov ? 0.45 : 1}
        target={pov ? [eyesAt[0], eyesAt[1], eyesAt[2] + EYES_LOOK] : [0, 10 - framing.drop, 40]}
      />
      <CameraRig framing={framing} eyes={eyesAt} />
      <RedrawOnChange />
    </Canvas>
  )
}
