/**
 * The design page's side editor: a rail of categories, one per part of the head (plus start,
 * colour, seams and fit), each with a few short sub-tabs.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import type { HeadBase } from '../model/headBase'
import type { HeadRegions } from '../model/regions'
import type { FitReport } from '../model/fit'
import { useBaseDef } from '../hooks/useBaseDef'
import type { BaseDef } from '../model/baseDef'
import { isPhoneMode, isStackedMode, useLayoutMode } from '../hooks/useLayoutMode'
import type { ParamGroup } from '../model/params'
import { useStore, type Category } from '../state/store'
import { Group, More } from './Controls'
import { SeamsPanel } from './SeamsPanel'
import {
  AllColoursTab,
  BaseFurTab,
  BeakColourTab,
  BeakMouthTab,
  BaseTab,
  CheekFluffGroup,
  EarColourTab,
  EarPlacementTab,
  EarShapeTab,
  EyeLookTab,
  EyeShapeTab,
  FitCheckTab,
  GroupSliders,
  HairTab,
  MarkingsTab,
  MouthTab,
  NeckTab,
  NoseTab,
  PiecesTab,
  PresetsTab,
  ScaleTab,
  VisionTab,
  WearerTab,
} from './Panels'
import { Icon, type IconName } from './Icons'
import { DetailShapesTab, DetailSculptTab } from './DetailsPanel'
import { baseHasDetails } from '../model/bases'

interface Ctx {
  model: HeadBase
  regions: HeadRegions | null
  fit: FitReport | null
}

interface SubTab {
  id: string
  label: string
  render: (c: Ctx) => ReactNode
}

interface CategoryDef {
  id: Category
  label: string
  icon: IconName
  tabs: SubTab[]
}

/** The base's main sliders of a group shown at once; the rest of the group folds under "More". */
function Split({ group }: { group: ParamGroup }) {
  const def = useBaseDef()
  if (!def.paramDefs.some((d) => d.group === group)) return null
  const { main, more } = def.mainSliders[group] ?? { main: [], more: 'More' }
  return (
    <>
      <Group>
        <GroupSliders group={group} only={main} />
      </Group>
      <More label={more}>
        <GroupSliders group={group} skip={main} />
      </More>
    </>
  )
}

const CATEGORIES: CategoryDef[] = [
  {
    id: 'start',
    label: 'Start',
    icon: 'start',
    tabs: [
      { id: 'presets', label: 'Presets', render: (c) => <PresetsTab fit={c.fit} /> },
    ],
  },
  {
    id: 'head',
    label: 'Head',
    icon: 'head',
    tabs: [
      {
        id: 'shape',
        label: 'Shape',
        render: () => (
          <Split group="head" />
        ),
      },
      {
        id: 'cheeks',
        label: 'Cheeks',
        render: () => (
          <>
            <Split group="cheeks" />
            <CheekFluffGroup />
          </>
        ),
      },
      { id: 'base', label: 'Base', render: () => <BaseTab /> },
    ],
  },
  {
    id: 'muzzle',
    label: 'Muzzle',
    icon: 'muzzle',
    tabs: [
      {
        id: 'muzzle',
        label: 'Muzzle',
        render: () => (
          <Split group="muzzle" />
        ),
      },
      { id: 'nose', label: 'Nose', render: () => <NoseTab /> },
      { id: 'mouth', label: 'Mouth', render: () => <MouthTab /> },
    ],
  },
  {
    id: 'eyes',
    label: 'Eyes',
    icon: 'eyes',
    tabs: [
      { id: 'shape', label: 'Shape', render: () => <EyeShapeTab /> },
      { id: 'look', label: 'Look', render: () => <EyeLookTab /> },
      { id: 'vision', label: 'Vision', render: (c) => <VisionTab fit={c.fit} /> },
    ],
  },
  {
    id: 'ears',
    label: 'Ears',
    icon: 'ears',
    tabs: [
      { id: 'shape', label: 'Shape', render: () => <EarShapeTab /> },
      { id: 'placement', label: 'Placement', render: () => <EarPlacementTab /> },
      { id: 'colour', label: 'Colour & fur', render: () => <EarColourTab /> },
    ],
  },
  {
    id: 'hair',
    label: 'Hair & neck',
    icon: 'hair',
    tabs: [
      { id: 'hair', label: 'Hair', render: () => <HairTab /> },
      { id: 'neck', label: 'Fur neck', render: () => <NeckTab /> },
    ],
  },
  {
    id: 'details',
    label: 'Details',
    icon: 'details',
    tabs: [
      { id: 'shapes', label: 'Shapes', render: (c) => <DetailShapesTab model={c.model} regions={c.regions} /> },
      { id: 'sculpt', label: 'Sculpt', render: () => <DetailSculptTab /> },
    ],
  },
  {
    id: 'color',
    label: 'Colour & fur',
    icon: 'color',
    tabs: [
      { id: 'base', label: 'Base fur', render: () => <BaseFurTab /> },
      { id: 'markings', label: 'Markings', render: () => <MarkingsTab /> },
      { id: 'pieces', label: 'Pieces', render: (c) => <PiecesTab regions={c.regions} /> },
      { id: 'all', label: 'All colours', render: () => <AllColoursTab /> },
    ],
  },
  {
    id: 'seams',
    label: 'Seams',
    icon: 'seams',
    tabs: [
      { id: 'layout', label: 'Fur seams', render: (c) => <SeamsPanel model={c.model} regions={c.regions} part="layout" /> },
      { id: 'foam', label: 'Foam seams', render: (c) => <SeamsPanel model={c.model} regions={c.regions} part="foam" /> },
      { id: 'check', label: 'Check', render: (c) => <SeamsPanel model={c.model} regions={c.regions} part="check" /> },
    ],
  },
  {
    id: 'fit',
    label: 'Fit',
    icon: 'fit',
    tabs: [
      { id: 'wearer', label: 'Wearer', render: () => <WearerTab /> },
      { id: 'scale', label: 'Scale to fit', render: (c) => <ScaleTab fit={c.fit} /> },
      { id: 'check', label: 'Fit check', render: (c) => <FitCheckTab fit={c.fit} /> },
    ],
  },
]

