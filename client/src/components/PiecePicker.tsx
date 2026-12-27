import { useEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { Line } from '@react-three/drei'
import { Raycaster, Vector2, type Object3D } from 'three'
import type { HeadBase } from '../model/headBase'
import { pointInPoly, type HeadRegions, type Region } from '../model/regions'
import type { Ring } from 'polygon-clipping'
import { regionPile } from '../model/fur'
import { defaultScope, eyePartAt, findPiece, type PickScope, type PickTarget } from '../model/picking'
import { PICK_CATEGORY, useStore } from '../state/store'
import type { Vec3 } from '../geometry/vec'
import { tapSlop, TouchCount } from '../viewTools'


/**
 * Clicking the head, an ear, the hair or the neck picks it for the colour and pile card;
 * clicking off the head clears the pick. Dragging still orbits the view.
 */
export function PiecePicker({ regions }: { regions: HeadRegions | null }) {
  const { gl, camera, scene } = useThree()
  const live = useRef(regions)
  useEffect(() => {
    live.current = regions
  })

  useEffect(() => {
    const el = gl.domElement
    const ray = new Raycaster()
    const ndc = new Vector2()
    let down: { x: number; y: number; id: number } | null = null
    // a second finger is a pinch, never a pick
    const fingers = new TouchCount()

    const pick = (e: PointerEvent): PickTarget | null => {
      const r = el.getBoundingClientRect()
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      ray.setFromCamera(ndc, camera)
      const targets: Object3D[] = []
      scene.traverse((o) => {
        if (o.userData.skin && o.visible) targets.push(o)
      })
      for (const hit of ray.intersectObjects(targets, false)) {
        if (hit.object.userData.headSurface) {
          const rg = live.current
          if (!hit.uv || !rg) return null
          const u = hit.uv.x * 2 * Math.PI - Math.PI
          const v = Math.max(0, Math.min(1, hit.uv.y))
          // The eye openings: the eye is just behind.
          if (pointInPoly(u, v, [rg.eyes.L]) || pointInPoly(u, v, [rg.eyes.R])) continue
          if (rg.nose.some((poly) => pointInPoly(u, v, poly))) return { kind: 'nose' }
          return findPiece(rg, u, v) ? { kind: 'piece', u, v } : null
        }
        const target = hit.object.userData.pick as PickTarget | undefined
        const art = hit.object.userData.eyeArt as { R: number; iris: number } | undefined
        if (target?.kind === 'eye' && art && hit.uv) {
          // Which part of the eye artwork: the texture spans ±R mm around the eye centre.
          const r = Math.hypot(hit.uv.x - 0.5, hit.uv.y - 0.5) * 2 * art.R
          return { ...target, part: eyePartAt(art.iris, r) }
        }
        return target ?? null
      }
      return null
    }

    const onDown = (e: PointerEvent) => {
      const alone = fingers.down(e.pointerType, e.pointerId)
      down = e.button === 0 && alone ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null
    }
    // a cancelled touch picks nothing
    const onCancel = (e: PointerEvent) => {
      fingers.up(e.pointerType, e.pointerId)
      if (down?.id === e.pointerId) down = null
    }
    const onUp = (e: PointerEvent) => {
      fingers.up(e.pointerType, e.pointerId)
      if (!down || e.button !== 0 || e.pointerId !== down.id) return
      const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y)
      down = null
      // past this travel the press was a drag that turned the view, not a click
      if (moved > tapSlop(e.pointerType)) return
      const target = pick(e)
      const st = useStore.getState()
      if (!target) {
        st.setPick(null)
        return
      }
      // a new piece starts in its own default scope; the same kind of part keeps the chosen one
      const prev = st.pick
      let scope: PickScope | null = null
      if (target.kind === 'piece' && live.current) {
        const r = findPiece(live.current, target.u, target.v)
        scope = prev?.target.kind === 'piece' && prev.scope === 'base' && r && !r.marking ? 'base' : r ? defaultScope(r) : null
      }
      st.setPick({ target, scope })
      // open the editor tab for that part of the head (fur pieces keep the current tab)
      const tab = PICK_CATEGORY[target.kind]
      if (tab && st.category !== tab[0]) st.setCategory(tab[0], tab[1])
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') useStore.getState().setPick(null)
    }
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onCancel)
    window.addEventListener('keydown', onKey)
    return () => {
      el.removeEventListener('pointercancel', onCancel)
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointerup', onUp)
      window.removeEventListener('keydown', onKey)
    }
  }, [gl, camera, scene])
  return null
}

