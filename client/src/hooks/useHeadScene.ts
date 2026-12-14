import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'
import type { Design } from '../model/design'
import { HeadModel } from '../model/headModel'
import { buildRegions, type HeadRegions } from '../model/regions'
import { buildHeadMesh, type MeshArrays } from '../render/headGeometry'
import { buildEarParts, buildEyeMesh, mirrorX, type EarPart } from '../render/featureGeometry'
import { paintEyeTexture, paintHeadTexture } from '../render/paintTexture'
import { computeFit, type FitReport } from '../model/fit'

export interface HeadScene {
  model: HeadModel
  head: MeshArrays
  eyeL: MeshArrays
  eyeR: MeshArrays
  eyeSize: { a: number; b: number }
  earsL: EarPart[]
  earsR: EarPart[]
}

/**
 * Builds everything the 3D view needs. Geometry follows every slider tick;
 * the painted texture (seams, markings) is rebuilt shortly after edits settle
 * because the polygon work is heavier.
 */
export function useHeadScene(design: Design, mode: 'fur' | 'foam', showSeams: boolean) {
  const deferred = useDeferredValue(design)
  const paramsKey = JSON.stringify(deferred.params)
  const markingsKey = JSON.stringify(deferred.markings)

  const scene = useMemo<HeadScene>(() => {
    const model = new HeadModel(deferred.params)
    const head = buildHeadMesh(model)
    const eye = buildEyeMesh(model)
    const earsL = buildEarParts(model, deferred)
    return {
      model,
      head,
      eyeL: eye.mesh,
      eyeR: mirrorX(eye.mesh),
      eyeSize: { a: eye.a, b: eye.b },
      earsL,
      earsR: earsL.map((e) => ({ ...e, mesh: mirrorX(e.mesh) })),
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paramsKey, markingsKey, deferred.colors.earOuter, deferred.colors.innerEar])

  const [regions, setRegions] = useState<HeadRegions | null>(null)
  const [fit, setFit] = useState<FitReport | null>(null)
  const canvas = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 2048
    c.height = 2048
    return c
  }, [])
  const texture = useMemo(() => {
    const t = new CanvasTexture(canvas)
    t.colorSpace = SRGBColorSpace
    t.flipY = false
    t.anisotropy = 8
    return t
  }, [canvas])
  const eyeCanvas = useMemo(() => {
    const c = document.createElement('canvas')
    c.width = 256
    c.height = 256
    return c
  }, [])
  const eyeTexture = useMemo(() => {
    const t = new CanvasTexture(eyeCanvas)
    t.colorSpace = SRGBColorSpace
    t.flipY = false
    return t
  }, [eyeCanvas])

  // Regions + head texture: debounced.
  const latest = useRef({ scene, deferred, mode, showSeams })
  latest.current = { scene, deferred, mode, showSeams }
  const [painted, setPainted] = useState(0)
  useEffect(() => {
    const handle = window.setTimeout(() => {
      const { scene: s, deferred: d, mode: m, showSeams: seams } = latest.current
      try {
        const r = buildRegions(s.model, d)
        paintHeadTexture(canvas, s.model, r, d, { mode: m, showSeams: seams })
        texture.needsUpdate = true
        setRegions(r)
        setPainted((x) => x + 1)
        setFit(computeFit(s.model, r))
      } catch (e) {
        console.error('Region build failed', e)
      }
    }, painted === 0 ? 0 : 140)
    return () => window.clearTimeout(handle)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene, markingsKey, deferred.colors.base, deferred.colors.nose, mode, showSeams, canvas, texture])

  useEffect(() => {
    paintEyeTexture(eyeCanvas, deferred, scene.eyeSize.a, scene.eyeSize.b)
    eyeTexture.needsUpdate = true
  }, [eyeCanvas, eyeTexture, deferred, scene.eyeSize.a, scene.eyeSize.b])

  return { scene, regions, texture, eyeTexture, fit, ready: painted > 0 }
}
