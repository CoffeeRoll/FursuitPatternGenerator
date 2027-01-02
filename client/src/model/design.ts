import { sanitizeDetails, type Details } from './details'
import type { BaseId } from './headBase'
import { baseHasBeak, isBaseId, presetClass, sanitizeBaseParams } from './bases'
import { defaultParams, sanitizeParams, type HeadParams } from './params'
import { toonify } from './baseStyle'
import { defaultHair, sanitizeHair, type Hair } from './hair'
import { defaultCheekFluff, sanitizeCheekFluff, type CheekFluff } from './cheekFluff'
import { defaultEarFluff, sanitizeEarFluff, type EarFluff } from './earWrap'
import { EAR_MODEL_KEYS } from './earModel'

export type { Hair } from './hair'
export type { CheekFluff } from './cheekFluff'
export type { EarFluff } from './earWrap'

/** Version 2 added the lower taper and cheek definition shape parameters. */
export const DESIGN_VERSION = 3

export type MarkingType =
  | 'muzzle'
  | 'lowerFace'
  | 'mask'
  | 'stripe'
  | 'browSpots'
  | 'cheekPatch'
  | 'earTips'

export type MarkingSide = 'both' | 'left' | 'right'

export interface Marking {
  id: string
  type: MarkingType
  name: string
  enabled: boolean
  color: string
  /** Primary size control, 0..1. Meaning depends on the marking type. */
  size: number
  /** Secondary control, 0..1 (extent / position / width). */
  extent: number
  /** Which side of the head (the character's left/right) the marking appears on. */
  side: MarkingSide
  /** Fur pile length for this marking in mm, or null for the design's base pile. */
  pile: number | null
}

export interface DesignColors {
  base: string
  innerEar: string
  earOuter: string
  nose: string
  iris: string
  sclera: string
  pupil: string
  /** Iris colour of the right eye when heterochromia is on. */
  irisRight: string
  mouth: string
  /** Inside wall of the follow-me eye sockets. */
  eyeSocket: string
  tongue: string
  teeth: string
}

export type BaseType = 'foam' | 'printed'
export type TeethStyle = 'none' | 'fangs' | 'full'
export type EyeStyle = 'domed' | 'flat' | 'followMe'

/** Construction options that are not continuous sliders. */
export interface DesignFeatures {
  baseType: BaseType
  movingJaw: boolean
  teeth: TeethStyle
  tongue: boolean
  eyeStyle: EyeStyle
  heterochromia: boolean
}

/** The fur fabric: pile length and grooming. */
export interface DesignFur {
  /** Base pile length (mm). */
  pile: number
  /** Trim the muzzle, eye rims and lip edges shorter, as fursuit makers usually do. */
  trim: boolean
}

export const PILE_MIN = 3
export const PILE_MAX = 80

/** Pile on the ears; null = the head's base pile. */
export interface EarFur {
  /** Back of the ears (mm). */
  back: number | null
  /** The inner ear's own pile (mm). */
  inner: number | null
}

/**
 * What can differ between the two ears: the shape and the angles. Where the ears sit on the
 * head (spread, front/back) is always the same on both sides. These are all the parameters an
 * EarModel reads, so each ear is built from its own side's values.
 */
export const EAR_SIDE_KEYS = EAR_MODEL_KEYS

export type EarSideKey = (typeof EAR_SIDE_KEYS)[number]
export type EarSideShape = Pick<HeadParams, EarSideKey>
export type EarSide = 'left' | 'right'

export function isEarSideKey(k: string): k is EarSideKey {
  return (EAR_SIDE_KEYS as readonly string[]).includes(k)
}

/** The ear values of a set of parameters. */
export function earSideShape(p: HeadParams): EarSideShape {
  return Object.fromEntries(EAR_SIDE_KEYS.map((k) => [k, p[k]])) as EarSideShape
}

