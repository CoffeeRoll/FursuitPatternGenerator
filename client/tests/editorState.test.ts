import { describe, expect, it } from 'vitest'
import { PICK_CATEGORY, isWearerTab, useStore } from '../src/state/store'

describe('editor tabs and 3D view tools', () => {
  it('starts on Start with the Orbit tool', () => {
    const s = useStore.getState()
    expect(s.category).toBe('start')
    expect(s.tool).toBe('orbit')
  })

  it('remembers each tab’s sub-tab', () => {
    const { setCategory } = useStore.getState()
    setCategory('eyes', 'vision')
    setCategory('head')
    expect(useStore.getState().subTab.eyes).toBe('vision')
    setCategory('eyes')
    expect(useStore.getState().category).toBe('eyes')
    expect(useStore.getState().subTab.eyes).toBe('vision')
  })

  it('opening Seams picks Move seam, and leaving it goes back to Orbit', () => {
    const { setCategory } = useStore.getState()
    setCategory('seams')
    expect(useStore.getState().tool).toBe('move')
    expect(useStore.getState().seamEditor.tool).toBe('select')
    setCategory('color')
    expect(useStore.getState().tool).toBe('orbit')
  })

  it('the Paint tool drives the seam editor fill from any tab and keeps the tab', () => {
    const { setCategory, setTool, setPick } = useStore.getState()
    setCategory('head', 'shape')
    setPick({ target: { kind: 'nose' }, scope: null })
    setTool('paint')
    const s = useStore.getState()
    expect(s.category).toBe('head')
    expect(s.seamEditor.tool).toBe('fill')
    expect(s.pick).toBeNull()
    setTool('draw')
    expect(useStore.getState().seamEditor.tool).toBe('draw')
    setCategory('fit')
    // a tool picked by hand stays when the tab changes
    expect(useStore.getState().tool).toBe('draw')
    setTool('orbit')
  })

  it('clicking a part of the head names the tab that edits it', () => {
    expect(PICK_CATEGORY.ear?.[0]).toBe('ears')
    expect(PICK_CATEGORY.eye?.[0]).toBe('eyes')
    expect(PICK_CATEGORY.nose).toEqual(['muzzle', 'nose'])
    expect(PICK_CATEGORY.skirt).toEqual(['hair', 'neck'])
    expect(PICK_CATEGORY.piece).toBeUndefined()
  })

  it('the wearer tabs are Eyes › Vision and the Fit tabs', () => {
    expect(isWearerTab('eyes', 'vision')).toBe(true)
    expect(isWearerTab('fit', undefined)).toBe(true)
    expect(isWearerTab('fit', 'check')).toBe(true)
    expect(isWearerTab('start', 'presets')).toBe(true)
    expect(isWearerTab('eyes', 'shape')).toBe(false)
    expect(isWearerTab('eyes', undefined)).toBe(false)
    expect(isWearerTab('muzzle', 'muzzle')).toBe(false)
  })

  it('leaving the wearer tabs turns off the Wearer view and the Eyes camera, so the fur shows again', () => {
    const { setCategory, setView, setCamera } = useStore.getState()
    setCategory('eyes', 'vision')
    setView({ showWearer: true })
    setCamera('eyes')
    // between the wearer tabs, and back to the same tab, both stay on
    setCategory('fit', 'wearer')
    setCategory('eyes')
    expect(useStore.getState().subTab.eyes).toBe('vision')
    expect(useStore.getState().view.showWearer).toBe(true)
    expect(useStore.getState().camera.view).toBe('eyes')
    // another sub-tab of Eyes, or another tab: both go
    const nonce = useStore.getState().camera.nonce
    setCategory('eyes', 'shape')
    expect(useStore.getState().view.showWearer).toBe(false)
    expect(useStore.getState().camera.view).toBe('three-quarter')
    expect(useStore.getState().camera.nonce).toBe(nonce + 1)
    setCategory('fit', 'check')
    setView({ showWearer: true })
    setCategory('color', 'base')
    expect(useStore.getState().view.showWearer).toBe(false)
  })

  it('leaving a tab with the Wearer view off leaves the camera and view alone', () => {
    const { setCategory, setCamera } = useStore.getState()
    setCamera('side')
    const before = useStore.getState()
    setCategory('ears', 'shape')
    const after = useStore.getState()
    expect(after.view).toBe(before.view)
    expect(after.camera).toBe(before.camera)
  })
})
