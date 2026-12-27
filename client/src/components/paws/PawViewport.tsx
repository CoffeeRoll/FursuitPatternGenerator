import { useEffect, useMemo, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls } from '@react-three/drei'
import { Vector3, type PerspectiveCamera } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { useStore } from '../../state/store'
import type { HandpawDesign } from '../../handpaws/design'
import type { PawMesh } from '../../handpaws/mesh'
import { buildPawObjects, pawShapeKey } from '../../handpaws/pawObjects'
import { buildPawMeshAsync } from '../../handpaws/run'
import { pawShape } from '../../handpaws/shape'
import { usePawUi, type PawCamera } from './pawUi'

/** Where the camera looks from, for the right paw seen from the back (+z) with the toes up (+y). */
const VIEWS: Record<PawCamera, [number, number, number]> = {
  three: [0.5, 0.22, 0.84],
  back: [0, 0.06, 1],
  palm: [0, 0.06, -1],
  side: [-1, 0.12, 0.2],
}
const FOV = 32
/** Grid steps (mm) for the paw's surface: quick while it changes, then fine once it settles. */
const QUICK = 2.6
const FINE = 1.5

/** The paw's surface, rebuilt in a worker when its shape changes: a quick one at once, a fine one once edits pause. */
function usePawMesh(design: HandpawDesign): { mesh: PawMesh | null; busy: boolean } {
  const key = pawShapeKey(design)
  const [built, setBuilt] = useState<{ mesh: PawMesh; key: string; fine: boolean } | null>(null)
  useEffect(() => {
    let live = true
    const d = design
    buildPawMeshAsync(d, QUICK).then(
      (mesh) => live && mesh && setBuilt((b) => (b?.key === key && b.fine ? b : { mesh, key, fine: false })),
      () => undefined,
    )
    const fine = window.setTimeout(() => {
      buildPawMeshAsync(d, FINE).then(
        (mesh) => live && mesh && setBuilt({ mesh, key, fine: true }),
        () => undefined,
      )
    }, 350)
    return () => {
      live = false
      window.clearTimeout(fine)
    }
    // the shape key says when the surface changes; colours and fur don't rebuild it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return { mesh: built?.mesh ?? null, busy: !built || built.key !== key || !built.fine }
}

function PawModel({ mesh, design, furry, pair }: { mesh: PawMesh; design: HandpawDesign; furry: boolean; pair: boolean }) {
  const look = JSON.stringify([design.colors, design.toeFur, design.cuffBand, design.claws, design.pile, design.toeSize, design.hand, design.plump, design.pairing])
  const objects = useMemo(
    () => buildPawObjects(mesh, design, { furry, pair }),
    // rebuilt when the surface or its look changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mesh, look, furry, pair],
  )
  useEffect(() => () => objects.dispose(), [objects])
  return <primitive object={objects.group} />
}

function CameraRig({ centre, distance }: { centre: number; distance: number }) {
  const { camera, invalidate } = useThree()
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null
  const cam = usePawUi((s) => s.camera)
  useEffect(() => {
    const persp = camera as PerspectiveCamera
    const [x, y, z] = VIEWS[cam.view]
    const l = Math.hypot(x, y, z)
    const target = new Vector3(0, centre, 0)
    camera.position.set((x / l) * distance, centre + (y / l) * distance, (z / l) * distance)
    persp.setFocalLength((0.5 * persp.getFilmHeight()) / Math.tan((FOV * Math.PI) / 360))
    if (controls) {
      controls.target.copy(target)
      controls.update()
    } else camera.lookAt(target)
    invalidate()
    // the paw's size changes the framing only when a camera button is pressed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cam, camera, controls, invalidate])
  return null
}

function RedrawOnChange() {
  const invalidate = useThree((s) => s.invalidate)
  useEffect(() => invalidate())
  return null
}

export function PawViewport() {
  const design = useStore((s) => s.handpaws)
  const furry = usePawUi((s) => s.furry)
  const pair = usePawUi((s) => s.pair)
  const { mesh, busy } = usePawMesh(design)
  const shape = useMemo(() => pawShape(design), [design])
  const centre = (shape.hi[1] + shape.lo[1]) / 2
  const height = shape.hi[1] - shape.lo[1]
  const distance = (pair ? 1.55 : 1) * height * 2.6
  return (
    <>
      <Canvas
        shadows
        dpr={furry ? [1, 1.5] : [1, 2]}
        frameloop="demand"
        camera={{ position: [0, centre, distance], fov: FOV, near: 5, far: 6000 }}
        gl={{ preserveDrawingBuffer: true, antialias: true }}
      >
        <color attach="background" args={['#eef0f4']} />
        <hemisphereLight args={['#ffffff', '#9aa0ad', 1.5]} />
        <directionalLight position={[300, 500, 600]} intensity={2.2} />
        <directionalLight position={[-400, 150, -500]} intensity={0.9} />
        <directionalLight position={[0, -300, 400]} intensity={0.35} />
        {mesh && <PawModel mesh={mesh} design={design} furry={furry} pair={pair} />}
        <ContactShadows position={[0, shape.lo[1] - 4, 0]} opacity={0.3} scale={700} blur={2.6} far={300} resolution={512} />
        <OrbitControls makeDefault enableDamping dampingFactor={0.2} minDistance={180} maxDistance={2200} target={[0, centre, 0]} />
        <CameraRig centre={centre} distance={distance} />
        <RedrawOnChange />
      </Canvas>
      {(!mesh || busy) && <div className="paw-busy muted small">{mesh ? 'Refining…' : 'Shaping the paw…'}</div>}
    </>
  )
}