/** Parameters to build one ear from: the head's, with the right ear's own values when it has them. */
export function earParamsFor(design: Pick<Design, 'params' | 'earRight'>, side: EarSide): HeadParams {
  return side === 'right' && design.earRight ? { ...design.params, ...design.earRight } : design.params
}

/** True when the right ear is not the mirror image of the left one. */
export function earsDiffer(design: Pick<Design, 'params' | 'earRight'>): boolean {
  const r = design.earRight
  return !!r && EAR_SIDE_KEYS.some((k) => Math.abs(r[k] - design.params[k]) > 1e-9)
}

export function defaultEarFur(): EarFur {
  return { back: null, inner: null }
}

/**
 * Where one end of a seam sits on another seam: the seam id and the fraction
 * of the way along it (0..1). Ids starting with '@' are the edges of the head's
 * parameter map (see furSeams.ts). `flip` uses the mirror image of the target.
 */
export interface SeamEnd {
  seam: string
  t: number
  flip?: boolean
}

/** Changes to one of the built-in fur seams. */
export interface SeamEdit {
  /** Removed: the pieces on both sides become one. */
  hidden: boolean
  /** Offsets (du, dv) of the seam's middle handles, in parameter space. */
  offsets: [number, number][]
  /** Where each end sits on the seam it meets (null: the built-in place). */
  start: SeamEnd | null
  end: SeamEnd | null
  /** Offsets of free ends (ends that do not meet another seam). */
  startOffset: [number, number] | null
  endOffset: [number, number] | null
}

/** A seam drawn by the user, as control points in (u, v) parameter space. */
export interface FurSeam {
  id: string
  points: [number, number][]
  /** Also on the other side of the head (stored for the character's left, u >= 0). */
  mirror: boolean
  /** A closed loop (a patch) rather than a line between two seams. */
  closed: boolean
  start: SeamEnd | null
  end: SeamEnd | null
  /** The seam's own name in the seam list (unset: "Seam 1", "Seam 2", ...). */
  name?: string
}

/** A fur colour for the piece that contains a point (like a paint bucket). */
export interface FurFill {
  id: string
  u: number
  v: number
  /** Fur colour, or null to keep the piece's own colour (a fill that only sets the pile). */
  color: string | null
  /** Also fill the matching piece on the other side. */
  mirror: boolean
  /** Pile for this piece in mm, or null to keep the base or marking pile. */
  pile: number | null
  /** The piece's own name (on the pattern, in the guide and the piece lists), or unset to keep the one it gets. */
  name?: string
}

/** How the fur is divided into pieces, on top of the built-in seams. */
export interface FurLayout {
  edits: Record<string, SeamEdit>
  seams: FurSeam[]
  fills: FurFill[]
}

/**
 * A dart in the foam: a V cut from an edge of a piece (a seam, an opening or the outline) to a tip inside the
 * piece, glued closed so the flat foam can curve two ways. Control points in (u, v), from the edge to the tip.
 */
export interface FoamDart {
  id: string
  points: [number, number][]
  /** Also on the other side of the head (stored for the character's left, u >= 0). */
  mirror: boolean
  /** The seam the dart starts on (null: it starts on an opening or the outline, at its first point). */
  start: SeamEnd | null
}

/**
 * How the foam base is divided into pieces, on top of the built-in seams: its own seams, edited apart from the
 * fur's (the same kinds of edits to the built-in seams and drawn seams), and darts. Foam has no colour, so no
 * fills. A design without one has the built-in foam seams: exactly the foam pieces from before the foam layout.
 */
export interface FoamLayout {
  edits: Record<string, SeamEdit>
  seams: FurSeam[]
  darts: FoamDart[]
}

/**
 * How the fur neck is cut. 'tiered': the usual fursuit neck, an upper neck
 * band sewn to the head and a flared lower neck below it, both split at the
 * centre front, the centre back and the sides (four pieces, each cut twice,
 * mirrored). 'simple': one front and one back piece, seams at the sides.
 */
