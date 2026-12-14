import { useEffect, useMemo, useRef } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls } from '@react-three/drei'
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  FrontSide,
  type Texture,
  Vector3,
} from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import type { MeshArrays } from '../render/headGeometry'
import { useStore, type CameraView } from '../state/store'
import type { HeadScene } from '../hooks/useHeadScene'

function useGeometry(mesh: MeshArrays) {
  const geom = useMemo(() => new BufferGeometry(), [])
  useEffect(() => {
    geom.setAttribute('position', new BufferAttribute(mesh.positions, 3))
    geom.setAttribute('uv', new BufferAttribute(mesh.uvs, 2))
    geom.setIndex(new BufferAttribute(mesh.indices, 1))
    if (mesh.normals.length) geom.setAttribute('normal', new BufferAttribute(mesh.normals, 3))
    else geom.computeVertexNormals()
    geom.computeBoundingSphere()
  }, [geom, mesh])
  useEffect(() => () => geom.dispose(), [geom])
  return geom
}

function Head({ mesh, texture, wireframe, ghost }: { mesh: MeshArrays; texture: Texture; wireframe: boolean; ghost: boolean }) {
  const geom = useGeometry(mesh)
  return (
    <group>
      <mesh geometry={geom} castShadow receiveShadow>
        <meshStandardMaterial
          map={texture}
          alphaTest={0.5}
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

function Part({ mesh, color, map, roughness = 0.9, wireframe }: { mesh: MeshArrays; color?: string; map?: Texture; roughness?: number; wireframe?: boolean }) {
  const geom = useGeometry(mesh)
  return (
    <mesh geometry={geom} castShadow>
      <meshStandardMaterial color={map ? '#ffffff' : color} map={map ?? null} side={DoubleSide} roughness={roughness} wireframe={wireframe} />
    </mesh>
  )
}

function Wearer({ scene }: { scene: HeadScene }) {
  const w = scene.model.wearerHead()
  return (
    <mesh position={w.center} scale={w.radii}>
      <sphereGeometry args={[1, 48, 32]} />
      <meshStandardMaterial color="#4aa3ff" transparent opacity={0.45} roughness={0.5} />
    </mesh>
  )
}

const VIEWS: Record<CameraView, [number, number, number]> = {
  'three-quarter': [520, 160, 620],
  front: [0, 40, 900],
  side: [900, 60, 40],
  top: [0, 900, 60],
  back: [-120, 160, -820],
}

function CameraRig() {
  const { camera } = useThree()
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null
  const cam = useStore((s) => s.camera)
  const first = useRef(true)
  useEffect(() => {
    const [x, y, z] = VIEWS[cam.view]
    camera.position.set(x, y, z)
    const target = new Vector3(0, 10, 40)
    if (controls) {
      controls.target.copy(target)
      controls.update()
    } else camera.lookAt(target)
    first.current = false
  }, [cam, camera, controls])
  return null
}

export default function Viewport({ scene, texture, eyeTexture }: { scene: HeadScene; texture: Texture; eyeTexture: Texture }) {
  const view = useStore((s) => s.view)
  const ghost = view.showWearer
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: VIEWS['three-quarter'], fov: 32, near: 5, far: 6000 }}
      gl={{ preserveDrawingBuffer: true, antialias: true }}
    >
      <color attach="background" args={['#eef0f4']} />
      <hemisphereLight args={['#ffffff', '#9aa0ad', 1.4]} />
      <directionalLight position={[400, 600, 500]} intensity={2.2} castShadow shadow-mapSize={[1024, 1024]} />
      <directionalLight position={[-500, 200, -300]} intensity={0.8} />
      <directionalLight position={[0, -300, 500]} intensity={0.35} />
      <group>
        <Head mesh={scene.head} texture={texture} wireframe={view.wireframe} ghost={ghost} />
        {view.mode === 'fur' && (
          <>
            <Part mesh={scene.eyeL} map={eyeTexture} roughness={0.25} wireframe={view.wireframe} />
            <Part mesh={scene.eyeR} map={eyeTexture} roughness={0.25} wireframe={view.wireframe} />
          </>
        )}
        {scene.earsL.map((e, i) => (
          <Part key={`l${i}`} mesh={e.mesh} color={view.mode === 'foam' ? '#e3cf6a' : e.color} wireframe={view.wireframe} />
        ))}
        {scene.earsR.map((e, i) => (
          <Part key={`r${i}`} mesh={e.mesh} color={view.mode === 'foam' ? '#e3cf6a' : e.color} wireframe={view.wireframe} />
        ))}
        {ghost && <Wearer scene={scene} />}
      </group>
      <ContactShadows position={[0, -scene.model.B - 40, 0]} opacity={0.35} scale={900} blur={2.6} far={400} resolution={512} />
      <OrbitControls makeDefault enableDamping dampingFactor={0.12} minDistance={250} maxDistance={2500} target={[0, 10, 40]} />
      <CameraRig />
    </Canvas>
  )
}
