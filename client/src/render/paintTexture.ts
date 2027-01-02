import { detailField, hasDetails } from '../model/details'
import type { MultiPolygon, Ring } from 'polygon-clipping'
import { HairModel } from '../model/hair'
import { CheekFluffModel } from '../model/cheekFluff'
import type { HeadRegions, Region } from '../model/regions'
import type { Design } from '../model/design'
import type { HeadBase } from '../model/headBase'
import { PILE_MAX } from '../model/design'
import { TRIM, regionPile } from '../model/fur'
import { PUPIL_SHARE } from '../model/picking'

export type ViewMode = 'fur' | 'foam' | 'printed'

/** Colours laid over fur pieces (e.g. the seam check), by piece key `${region.id}#${polygon index}`. */
export type PieceTint = Map<string, string>

export interface PaintOptions {
  mode: ViewMode
  /** Foam or printed base painted in the design's colours (the fur colours), with the base's own seams. */
  colors?: boolean
  showSeams: boolean
  size?: number
  tint?: PieceTint | null
  /** The Foam seams layer: each foam piece in a foam shade of its own (the view menu's Foam base keeps its look). */
  shades?: boolean
}

/** The colour of material added on top of the base, on the bare base views. */
export const ADDED_COLOR = '#e58fb0'

/**
 * Tints the head where details are added on top of the base: the deeper the added material, the
 * stronger the tint (full from 2 mm).
 */
function paintAdded(ctx: Ctx, model: HeadBase, design: Design, W: number, H: number) {
  if (!model.plainAt || !hasDetails(design.details, 'added')) return
  const plain = { at: (u: number, v: number) => model.plainAt!(u, v) }
  const field = detailField(plain, design.details, 'added')
  if (!field) return
  const NU = 256
  const NV = 192
  const cw = W / NU
  const ch = H / NV
  ctx.fillStyle = ADDED_COLOR
  for (let j = 0; j < NV; j++) {
    const v = (j + 0.5) / NV
    let run = -1
    let level = 0
    const flush = (i: number) => {
      if (run < 0) return
      ctx.globalAlpha = level / 4
      ctx.fillRect(run * cw, j * ch, (i - run) * cw + 0.5, ch + 0.5)
      run = -1
    }
    for (let i = 0; i < NU; i++) {
      const u = -Math.PI + (2 * Math.PI * (i + 0.5)) / NU
      const h = field(plain.at(u, v), u, v)
      const l = h <= 0.25 ? 0 : Math.min(4, Math.ceil(h * 2))
      if (l !== level || run < 0) {
        flush(i)
        level = l
        if (l > 0) run = i
      }
    }
    flush(NU)
  }
  ctx.globalAlpha = 1
}

/** Foam shades for the Foam seams layer, so that pieces that meet can be told apart. */
const FOAM_SHADES = ['#efdf91', '#d5b84e', '#e7ce6d', '#f5eab8', '#c8aa44', '#ddc263']

/** Lightness (CIE L*, 0 to 100) of a #rrggbb colour. */
export function shadeLightness(hex: string): number {
  const lin = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const y = 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5)
  return y > 216 / 24389 ? 116 * Math.cbrt(y) - 16 : (24389 / 27) * y
}

const FOAM_SHADE_L = FOAM_SHADES.map(shadeLightness)

/** One foam shade per piece: pieces that meet get different shades, as far apart in lightness as the palette
 *  allows (a patch inside a piece, which meets only that piece, gets one at the other end of the range), and the
 *  two pieces of a mirrored pair share theirs. Pieces meet where their outlines (holes included) pass through the
 *  same small cell of the (u, v) map. */