export type NeckLayout = 'tiered' | 'simple'

/**
 * A fur neck sewn to the head's neck opening. It runs taut from the opening
 * down to the shoulders and on down the chest and back, so it widens like a
 * triangle towards the shoulders.
 */
export interface NeckSkirt {
  enabled: boolean
  /** Length down the chest at the centre front, along the fur from the neck opening (mm). */
  front: number
  /** Length down the back at the centre back (mm). */
  back: number
  /** Length over the shoulders at the sides (mm). */
  shoulder: number
  /** Depth of the upper neck band in the tiered layout, along the fur (mm). */
  upper: number
  /** Room between the neck and the wearer's neck and shoulders (mm). */
  ease: number
  layout: NeckLayout
  /** Fur colour; null = the head's base colour. */
  color: string | null
  /** A throat and chest panel down the front in its own colour; null = none. */
  throat: string | null
}

export const SKIRT_LIMITS = {
  front: { min: 80, max: 400, step: 5 },
  back: { min: 80, max: 400, step: 5 },
  shoulder: { min: 60, max: 300, step: 5 },
  upper: { min: 30, max: 150, step: 5 },
  ease: { min: 5, max: 40, step: 1 },
} as const

export function defaultSkirt(): NeckSkirt {
  return { enabled: false, front: 220, back: 200, shoulder: 150, upper: 70, ease: 12, layout: 'tiered', color: null, throat: null }
}

export interface Design {
  version: typeof DESIGN_VERSION
  name: string
  presetId?: string
  /** Which set of base models the preset came from (toony or realistic). */
  baseStyle?: 'toony' | 'realistic'
  /** Which head base builds the head (see `model/bases.ts`); missing means `classic`. */
  base?: BaseId
  params: HeadParams
  colors: DesignColors
  features: DesignFeatures
  fur: DesignFur
  markings: Marking[]
  furLayout: FurLayout
  /** The foam base's own seams and darts; missing = the built-in foam seams (never edited, or reset). */
  foamLayout?: FoamLayout
  skirt: NeckSkirt
  earFur: EarFur
  /** The right ear's own shape and angles; null = the mirror image of the left ear (the head's params). */
  earRight: EarSideShape | null
  /** A hair puff sewn on top of the head. */
  hair: Hair
  /** Long-fur patches sewn over the cheeks. */
  cheekFluff: CheekFluff
  /** A long-fur tuft in each inner ear. */
  earFluff: EarFluff
  /** A bird's beak: its colours and whether it opens. On every design whose base has a beak (missing on the others, so they save as before). */
  beak?: BeakSettings
  /** Sculpted details on top of the sliders' head (see details.ts); missing = none. */
  details?: Details
}

/** A beak's colours (each half, and a band at the tip: a toucan's black tip) and whether it opens. */
export interface BeakSettings {
  upper: string
  lower: string
  tip: string
  /** How far back from the tip the tip colour reaches, as a share of the beak's length (0 = none). */
  tipLength: number
  /** The lower half is a separate part on a hinge, so the beak opens (the birds' moving jaw). */
  moving: boolean
}

/** The longest tip band (share of the beak's length). */
export const BEAK_TIP_MAX = 0.6

export function defaultBeak(): BeakSettings {
  return { upper: '#2b2a2e', lower: '#2b2a2e', tip: '#1a1a1c', tipLength: 0, moving: false }
}

/** Beak settings from saved data, or undefined when there are none. */
export function sanitizeBeak(v: unknown, color: (x: unknown, f: string) => string): BeakSettings | undefined {
  if (!v || typeof v !== 'object') return undefined
  const src = v as Record<string, unknown>
  const d = defaultBeak()
  const upper = color(src.upper, d.upper)
  const tl = typeof src.tipLength === 'number' && Number.isFinite(src.tipLength) ? Math.min(BEAK_TIP_MAX, Math.max(0, src.tipLength)) : d.tipLength
  return { upper, lower: color(src.lower, upper), tip: color(src.tip, d.tip), tipLength: tl, moving: src.moving === true }
}

