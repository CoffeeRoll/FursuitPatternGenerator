import { beforeEach, describe, expect, it } from 'vitest'
import { defaultDesign, sanitizeDesign, type Design } from '../src/model/design'
import { filePieces, isProjectFile, projectFile, projectFileName, readProject, PROJECT_KIND, UNTITLED_PROJECT } from '../src/state/project'
import { createDesign, getDesign, listDesigns } from '../src/state/savedDesigns'
import { AUTOSAVE_KEY, currentProjectFile, loadAutosave, useStore } from '../src/state/store'
import { findPreset } from '../src/presets'

/** An in-memory Storage. */
class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  get length() {
    return this.map.size
  }
  clear() {
    this.map.clear()
  }
  getItem(key: string) {
    return this.map.get(key) ?? null
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null
  }
  removeItem(key: string) {
    this.map.delete(key)
  }
  setItem(key: string, value: string) {
    this.map.set(key, value)
  }
}

const head = (name: string, headWidth = 260): Design => ({ ...defaultDesign(), name, params: { ...defaultDesign().params, headWidth } })

describe('project files', () => {
  it('read a head design file from before projects as a project with that head', () => {
    const p = readProject(JSON.parse(JSON.stringify(head('Ash', 270))))
    expect(p.name).toBe('Ash')
    expect(p.started).toEqual({ head: true })
    expect(p.head!.params.headWidth).toBe(270)
    expect(p.head!.name).toBe('Ash')
  })

  it('round-trip: the head, the name, and pieces from newer versions', () => {
    const file = projectFile({ name: '  Ember  ', head: head('old name', 250), started: { head: true }, extra: { tail: { length: 900 } } })
    expect(file.kind).toBe(PROJECT_KIND)
    expect(file.name).toBe('Ember')
    expect(file.head!.name).toBe('Ember')
    expect(isProjectFile(file)).toBe(true)
    expect(filePieces(file)).toEqual(['head', 'tail'])

    const back = readProject(JSON.parse(JSON.stringify(file)))
    expect(back.name).toBe('Ember')
    expect(back.head!.params.headWidth).toBe(250)
    expect(back.extra).toEqual({ tail: { length: 900 } })
    // written back unchanged
    expect(projectFile(back).tail).toEqual({ length: 900 })
  })

  it('leave out a head that was never started', () => {
    const file = projectFile({ name: '', head: head('x'), started: {} })
    expect(file.name).toBe(UNTITLED_PROJECT)
    expect(file.head).toBeNull()
    expect(filePieces(file)).toEqual([])
    const back = readProject(file)
    expect(back.head).toBeNull()
    expect(back.started).toEqual({ head: false, handpaws: false })
  })

  it('refuse files that are neither', () => {
    expect(() => readProject(null)).toThrow(/not a fursuit project/)
    expect(() => readProject([1, 2])).toThrow()
    expect(() => readProject({ hello: 'world' })).toThrow()
    expect(filePieces({ hello: 'world' })).toEqual([])
  })

  it('make a safe file name', () => {
    expect(projectFileName('Ash the fox!')).toBe('Ash-the-fox.fursuit.json')
    expect(projectFileName('   ')).toBe('Untitled-project.fursuit.json')
    expect(projectFileName('***')).toBe('project.fursuit.json')
  })
})

describe('saved projects', () => {
  beforeEach(() => {
    globalThis.localStorage = new MemoryStorage()
  })

  it('list projects and old head saves with their pieces and head base', () => {
    const old = createDesign({ ...head('Old wolf'), base: 'toonyB' } as Design)
    const proj = createDesign(projectFile({ name: 'Ember', head: { ...head('Ember'), base: 'bird' } as Design, started: { head: true } }))
    const empty = createDesign(projectFile({ name: 'Blank', head: null, started: {} }))
    const byId = Object.fromEntries(listDesigns().map((d) => [d.id, d]))
    expect(byId[old.id]).toMatchObject({ name: 'Old wolf', pieces: ['head'], base: 'toonyB' })
    expect(byId[proj.id]).toMatchObject({ name: 'Ember', pieces: ['head'], base: 'bird' })
    expect(byId[empty.id]).toMatchObject({ name: 'Blank', pieces: [] })
    expect(byId[empty.id].base).toBeUndefined()
  })
})

