import { AmbientLight, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three'
import type { PdfJpeg } from '../printout/pdfDocument'
import type { GuideImages } from '../guide/renderSteps'
import { isBackPaw, type HandpawDesign } from './design'
import type { PawMesh } from './mesh'
import { FUR_LAYER } from '../render/furMaterial'
import { buildPawObjects } from './pawObjects'
import { pawShape } from './shape'
import { hasEscapes, openPaw, type OpenPaw } from './escapes'
import { backPaw, bendMesh } from './backPaw'
import type { PawGuide, PawScene, PawView } from './guide'

const FRESH = '#ff7a1a'
const VIEW_DIR: Record<PawView, [number, number, number]> = {
  three: [0.5, 0.22, 0.84],
  back: [0, 0.08, 1],
  palm: [0, 0.08, -1],
  side: [-1, 0.12, 0.2],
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

/** The guide's pictures: the paw from the step's side with the parts it adds in orange, and the finished pair on the cover. */
export async function renderPawGuideImages(
  mesh: PawMesh,
  design: HandpawDesign,
  g: PawGuide,
  opts: { width?: number; height?: number; onProgress?: (done: number, total: number) => void } = {},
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
  const shape = pawShape(design)
  const centre = (shape.hi[1] + shape.lo[1]) / 2
  const height = shape.hi[1] - shape.lo[1]
  const camera = new PerspectiveCamera(30, W / H, 5, 6000)
  // the finished paw's fur shells are on their own layer
  camera.layers.enable(FUR_LAYER)
  // the escapes, opened and shut, made once
  const opened = new Map<'open' | 'shut', OpenPaw>()
  const escapes = (e: 'open' | 'shut') => {
    if (!opened.has(e)) opened.set(e, openPaw(mesh, shape, design, e === 'open' ? 1 : 0))
    return opened.get(e)!
  }
  // a back-of-hand paw with its fingers bent, made once
  let bentMesh: PawMesh | null = null
  const bent = () => (bentMesh ??= bendMesh(mesh, backPaw(design), 1))
  const shot = async ({ view, fresh, finished = false, escapes: e, bent: b = false }: PawScene): Promise<PdfJpeg | null> => {
    const scene = new Scene()
    scene.add(new HemisphereLight('#ffffff', '#b9bcc4', 1.7), new AmbientLight('#ffffff', 0.25))
    const key = new DirectionalLight('#fff6ee', 2.2)
    const fill = new DirectionalLight('#ffffff', 0.7)
    scene.add(key, fill)
    const regions = fresh.filter((f): f is number => typeof f === 'number')
    // a paw with escapes is always drawn with them (shut, unless the step shows them open): they change its colours
    const open = e || hasEscapes(design) ? escapes(e ?? 'shut') : null
    const bend = b && isBackPaw(design) ? 1 : 0
    const objects = buildPawObjects(open?.mesh ?? (bend ? bent() : mesh), design, {
      furry: finished,
      pair: finished,
      highlight: finished ? null : { regions, color: FRESH, claws: fresh.includes('claws'), loops: fresh.includes('loops') },
      open,
      bend,
    })
    scene.add(objects.group)
    const [x, y, z] = VIEW_DIR[view]
    const l = Math.hypot(x, y, z)
    const dist = height * (finished ? 3.6 : 2.35)
    const target = new Vector3(0, centre, 0)
    camera.position.set((x / l) * dist, centre + (y / l) * dist, (z / l) * dist)
    camera.lookAt(target)
    key.position.copy(camera.position).add(new Vector3(300, 500, 200))
    fill.position.set(-camera.position.x, centre + 100, -camera.position.z)
    renderer.render(scene, camera)
    const img = await jpeg(canvas)
    objects.dispose()
    return img
  }
  try {
    const steps: (PdfJpeg | null)[] = []
    const total = g.scenes.length + 1
    for (let i = 0; i < g.scenes.length; i++) {
      steps.push(await shot(g.scenes[i]))
      opts.onProgress?.(i + 1, total)
      await idle()
    }
    const cover = await shot({ view: 'three', fresh: [], finished: true })
    opts.onProgress?.(total, total)
    return { cover, steps }
  } finally {
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