export const MARKING_INFO: Record<
  MarkingType,
  { label: string; sizeLabel: string; extentLabel: string; description: string }
> = {
  muzzle: {
    label: 'Muzzle',
    sizeLabel: 'Coverage',
    extentLabel: 'Side sweep',
    description: 'Contrasting colour over the whole snout (bears, otters, cats).',
  },
  lowerFace: {
    label: 'Lower face',
    sizeLabel: 'Height',
    extentLabel: 'Reach back',
    description: 'Light underside: lower muzzle, chin, cheeks and throat (foxes, wolves).',
  },
  mask: {
    label: 'Eye mask',
    sizeLabel: 'Size',
    extentLabel: 'Sweep back',
    description: 'Patches around the eyes (raccoons, red pandas).',
  },
  stripe: {
    label: 'Centre stripe / blaze',
    sizeLabel: 'Width',
    extentLabel: 'Length',
    description: 'Stripe down the centre of the face and over the head (huskies, badgers).',
  },
  browSpots: {
    label: 'Brow spots',
    sizeLabel: 'Size',
    extentLabel: 'Height',
    description: 'Dots above the eyes (huskies, shepherds, rottweilers).',
  },
  cheekPatch: {
    label: 'Cheek patches',
    sizeLabel: 'Size',
    extentLabel: 'Stretch',
    description: 'Round patches on the cheeks.',
  },
  earTips: {
    label: 'Ear tips',
    sizeLabel: 'Tip length',
    extentLabel: 'Inner too',
    description: 'Contrasting ear tips (foxes, lynx).',
  },
}

let idCounter = 0
export function newMarkingId(): string {
  idCounter += 1
  return `m${Date.now().toString(36)}${idCounter}`
}

export function createMarking(type: MarkingType, color = '#f4efe6'): Marking {
  return {
    id: newMarkingId(),
    type,
    name: MARKING_INFO[type].label,
    enabled: true,
    color,
    size: 0.5,
    extent: 0.5,
    side: 'both',
    pile: null,
  }
}

export function defaultColors(): DesignColors {
  return {
    base: '#8a8f99',
    innerEar: '#e9d9cf',
    earOuter: '#8a8f99',
    nose: '#2b2523',
    iris: '#3f8fd1',
    sclera: '#ffffff',
    pupil: '#101010',
    irisRight: '#7aa83f',
    mouth: '#6e2a33',
    eyeSocket: '#1c1a1a',
    tongue: '#d8707d',
    teeth: '#f6f1e4',
  }
}

export function defaultFur(): DesignFur {
  return { pile: 22, trim: true }
}

export function defaultFeatures(): DesignFeatures {
  return { baseType: 'foam', movingJaw: false, teeth: 'none', tongue: false, eyeStyle: 'flat', heterochromia: false }
}

/** True when the left and right halves of the design are mirror images. */
export function isSymmetric(design: Design): boolean {
  return (
    design.markings.every((m) => !m.enabled || m.side === 'both') &&
    design.furLayout.seams.every((s) => s.mirror) &&
    design.furLayout.fills.every((f) => f.mirror) &&
    (design.foamLayout?.seams ?? []).every((s) => s.mirror) &&
    (design.foamLayout?.darts ?? []).every((d) => d.mirror) &&
    !earsDiffer(design)
  )
}

export function defaultFurLayout(): FurLayout {
  return { edits: {}, seams: [], fills: [] }
}

export function defaultFoamLayout(): FoamLayout {
  return { edits: {}, seams: [], darts: [] }
}

/** True when the foam seams differ from the built-in ones (a missing layout is the built-in one). */
export function foamLayoutEdited(layout: FoamLayout | undefined): layout is FoamLayout {
  return !!layout && (Object.keys(layout.edits).length > 0 || layout.seams.length > 0 || layout.darts.length > 0)
}

