import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { ContactShadows, OrbitControls } from '@react-three/drei'
import { Group, Matrix4, MeshStandardMaterial, Vector3, type PerspectiveCamera } from 'three'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import { useStore, type RealisticQuality } from '../../state/store'
import { isBackPaw, type HandpawDesign } from '../../handpaws/design'
import type { PawMesh } from '../../handpaws/mesh'
import { buildPawObjects, handGroup, pawFurSurfaces, pawPlacements, pawShapeKey } from '../../handpaws/pawObjects'
import { Measure3D } from '../Measure3D'
import { meshBounds } from '../../geometry/bounds'
import { escapesKey, handThroughHoles, hasEscapes, openPaw, type Fingertip, type OpenPaw } from '../../handpaws/escapes'
import { buildPawMeshAsync } from '../../handpaws/run'
import { backPaw, bendMesh } from '../../handpaws/backPaw'
import { pawShape, type PawShape } from '../../handpaws/shape'
import { fingerFit, TIGHT_ROOM, wearerHand } from '../../handpaws/hand'
import { RealisticFur, SeeFurLayer, type FurSurface } from '../RealisticFur'
import { usePawUi, type PawCamera, type PawLook } from './pawUi'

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

/**
 * The paw's surface, rebuilt in a worker when its shape changes: a quick one at once, a fine one once edits pause. The
 * quick one is kept for the fur shells (`coarse`), which look the same on it and draw several times faster.
 */