export function foamPieceShades(list: Region[]): Map<string, string> {
  const groups = new Map<string, number>()
  const groupOf = list.map((r) => {
    const k = r.id.replace(/-[LR](?=-|$)/, '')
    if (!groups.has(k)) groups.set(k, groups.size)
    return groups.get(k)!
  })
  const cells = new Map<string, Set<number>>()
  list.forEach((r, i) => {
    for (const poly of r.geom)
      for (const ring of poly)
        for (const [u, v] of ring) {
          const k = `${Math.round(u * 50)},${Math.round(v * 100)}`
          let s = cells.get(k)
          if (!s) cells.set(k, (s = new Set()))
          s.add(groupOf[i])
        }
  })
  const near = Array.from({ length: groups.size }, () => new Set<number>())
  for (const s of cells.values()) for (const a of s) for (const b of s) if (a !== b) near[a].add(b)
  const shade: number[] = []
  const lightest = FOAM_SHADE_L.indexOf(Math.max(...FOAM_SHADE_L))
  for (let g = 0; g < groups.size; g++) {
    const met = [...near[g]].filter((n) => n < g).map((n) => shade[n])
    if (!met.length) {
      shade[g] = lightest
      continue
    }
    // the shade not taken by a piece it meets that stands out most from them all
    let best = -1
    let bestGap = -Infinity
    FOAM_SHADE_L.forEach((l, i) => {
      const gap = Math.min(...met.map((j) => Math.abs(l - FOAM_SHADE_L[j]))) - (met.includes(i) ? 1000 : 0)
      if (gap > bestGap) [best, bestGap] = [i, gap]
    })
    shade[g] = best
  }
  return new Map(list.map((r, i) => [r.id, FOAM_SHADES[shade[groupOf[i]]]]))
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

function tracePoly(ctx: Ctx, rings: Ring[], W: number, H: number) {
  for (const ring of rings) {
    ring.forEach(([u, v], i) => {
      const x = ((u + Math.PI) / (2 * Math.PI)) * W
      const y = v * H
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    })
    ctx.closePath()
  }
}

function fillGeom(ctx: Ctx, geom: MultiPolygon, W: number, H: number) {
  for (const poly of geom) {
    ctx.beginPath()
    tracePoly(ctx, poly, W, H)
    ctx.fill('evenodd')
  }
}

function strokeGeom(ctx: Ctx, geom: MultiPolygon, W: number, H: number) {
  for (const poly of geom) {
    ctx.beginPath()
    tracePoly(ctx, poly, W, H)
    ctx.stroke()
  }
}

/**
 * Paints the head texture in (u, v) parameter space: fur colours per region,
 * nose, transparent openings and (optionally) seam lines.
 */
export function paintHeadTexture(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  model: HeadBase,
  regions: HeadRegions,
  design: Design,
  opts: PaintOptions,
) {
  const W = canvas.width
  const H = canvas.height
  const ctx = canvas.getContext('2d') as Ctx
  ctx.clearRect(0, 0, W, H)
  // Seams drawn: the fur pieces' or the foam panels'.
  const list: Region[] = opts.mode === 'fur' ? regions.fur : opts.mode === 'foam' ? regions.foam : []
  const colored = opts.mode === 'fur' || !!opts.colors
  // Only the coloured foam view draws its panel lines wider (in the foam's brown); the fur view keeps its width.
  const foamColored = opts.mode !== 'fur' && !!opts.colors
  const baseFill = colored ? design.colors.base : opts.mode === 'foam' ? '#e3cf6a' : '#c3c8d1'
  ctx.fillStyle = baseFill
  ctx.fillRect(0, 0, W, H)
  if (colored) {
    for (const r of regions.fur) {
      ctx.fillStyle = r.color
      fillGeom(ctx, r.geom, W, H)
    }
  } else {
    const shades = opts.shades && opts.mode === 'foam' ? foamPieceShades(list) : null
    for (const r of list) {
      ctx.fillStyle = shades?.get(r.id) ?? (r.side === 'C' ? '#ead879' : r.panelId.length % 2 ? '#e0c95e' : '#e6d26f')
      fillGeom(ctx, r.geom, W, H)
    }
  }
  // A mask's hood is fabric, not base: dark under every view of the base.
  if (opts.mode !== 'fur' && regions.hood.length) {
    ctx.fillStyle = '#4a4f5c'
    fillGeom(ctx, regions.hood, W, H)
  }
  // Material added on top of the base (Details › Added on top), in its own colour on the bare base.
  if (opts.mode !== 'fur' && !colored) paintAdded(ctx, model, design, W, H)
  if (opts.tint) {
    for (const r of list) {
      r.geom.forEach((poly, i) => {
        const c = opts.tint!.get(`${r.id}#${i}`)
        if (!c) return
        ctx.fillStyle = c
        fillGeom(ctx, [poly], W, H)
      })
    }
  }
  if (colored) {
    ctx.fillStyle = design.colors.nose
    fillGeom(ctx, regions.nose, W, H)
    // mouth line
    ctx.strokeStyle = 'rgba(20,14,12,0.55)'
    ctx.lineWidth = Math.max(2, W / 700)
    const toXY = (u: number, v: number): [number, number] => [((u + Math.PI) / (2 * Math.PI)) * W, v * H]
    for (const side of [1, -1]) {
      ctx.beginPath()
      regions.lip.forEach(([u, v], i) => {
        const [x, y] = toXY(side * u, v)
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      })
      ctx.stroke()
    }
  }
  // openings: transparent
  ctx.save()
  ctx.globalCompositeOperation = 'destination-out'
  ctx.fillStyle = '#000'
  fillGeom(ctx, [[regions.eyes.L], [regions.eyes.R]], W, H)
  if (regions.neck.length) fillGeom(ctx, regions.neck, W, H)
  ctx.restore()

  if (opts.showSeams) {
    // The foam under the fur colours keeps the foam's brown panel lines (a little brighter and wider to
    // show on dark colours), so it never looks like the fur pattern's seams.
    ctx.strokeStyle = opts.mode === 'fur' ? 'rgba(30,30,40,0.6)' : colored ? 'rgba(170,95,30,0.95)' : 'rgba(120,60,10,0.85)'
    ctx.lineWidth = Math.max(foamColored ? 2.5 : 1.5, W / (foamColored ? 600 : 900))
    ctx.setLineDash(opts.mode === 'fur' ? [W / 260, W / 400] : [])
    for (const r of list) strokeGeom(ctx, r.geom, W, H)
    ctx.setLineDash([])
  }
}

export function paintEyeTexture(
  canvas: HTMLCanvasElement | OffscreenCanvas,
  design: Design,
  size: { a: number; b: number; R: number },
  iris: string = design.colors.iris,
) {
  const S = canvas.width
  const ctx = canvas.getContext('2d') as Ctx
  const { a, b, R } = size
  const c = S / 2
  const mm = S / (2 * R)
  ctx.fillStyle = design.colors.sclera
  ctx.fillRect(0, 0, S, S)
  const ir = Math.max(2, design.params.irisSize * Math.min(a, b) * mm)
  const cx = c
  const cy = c
  const g = ctx.createRadialGradient(cx, cy, ir * 0.2, cx, cy, ir)
  g.addColorStop(0, shade(iris, 1.25))
  g.addColorStop(0.75, iris)
  g.addColorStop(1, shade(iris, 0.55))
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(cx, cy, ir, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = design.colors.pupil
  ctx.beginPath()
  ctx.arc(cx, cy, ir * PUPIL_SHARE, 0, Math.PI * 2)
  ctx.fill()
  // Highlight, painted (or printed, on follow-me eye artwork).
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  ctx.beginPath()
  ctx.arc(cx - ir * 0.35, cy - ir * 0.38, ir * 0.18, 0, Math.PI * 2)
  ctx.fill()
}

function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16)
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f)))
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`
}

/**
 * Pile-length map for the fur preview, in the same (u, v) layout as the head
 * texture: grey level = pile length / PILE_MAX, black = no fur. Each marking
 * can have its own pile. With trimming on, the muzzle, eye rims and lip edges
 * are shorter, as fursuit makers groom them; the nose is always bare.
 */
export function paintFurMask(canvas: HTMLCanvasElement | OffscreenCanvas, model: HeadBase, regions: HeadRegions, design: Design) {
  const W = canvas.width
  const H = canvas.height
  const src = new OffscreenCanvas(W, H)
  const s = src.getContext('2d') as OffscreenCanvasRenderingContext2D
  const grey = (v: number) => {
    const c = Math.round(Math.max(0, Math.min(1, v)) * 255)
    return `rgb(${c},${c},${c})`
  }
  s.fillStyle = grey(design.fur.pile / PILE_MAX)
  s.fillRect(0, 0, W, H)
  for (const r of regions.fur) {
    s.fillStyle = grey(regionPile(design, r) / PILE_MAX)
    fillGeom(s, r.geom, W, H)
  }
  // The hair puff has its own fur; the head fur under it is hidden so it does not poke through.
  if (design.hair.enabled) {
    s.fillStyle = grey(0)
    fillGeom(s, [[new HairModel(model, design.hair).outlineUV]], W, H)
  }
  // So does the cheek fluff, on both cheeks.
  if (design.cheekFluff.enabled) {
    s.fillStyle = grey(0)
    fillGeom(s, new CheekFluffModel(model, design.cheekFluff).outlinesUV().map((r) => [r]), W, H)
  }
  if (!design.fur.trim) {
    finishFurMask(canvas, src, regions, design.fur.pile / PILE_MAX)
    return
  }
  // Trims multiply the local pile.
  s.globalCompositeOperation = 'multiply'
  s.fillStyle = grey(TRIM.muzzle)
  for (const p of regions.panels) {
    if (p.id === 'muzzleTop' || p.id === 'muzzleSide' || p.id === 'jaw') fillGeom(s, [p.poly], W, H)
  }
  // short fur around the eyes, nose and along the mouth
  s.lineJoin = 'round'
  s.lineCap = 'round'
  s.strokeStyle = grey(TRIM.eyeRim)
  s.lineWidth = W / 60
  strokeGeom(s, [[regions.eyes.L], [regions.eyes.R]], W, H)
  s.lineWidth = W / 90
  strokeGeom(s, regions.nose, W, H)
  // lip edges are shaved so the fur does not hang over the teeth
  s.strokeStyle = grey(TRIM.lip)
  s.lineWidth = W / 36
  const toXY = (u: number, v: number): [number, number] => [((u + Math.PI) / (2 * Math.PI)) * W, v * H]
  for (const side of [1, -1]) {
    s.beginPath()
    regions.lip.forEach(([u, v], i) => {
      const [x, y] = toXY(side * u, v)
      if (i === 0) s.moveTo(x, y)
      else s.lineTo(x, y)
    })
    s.stroke()
  }
  s.globalCompositeOperation = 'source-over'
  finishFurMask(canvas, src, regions, design.fur.pile / PILE_MAX)
}

function finishFurMask(canvas: HTMLCanvasElement | OffscreenCanvas, src: OffscreenCanvas, regions: HeadRegions, base: number) {
  const W = canvas.width
  const H = canvas.height
  const grey = (v: number) => {
    const c = Math.round(Math.max(0, Math.min(1, v)) * 255)
    return `rgb(${c},${c},${c})`
  }
  const ctx = canvas.getContext('2d') as Ctx
  ctx.save()
  ctx.fillStyle = grey(base)
  ctx.fillRect(0, 0, W, H)
  // soften the transitions; draw the neighbours too so the blur wraps around the chin line
  if ('filter' in ctx) ctx.filter = `blur(${Math.round(W / 140)}px)`
  ctx.drawImage(src, 0, 0)
  ctx.drawImage(src, -W, 0)
  ctx.drawImage(src, W, 0)
  ctx.restore()
  // the nose stays bare with a crisp edge, plus a thin margin so strands at
  // its edge do not pick up the nose colour
  ctx.fillStyle = grey(0)
  ctx.strokeStyle = grey(0)
  ctx.lineWidth = W / 220
  ctx.lineJoin = 'round'
  fillGeom(ctx, regions.nose, W, H)
  strokeGeom(ctx, regions.nose, W, H)
}