/**
 * The foam layout to store: undefined when it is the built-in one, so a design whose foam seams were reset (or
 * never edited) saves and builds exactly as one from before the foam layout.
 */
export function storedFoamLayout(layout: FoamLayout | undefined): FoamLayout | undefined {
  return foamLayoutEdited(layout) ? layout : undefined
}

export function emptySeamEdit(): SeamEdit {
  return { hidden: false, offsets: [], start: null, end: null, startOffset: null, endOffset: null }
}

export function newSeamId(prefix = 's'): string {
  idCounter += 1
  return `${prefix}${Date.now().toString(36)}${idCounter}`
}

export function defaultDesign(): Design {
  return {
    version: DESIGN_VERSION,
    name: 'Untitled head',
    // New heads start from the toony set of base models.
    params: toonify(defaultParams()),
    baseStyle: 'toony',
    colors: defaultColors(),
    features: defaultFeatures(),
    fur: defaultFur(),
    markings: [
      { ...createMarking('lowerFace', '#efe9df'), size: 0.45, extent: 0.5 },
    ],
    furLayout: defaultFurLayout(),
    skirt: defaultSkirt(),
    earFur: defaultEarFur(),
    earRight: null,
    hair: defaultHair(),
    cheekFluff: defaultCheekFluff(),
    earFluff: defaultEarFluff(),
  }
}

const HEX = /^#[0-9a-fA-F]{6}$/

/**
 * Shape parameters added in version 2, with the value that reproduces the version 1 shape:
 * designs saved before then keep the shape they were saved with.
 */
const V1_PARAMS: Partial<HeadParams> = { lowerTaper: 0, cheekDefinition: 0 }

/**
 * Parameters added in version 3, with the value that keeps the older ears: designs saved before
 * then have no wrap band (the inner ear covers the whole front of each ear).
 */
const V2_PARAMS: Partial<HeadParams> = { earWrap: 0, earWrapTip: 0 }

function sanitizeDesignParams(src: Record<string, unknown>): HeadParams {
  const raw = src.params && typeof src.params === 'object' ? (src.params as Record<string, unknown>) : undefined
  const params = sanitizeParams(raw)
  if (src.version === 1 && raw) {
    for (const [k, v] of Object.entries(V1_PARAMS) as [keyof HeadParams, number][]) if (!(k in raw)) params[k] = v
  }
  if (src.version === 1 || src.version === 2) {
    for (const [k, v] of Object.entries(V2_PARAMS) as [keyof HeadParams, number][]) if (!raw || !(k in raw)) params[k] = v
  }
  return params
}

function color(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX.test(value) ? value.toLowerCase() : fallback
}

const MARKING_TYPES = Object.keys(MARKING_INFO) as MarkingType[]

/**
 * The head base a design is built on: its own `base` if that names a known base, else classic.
 * Never taken from the default design (designs saved before bases existed have no `base` and must
 * stay classic). Classic is stored as no `base` key at all, so classic designs save as before.
 */
export function designBase(src: { base?: unknown }): BaseId {
  return isBaseId(src.base) ? src.base : 'classic'
}

