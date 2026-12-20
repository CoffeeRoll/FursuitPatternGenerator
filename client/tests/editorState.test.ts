import { describe, expect, it } from 'vitest'
import { PICK_CATEGORY, useStore } from '../src/state/store'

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
    expect(PICK_CATEGORY.skirt).toEqual(['neck'])
    expect(PICK_CATEGORY.hair).toEqual(['hair'])
    expect(PICK_CATEGORY.hairLock).toEqual(['hair'])
    expect(PICK_CATEGORY.piece).toBeUndefined()
  })
})