/** Height of the outline over the surface without fur (mm). */
const LIFT = 1.2

/**
 * The outline of the picked fur piece (or of every piece the change applies to) or of the
 * picked eye openings, drawn on the head just over the fur.
 */
export function PickOutline({ model, regions, overFur }: { model: HeadBase; regions: HeadRegions | null; overFur: boolean }) {
  const pick = useStore((s) => s.pick)
  const design = useStore((s) => s.design)
  const lines = useMemo(() => {
    if (!pick || !regions) return []
    const t = pick.target
    // A ring in the head's parameter space, drawn just over the surface.
    const draw = (ring: Ring, lift: number): Vec3[] => {
      const pts: Vec3[] = []
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]
        const b = ring[(i + 1) % ring.length]
        const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.015))
        for (let k = 0; k < steps; k++) {
          const pu = a[0] + ((b[0] - a[0]) * k) / steps
          const pv = Math.min(1, Math.max(0, a[1] + ((b[1] - a[1]) * k) / steps))
          const z = model.zOfV(pv)
          const p = model.point(z, pu)
          const n = model.normal(z, pu)
          pts.push([p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift])
        }
      }
      return pts.length > 1 ? [...pts, pts[0]] : []
    }
    if (t.kind === 'eye') {
      // Round the eye openings the change applies to: one eye for its own iris, else both.
      const one = t.part === 'iris' && design.features.heterochromia
      const rings = one ? [t.side === 'left' ? regions.eyes.L : regions.eyes.R] : [regions.eyes.L, regions.eyes.R]
      return rings.map((r) => draw(r, LIFT)).filter((l) => l.length)
    }
    if (t.kind !== 'piece') return []
    const { u, v } = t
    const r = findPiece(regions, u, v)
    if (!r) return []
    const scope = pick.scope ?? defaultScope(r)
    const parts: { region: Region; polys: Region['geom'] }[] = []
    const polyAt = (x: Region, pu: number, pv: number) => x.geom.filter((p) => pointInPoly(pu, pv, p))
    if (scope === 'marking' && r.marking) {
      for (const x of regions.fur) if (x.marking?.id === r.marking.id && !x.fill) parts.push({ region: x, polys: x.geom })
    } else if (scope === 'base') {
      for (const x of regions.fur) if (!x.marking && !x.fill) parts.push({ region: x, polys: x.geom })
    } else {
      parts.push({ region: r, polys: polyAt(r, u, v) })
      const mirror = r.fill ? r.fill.mirror : r.side !== 'C'
      const twin = mirror && r.side !== 'C' ? findPiece(regions, -u, v) : null
      if (twin) parts.push({ region: twin, polys: polyAt(twin, -u, v) })
    }
    const out: Vec3[][] = []
    for (const { region, polys } of parts) {
      const lift = overFur ? regionPile(design, region) * 0.55 + LIFT : LIFT
      for (const poly of polys) for (const ring of poly) {
        const l = draw(ring, lift)
        if (l.length) out.push(l)
      }
    }
    return out
  }, [pick, regions, model, design, overFur])
  // An eye's outline runs along its edge, where the fur would hide it: draw it over the fur.
  const eyeOverFur = overFur && pick?.target.kind === 'eye'
  return (
    <>
      {lines.map((pts, i) => (
        <Line key={i} points={pts} color="#ff7a1a" lineWidth={2.5} depthTest={!eyeOverFur} renderOrder={eyeOverFur ? 10 : 0} />
      ))}
    </>
  )
}