/** Accepts arbitrary JSON (presets, saved designs, imports) and returns a valid design. */
export function sanitizeDesign(input: unknown): Design {
  const base = defaultDesign()
  if (!input || typeof input !== 'object') return base
  const src = input as Record<string, unknown>
  const colorsIn = (src.colors ?? {}) as Record<string, unknown>
  const dc = defaultColors()
  const colors: DesignColors = {
    base: color(colorsIn.base, dc.base),
    innerEar: color(colorsIn.innerEar, dc.innerEar),
    earOuter: color(colorsIn.earOuter, color(colorsIn.base, dc.earOuter)),
    nose: color(colorsIn.nose, dc.nose),
    iris: color(colorsIn.iris, dc.iris),
    sclera: color(colorsIn.sclera, dc.sclera),
    pupil: color(colorsIn.pupil, dc.pupil),
    irisRight: color(colorsIn.irisRight, dc.irisRight),
    mouth: color(colorsIn.mouth, dc.mouth),
    eyeSocket: color(colorsIn.eyeSocket, dc.eyeSocket),
    tongue: color(colorsIn.tongue, dc.tongue),
    teeth: color(colorsIn.teeth, dc.teeth),
  }
  const fIn = (src.features ?? {}) as Record<string, unknown>
  const df = defaultFeatures()
  const pick = <T extends string>(v: unknown, options: readonly T[], f: T): T => (options.includes(v as T) ? (v as T) : f)
  // A beaked head has no mammal's jaw, teeth or tongue (its beak opens instead: `beak.moving`).
  const beaked = baseHasBeak(designBase(src))
  const features: DesignFeatures = {
    baseType: pick(fIn.baseType, ['foam', 'printed'] as const, df.baseType),
    movingJaw: !beaked && typeof fIn.movingJaw === 'boolean' ? fIn.movingJaw : df.movingJaw,
    teeth: beaked ? 'none' : pick(fIn.teeth, ['none', 'fangs', 'full'] as const, df.teeth),
    tongue: !beaked && typeof fIn.tongue === 'boolean' ? fIn.tongue : df.tongue,
    eyeStyle: pick(fIn.eyeStyle, ['domed', 'flat', 'followMe'] as const, df.eyeStyle),
    heterochromia: typeof fIn.heterochromia === 'boolean' ? fIn.heterochromia : df.heterochromia,
  }
  const furIn = (src.fur ?? {}) as Record<string, unknown>
  const dfur = defaultFur()
  const fur: DesignFur = {
    pile: typeof furIn.pile === 'number' && Number.isFinite(furIn.pile) ? clampPile(furIn.pile) : dfur.pile,
    trim: typeof furIn.trim === 'boolean' ? furIn.trim : dfur.trim,
  }
  const markings: Marking[] = Array.isArray(src.markings)
    ? (src.markings as unknown[])
        .filter((m): m is Record<string, unknown> => !!m && typeof m === 'object')
        .filter((m) => MARKING_TYPES.includes(m.type as MarkingType))
        .map((m) => {
          const type = m.type as MarkingType
          const num = (v: unknown, f: number) =>
            typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : f
          return {
            id: typeof m.id === 'string' && m.id ? m.id : newMarkingId(),
            type,
            name: typeof m.name === 'string' && m.name.trim() ? m.name.slice(0, 60) : MARKING_INFO[type].label,
            enabled: m.enabled !== false,
            color: color(m.color, '#f4efe6'),
            size: num(m.size, 0.5),
            extent: num(m.extent, 0.5),
            side: pick(m.side, ['both', 'left', 'right'] as const, 'both'),
            pile: typeof m.pile === 'number' && Number.isFinite(m.pile) ? clampPile(m.pile) : null,
          }
        })
    : base.markings
  const headBase = designBase(src)
  const params =
    headBase === 'classic'
      ? sanitizeDesignParams(src)
      : sanitizeBaseParams(headBase, src.params && typeof src.params === 'object' ? (src.params as Record<string, unknown>) : undefined)
  const foamLayout = sanitizeFoamLayout(src.foamLayout)
  const details = headBase === 'classic' ? undefined : sanitizeDetails(src.details)
  return {
    version: DESIGN_VERSION,
    name: typeof src.name === 'string' && src.name.trim() ? src.name.slice(0, 80) : base.name,
    presetId: typeof src.presetId === 'string' ? src.presetId : undefined,
    baseStyle: src.baseStyle === 'toony' || src.baseStyle === 'realistic' ? src.baseStyle : undefined,
    ...(headBase !== 'classic' ? { base: headBase } : {}),
    params,
    colors,
    features,
    fur,
    markings,
    furLayout: sanitizeFurLayout(src.furLayout),
    ...(foamLayout ? { foamLayout } : {}),
    skirt: sanitizeSkirt(src.skirt),
    earFur: sanitizeEarFur(src.earFur),
    earRight: sanitizeEarRight(src.earRight, params),
    hair: sanitizeHair(src.hair),
    cheekFluff: sanitizeCheekFluff(src.cheekFluff),
    earFluff: sanitizeEarFluff(src.earFluff),
    ...(details ? { details } : {}),
    ...beakOf(src, beaked),
  }
}