describe('the project in progress', () => {
  let storage: MemoryStorage
  beforeEach(() => {
    storage = new MemoryStorage()
    globalThis.localStorage = storage
  })

  it('moves a head left in progress before projects into a project', () => {
    storage.setItem('fursuit-designer:current', JSON.stringify(head('Pip', 255)))
    const a = loadAutosave()
    expect(a.project.name).toBe('Pip')
    expect(a.project.started.head).toBe(true)
    expect(a.project.head!.params.headWidth).toBe(255)
    // never saved under projects: it counts as unsaved
    expect(a.dirty).toBe(true)
    expect(a.savedId).toBeNull()
  })

  it('starts empty with nothing kept, or with a broken entry', () => {
    expect(loadAutosave().project).toMatchObject({ name: UNTITLED_PROJECT, head: null, started: {} })
    storage.setItem(AUTOSAVE_KEY, '{broken')
    expect(loadAutosave().project.head).toBeNull()
  })

  it('new project → head → preset → rename → save state, kept in the browser', () => {
    const st = useStore.getState()
    st.newProject('')
    expect(useStore.getState()).toMatchObject({ page: 'start', startStep: 'pieces', projectName: UNTITLED_PROJECT, started: {}, savedId: null })

    st.openPiece('head')
    expect(useStore.getState()).toMatchObject({ page: 'design', piece: 'head', started: { head: true }, category: 'start' })

    // An untitled project takes the preset's name.
    st.loadDesign(sanitizeDesign(findPreset('wolf')!.design))
    expect(useStore.getState().projectName).toBe('Wolf')
    expect(useStore.getState().design.presetId).toBe('wolf')

    st.setName('Ash')
    expect(useStore.getState().design.name).toBe('Ash')
    // a named project keeps its name when another preset loads
    st.loadDesign(sanitizeDesign(findPreset('fox')!.design))
    expect(useStore.getState().projectName).toBe('Ash')
    expect(useStore.getState().design.name).toBe('Ash')
    // undo goes back to the wolf, still named Ash
    st.undo()
    expect(useStore.getState().design.presetId).toBe('wolf')
    expect(useStore.getState().design.name).toBe('Ash')

    const kept = loadAutosave()
    expect(kept.project.name).toBe('Ash')
    expect(kept.project.head!.presetId).toBe('wolf')

    st.markSaved('abc')
    expect(loadAutosave()).toMatchObject({ savedId: 'abc', dirty: false })
    st.setParam('headWidth', 280)
    expect(loadAutosave()).toMatchObject({ savedId: 'abc', dirty: true })
  })

  it('opens a project file at its pieces, and an existing head where it was left', () => {
    const file = projectFile({ name: 'Ember', head: head('Ember', 275), started: { head: true } })
    const st = useStore.getState()
    st.loadProject(JSON.parse(JSON.stringify(file)), 'rec1')
    expect(useStore.getState()).toMatchObject({ page: 'start', startStep: 'pieces', projectName: 'Ember', savedId: 'rec1', dirty: false })
    st.setCategory('eyes')
    st.openPiece('head')
    expect(useStore.getState()).toMatchObject({ page: 'design', category: 'eyes', dirty: false })
    expect(useStore.getState().design.params.headWidth).toBe(275)
    expect(currentProjectFile(useStore.getState()).head!.params.headWidth).toBe(275)
  })

  it('saves the whole project as one entry', () => {
    const st = useStore.getState()
    st.loadProject(projectFile({ name: 'Moss', head: head('Moss', 265), started: { head: true } }))
    const rec = createDesign(currentProjectFile(useStore.getState()))
    const got = readProject(getDesign(rec.id)!.design)
    expect(got.name).toBe('Moss')
    expect(got.head!.params.headWidth).toBe(265)
  })
})