function usePawMesh(design: HandpawDesign): { mesh: PawMesh | null; coarse: PawMesh | null; busy: boolean } {
  const key = pawShapeKey(design)
  const [built, setBuilt] = useState<{ mesh: PawMesh; key: string; fine: boolean } | null>(null)
  const [quick, setQuick] = useState<{ mesh: PawMesh; key: string } | null>(null)
  useEffect(() => {
    let live = true
    const d = design
    buildPawMeshAsync(d, QUICK).then(
      (mesh) => {
        if (!live || !mesh) return
        setQuick({ mesh, key })
        setBuilt((b) => (b?.key === key && b.fine ? b : { mesh, key, fine: false }))
      },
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
  // the quick surface stands in for the shells until it matches the fine one
  const coarse = quick && built && quick.key === built.key ? quick.mesh : null
  return { mesh: built?.mesh ?? null, coarse, busy: !built || built.key !== key || !built.fine }
}

/** A back-of-hand paw's surfaces with the fingers bent by `amount` (0 straight, 1 fully bent). */
function useBentPaw(design: HandpawDesign, mesh: PawMesh | null, coarse: PawMesh | null, amount: number): { mesh: PawMesh | null; coarse: PawMesh | null; bend: number } {
  const back = isBackPaw(design)
  const bend = back ? amount : 0
  const key = pawShapeKey(design)
  const bent = useMemo(
    () => (back && mesh && bend ? bendMesh(mesh, backPaw(design), bend) : mesh),
    // the bend follows the surface and the hand's shape
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mesh, back, bend, key],
  )
  const bentCoarse = useMemo(
    () => (back && coarse && bend ? bendMesh(coarse, backPaw(design), bend) : coarse),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coarse, back, bend, key],
  )
  return { mesh: bent, coarse: bentCoarse, bend }
}

/** The paw's surfaces with the finger escapes, open or shut (they change its colours too). */
function useOpenPaw(design: HandpawDesign, mesh: PawMesh | null, coarse: PawMesh | null, open: boolean): { open: OpenPaw | null; coarse: PawMesh | null } {
  const has = hasEscapes(design)
  const amount = has && open ? 1 : 0
  const key = `${escapesKey(design)} ${design.pile}`
  const opened = useMemo(
    () => (has && mesh ? openPaw(mesh, pawShape(design), design, amount) : null),
    // the opening follows the surface, the escapes and the fur's length (the folded toes rest on the fur)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mesh, has, amount, key],
  )
  const openedCoarse = useMemo(
    () => (has && coarse ? openPaw(coarse, pawShape(design), design, amount).mesh : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [coarse, has, amount, key],
  )
  return { open: opened, coarse: opened ? openedCoarse : coarse }
}

function PawModel({
  mesh,
  coarse,
  open,
  design,
  look,
  pair,
  seeThrough,
  bend,
}: {
  mesh: PawMesh
  coarse: PawMesh | null
  open: OpenPaw | null
  design: HandpawDesign
  look: PawLook
  pair: boolean
  seeThrough: boolean
  bend: number
}) {
  const colours = JSON.stringify([design.style, design.colors, design.toeFur, design.cuffBand, design.claws, design.pile, design.toeSize, design.toeLength, design.sideToes, design.hand, design.plump, design.pairing])
  const objects = useMemo(
    () => buildPawObjects(open?.mesh ?? mesh, design, { furry: look === 'fluffy', strands: look === 'realistic', shellMesh: coarse ?? undefined, pair, seeThrough, open, bend }),
    // rebuilt when the surface or its look changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mesh, coarse, open, colours, look, pair, seeThrough, bend],
  )
  useEffect(() => () => objects.dispose(), [objects])
  return (
    <>
      <primitive object={objects.group} />
      {objects.thinShells && <ShellDetail thinShells={objects.thinShells} />}
    </>
  )
}

/** A frame this long (ms) while the view moves counts as slow. */
const SLOW_FRAME = 30
/** Slow moving frames (net of quick ones) before the shells thin out while moving. */
const SLOW_FRAMES = 4

/**
 * Slow devices (a phone, or a big screen): while the view moves, half the fur shells are drawn, twice as far apart, and
 * the full fur comes back as soon as the view rests. It only starts after a few slow frames in a row, so a quick GPU
 * always draws all of them.
 */
function ShellDetail({ thinShells }: { thinShells: (thin: boolean) => void }) {
  const invalidate = useThree((s) => s.invalidate)
  const st = useRef({ last: 0, slow: 0, thin: false, thinned: false, view: new Matrix4(), wake: 0 })
  useEffect(() => {
    const s = st.current
    return () => window.clearTimeout(s.wake)
  }, [])
  useFrame(({ camera }) => {
    const s = st.current
    const now = performance.now()
    const moving = !s.view.equals(camera.matrixWorld)
    s.view.copy(camera.matrixWorld)
    const dt = now - s.last
    s.last = now
    // frames in a run (not the first after a rest) say how quick the device is
    if (moving && dt < 250) {
      s.slow = dt > SLOW_FRAME ? s.slow + 1 : Math.max(0, s.slow - 1)
      if (s.slow >= SLOW_FRAMES) s.thin = true
    }
    const thin = s.thin && moving
    if (thin !== s.thinned) {
      thinShells(thin)
      s.thinned = thin
    }
    // once the view rests, one more frame draws the full fur
    if (thin) {
      window.clearTimeout(s.wake)
      s.wake = window.setTimeout(() => invalidate(), 160)
    }
  })
  return null
}

const SKIN = '#e7b494'
const TIGHT = '#e0533d'

const NO_TIPS: Fingertip[] = []

/** The wearer's hand inside the paw (both paws of a pair): skin colour, a finger with too little room in red. */
function HandModel({ design, shape, pair, tips }: { design: HandpawDesign; shape: PawShape; pair: boolean; tips: Fingertip[] }) {
  const group = useMemo(() => {
    const straight = wearerHand(design, shape)
    const fit = fingerFit(design, shape, straight)
    // with the buttonholes open, the fingers out through them curl to their holes
    const hand = handThroughHoles(straight, tips)
    const skin = new MeshStandardMaterial({ color: SKIN, roughness: 0.7 })
    const tight = new MeshStandardMaterial({ color: TIGHT, roughness: 0.7 })
    const one = handGroup(hand, (name) => ((fit.find((q) => q.name === name)?.room ?? Infinity) < TIGHT_ROOM ? tight : skin))
    const hands = new Group()
    for (const place of pawPlacements(shape, pair)) {
      const copy = one.group.clone()
      copy.matrixAutoUpdate = false
      copy.matrix.copy(place)
      hands.add(copy)
    }
    hands.userData.dispose = () => {
      skin.dispose()
      tight.dispose()
      one.dispose()
    }
    return hands
  }, [design, shape, pair, tips])
  useEffect(() => () => (group.userData.dispose as () => void)(), [group])
  return <primitive object={group} />
}

/** The realistic view's hair strands over the paw (or both paws), grown from the fine surface. */
function PawStrands({ mesh, design, shape, pair, quality }: { mesh: PawMesh; design: HandpawDesign; shape: PawShape; pair: boolean; quality: RealisticQuality }) {
  const fur = JSON.stringify([design.colors.fur, design.colors.toes, design.toeFur, design.pile])
  const surfaces = useMemo<FurSurface[]>(
    () => pawFurSurfaces(mesh, design),
    // new strands only for a new surface, colour or pile
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mesh, fur],
  )
  const gap = Math.round(shape.bodyWidth)
  const copies = useMemo(
    () => pawPlacements(shape, pair),
    // the placements follow the paw's width
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [gap, pair],
  )
  return <RealisticFur surfaces={surfaces} version={0} quality={quality} copies={copies} />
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
  const look = usePawUi((s) => s.look)
  const pair = usePawUi((s) => s.pair)
  const back = isBackPaw(design)
  // a back-of-hand paw always shows the hand: there is nothing to see through
  const showHand = usePawUi((s) => s.showHand) && !back
  const openUi = usePawUi((s) => s.open)
  const quality = useStore((s) => s.view.realisticQuality)
  const ruler = useStore((s) => s.view.ruler)
  const { mesh: built, coarse: builtCoarse, busy } = usePawMesh(design)
  // the bend follows the slider as fast as the paw can be redrawn
  const bendUi = useDeferredValue(usePawUi((s) => s.bend))
  const { mesh, coarse: coarseShut, bend } = useBentPaw(design, built, builtCoarse, bendUi)
  const { open, coarse } = useOpenPaw(design, mesh, coarseShut, openUi)
  const shape = useMemo(() => pawShape(design), [design])
  const centre = (shape.hi[1] + shape.lo[1]) / 2
  const height = shape.hi[1] - shape.lo[1]
  const distance = (pair ? 1.55 : 1) * height * 2.6
  // The ruler measures one paw (the right one of a pair) as drawn.
  const shown = open?.mesh ?? mesh
  const bounds = useMemo(() => {
    const b = ruler && shown ? meshBounds([shown]) : null
    if (!b) return null
    const dx = pawPlacements(shape, pair)[0].elements[12]
    return { lo: [b.lo[0] + dx, b.lo[1], b.lo[2]] as [number, number, number], hi: [b.hi[0] + dx, b.hi[1], b.hi[2]] as [number, number, number] }
  }, [ruler, shown, shape, pair])
  return (
    <>
      <Canvas
        shadows
        dpr={look === 'colours' ? [1, 2] : [1, 1.5]}
        frameloop="demand"
        camera={{ position: [0, centre, distance], fov: FOV, near: 5, far: 6000 }}
        gl={{ preserveDrawingBuffer: true, antialias: true }}
      >
        <color attach="background" args={['#eef0f4']} />
        <hemisphereLight args={['#ffffff', '#9aa0ad', 1.5]} />
        <directionalLight position={[300, 500, 600]} intensity={2.2} />
        <directionalLight position={[-400, 150, -500]} intensity={0.9} />
        <directionalLight position={[0, -300, 400]} intensity={0.35} />
        <SeeFurLayer />
        {mesh && <PawModel mesh={mesh} coarse={coarse} open={open} design={design} look={look} pair={pair} seeThrough={showHand} bend={bend} />}
        {mesh && look === 'realistic' && !showHand && <PawStrands mesh={open?.mesh ?? mesh} design={design} shape={shape} pair={pair} quality={quality} />}
        {showHand && <HandModel design={design} shape={shape} pair={pair} tips={open?.tips ?? NO_TIPS} />}
        {bounds && <Measure3D lo={bounds.lo} hi={bounds.hi} />}
        <ContactShadows position={[0, shape.lo[1] - 4, 0]} opacity={0.3} scale={700} blur={2.6} far={300} resolution={512} />
        <OrbitControls makeDefault enableDamping dampingFactor={0.2} minDistance={180} maxDistance={2200} target={[0, centre, 0]} />
        <CameraRig centre={centre} distance={distance} />
        <RedrawOnChange />
      </Canvas>
      {(!mesh || busy) && <div className="paw-busy muted small">{mesh ? 'Refining…' : 'Shaping the paw…'}</div>}
    </>
  )
}