/**
 * `{ beak }` on a design whose base has a beak (the defaults when it has no settings), else
 * nothing (so other designs save as before). A bird preset's beak survives being read before it is
 * put on its bird base (it has no base yet).
 */
function beakOf(src: Record<string, unknown>, beaked: boolean): { beak?: BeakSettings } {
  const unplaced = src.base === undefined && typeof src.presetId === 'string' && presetClass(src.presetId) === 'bird'
  if (!beaked && !unplaced) return {}
  const beak = sanitizeBeak(src.beak, color) ?? (beaked ? defaultBeak() : undefined)
  return beak ? { beak } : {}
}

/** The right ear's own values (missing ones taken from the left ear), clamped; null if it has none. */
function sanitizeEarRight(input: unknown, params: HeadParams): EarSideShape | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as Record<string, unknown>
  const merged: Record<string, unknown> = { ...params }
  for (const k of EAR_SIDE_KEYS) if (finite(raw[k])) merged[k] = raw[k]
  return earSideShape(sanitizeParams(merged))
}

export function sanitizeSkirt(input: unknown): NeckSkirt {
  const d = defaultSkirt()
  if (!input || typeof input !== 'object') return d
  const o = input as Record<string, unknown>
  const num = (v: unknown, lim: { min: number; max: number }, f: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(lim.max, Math.max(lim.min, v)) : f
  const hex = (v: unknown) => (typeof v === 'string' && HEX.test(v) ? v.toLowerCase() : null)
  return {
    enabled: o.enabled === true,
    front: num(o.front, SKIRT_LIMITS.front, d.front),
    back: num(o.back, SKIRT_LIMITS.back, d.back),
    shoulder: num(o.shoulder, SKIRT_LIMITS.shoulder, d.shoulder),
    upper: num(o.upper, SKIRT_LIMITS.upper, d.upper),
    ease: num(o.ease, SKIRT_LIMITS.ease, d.ease),
    layout: o.layout === 'simple' || o.layout === 'tiered' ? o.layout : d.layout,
    color: hex(o.color),
    throat: hex(o.throat),
  }

}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const UV_LIMIT = 4

function pt(v: unknown): [number, number] | null {
  if (!Array.isArray(v) || v.length < 2 || !finite(v[0]) || !finite(v[1])) return null
  return [Math.max(-UV_LIMIT, Math.min(UV_LIMIT, v[0])), Math.max(-1, Math.min(2, v[1]))]
}

/** The longest name a piece or a seam can have. */
export const PIECE_NAME_MAX = 40

/** A name given to a piece or a seam: trimmed, at most PIECE_NAME_MAX characters, or null when there is none. */
export function pieceName(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const t = v.replace(/\s+/g, ' ').trim().slice(0, PIECE_NAME_MAX).trim()
  return t || null
}

function seamEnd(v: unknown): SeamEnd | null {
  if (!v || typeof v !== 'object') return null
  const o = v as Record<string, unknown>
  if (typeof o.seam !== 'string' || !o.seam || !finite(o.t)) return null
  const end: SeamEnd = { seam: o.seam.slice(0, 60), t: Math.max(0, Math.min(1, o.t)) }
  if (o.flip === true) end.flip = true
  return end
}

export function sanitizeFurLayout(input: unknown): FurLayout {
  const out = defaultFurLayout()
  if (!input || typeof input !== 'object') return out
  const src = input as Record<string, unknown>
  if (src.edits && typeof src.edits === 'object') {
    for (const [id, raw] of Object.entries(src.edits as Record<string, unknown>)) {
      if (!raw || typeof raw !== 'object' || id.length > 40) continue
      const e = raw as Record<string, unknown>
      out.edits[id] = {
        hidden: e.hidden === true,
        offsets: Array.isArray(e.offsets) ? e.offsets.slice(0, 16).map((o) => pt(o) ?? [0, 0]) : [],
        start: seamEnd(e.start),
        end: seamEnd(e.end),
        startOffset: pt(e.startOffset),
        endOffset: pt(e.endOffset),
      }
    }
  }
  if (Array.isArray(src.seams)) {
    for (const raw of src.seams.slice(0, 200)) {
      if (!raw || typeof raw !== 'object') continue
      const s = raw as Record<string, unknown>
      const points = Array.isArray(s.points) ? s.points.slice(0, 200).map(pt).filter((p): p is [number, number] => !!p) : []
      const closed = s.closed === true
      if (points.length < (closed ? 3 : 2)) continue
      const seam: FurSeam = {
        id: typeof s.id === 'string' && s.id ? s.id.slice(0, 40) : newSeamId(),
        points,
        mirror: s.mirror !== false,
        closed,
        start: closed ? null : seamEnd(s.start),
        end: closed ? null : seamEnd(s.end),
      }
      const name = pieceName(s.name)
      if (name) seam.name = name
      out.seams.push(seam)
    }
  }
  if (Array.isArray(src.fills)) {
    for (const raw of src.fills.slice(0, 200)) {
      if (!raw || typeof raw !== 'object') continue
      const f = raw as Record<string, unknown>
      const p = pt([f.u, f.v])
      if (!p) continue
      const fill: FurFill = {
        id: typeof f.id === 'string' && f.id ? f.id.slice(0, 40) : newSeamId('f'),
        u: p[0],
        v: p[1],
        color: f.color === null ? null : color(f.color, '#f4efe6'),
        mirror: f.mirror !== false,
        pile: finite(f.pile) ? clampPile(f.pile) : null,
      }
      const name = pieceName(f.name)
      if (name) fill.name = name
      out.fills.push(fill)
    }
  }
  return out
}

/** The foam layout of a saved design, or undefined when it has none or only the built-in seams. */
export function sanitizeFoamLayout(input: unknown): FoamLayout | undefined {
  if (!input || typeof input !== 'object') return undefined
  const src = input as Record<string, unknown>
  // The edits and seams take the same shape as the fur's (a foam layout has no fills).
  const { edits, seams } = sanitizeFurLayout({ edits: src.edits, seams: src.seams })
  const darts: FoamDart[] = []
  if (Array.isArray(src.darts)) {
    for (const raw of src.darts.slice(0, 100)) {
      if (!raw || typeof raw !== 'object') continue
      const d = raw as Record<string, unknown>
      const points = Array.isArray(d.points) ? d.points.slice(0, 50).map(pt).filter((p): p is [number, number] => !!p) : []
      if (points.length < 2) continue
      // a repeated id gets a new one, so deleting or changing one dart never acts on another
      const id = typeof d.id === 'string' && d.id ? d.id.slice(0, 40) : ''
      darts.push({
        id: id && !darts.some((t) => t.id === id) ? id : newSeamId('d'),
        points,
        mirror: d.mirror !== false,
        start: seamEnd(d.start),
      })
    }
  }
  return storedFoamLayout({ edits, seams, darts })
}

export function sanitizeEarFur(input: unknown): EarFur {
  const o = input && typeof input === 'object' ? (input as Record<string, unknown>) : {}
  const pile = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? clampPile(v) : null)
  return { back: pile(o.back), inner: pile(o.inner) }
}

function clampPile(v: number): number {
  return Math.round(Math.min(PILE_MAX, Math.max(PILE_MIN, v)) * 2) / 2
}