/** A bird's beak in place of the muzzle, nose and mouth. */
const BEAK_CATEGORY: CategoryDef = {
  id: 'muzzle',
  label: 'Beak',
  icon: 'muzzle',
  tabs: [
    { id: 'muzzle', label: 'Shape', render: () => <Split group="muzzle" /> },
    { id: 'colour', label: 'Colour', render: () => <BeakColourTab /> },
    { id: 'mouth', label: 'Moving beak', render: () => <BeakMouthTab /> },
  ],
}

/** The categories for a base: a bird has a beak and no ears; a base that cannot carry details has no Details. */
function categoriesFor(def: BaseDef): CategoryDef[] {
  const all = baseHasDetails(def.id) ? CATEGORIES : CATEGORIES.filter((c) => c.id !== 'details')
  if (def.animalClass !== 'bird') return all
  return all.filter((c) => c.id !== 'ears').map((c) => (c.id === 'muzzle' ? BEAK_CATEGORY : c))
}

/** Categories after which the rail draws a divider: the shape of the head, then its fur, then the fit. */
function dividers(categories: CategoryDef[]): Category[] {
  return [categories.some((c) => c.id === 'details') ? 'details' : 'hair', 'seams']
}

/** Problems to flag on the rail: the fit, and the wearer's view. */
function railDots(fit: FitReport | null): Partial<Record<Category, 'tight' | 'collision'>> {
  const out: Partial<Record<Category, 'tight' | 'collision'>> = {}
  if (fit && fit.status !== 'ok') out.fit = fit.status
  if (fit?.vision && fit.vision.status !== 'clear') out.eyes = fit.vision.status === 'one' ? 'tight' : 'collision'
  return out
}

export function Editor({ model, regions, fit }: Ctx) {
  const category = useStore((s) => s.category)
  const subTab = useStore((s) => s.subTab)
  const setCategory = useStore((s) => s.setCategory)
  const categories = categoriesFor(useBaseDef())
  const cat = categories.find((c) => c.id === category) ?? categories[0]
  const tab = cat.tabs.find((t) => t.id === subTab[cat.id]) ?? cat.tabs[0]
  const dots = railDots(fit)
  const divideAfter = dividers(categories)
  const mode = useLayoutMode()
  const setPage = useStore((s) => s.setPage)
  const railRef = useRef<HTMLElement>(null)
  // phones and tablets: keep the chosen tab in sight in the scrolling tab strip (or the slim rail)
  useEffect(() => {
    if (mode === 'desktop') return
    railRef.current?.querySelector('.rail-btn.active')?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [mode, cat.id])
  return (
    <aside className="editor">
      <nav
        ref={railRef}
        className="rail"
        role="tablist"
        aria-orientation={isStackedMode(mode) ? 'horizontal' : 'vertical'}
        aria-label="Parts of the head"
      >
        {categories.map((c) => (
          <div key={c.id} className="rail-slot">
            <button
              type="button"
              role="tab"
              aria-selected={c.id === cat.id}
              className={`rail-btn ${c.id === cat.id ? 'active' : ''}`}
              onClick={() => setCategory(c.id)}
              title={c.label}
            >
              <Icon name={c.icon} />
              <span>{c.label}</span>
              {dots[c.id] && <span className={`dot ${dots[c.id]}`} />}
            </button>
            {divideAfter.includes(c.id) && <div className="rail-sep" />}
          </div>
        ))}
      </nav>
      <section className="editor-panel" aria-label={cat.label}>
        <header className="editor-head">
          <h2>{cat.label}</h2>
          {cat.tabs.length > 1 && (
            <div className="subtabs" role="tablist" aria-label={`${cat.label} settings`}>
              {cat.tabs.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={t.id === tab.id}
                  className={t.id === tab.id ? 'active' : ''}
                  onClick={() => setCategory(cat.id, t.id)}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
        </header>
        <div className="editor-scroll" key={`${cat.id}/${tab.id}`}>
          {tab.render({ model, regions, fit })}
          {isPhoneMode(mode) && (
            <button type="button" className="btn primary wide panel-next" onClick={() => setPage('pattern')}>
              Make pattern →
            </button>
          )}
        </div>
      </section>
    </aside>
  )
}
