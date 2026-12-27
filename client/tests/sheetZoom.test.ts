import { describe, expect, it } from 'vitest'
import { clampView, doubleTapView, panView, pinchView, WHOLE_SHEET, ZOOM_DOUBLE, ZOOM_MAX, type ZoomView } from '../src/sheetZoom'
import { savedFileLabel } from '../src/state/savedFile'

const W = 400
const H = 300
/** Where a point of the sheet (in box px at scale 1) shows on screen under a view. */
const screen = (v: ZoomView, x: number, y: number) => ({ x: v.x + x * v.s, y: v.y + y * v.s })

describe('sheet zoom', () => {
  it('a pinch keeps the sheet point under the fingers and scales by their spread', () => {
    // fingers 100 px apart around (200, 150), spread to 200 px apart
    const v = pinchView(WHOLE_SHEET, { x: 150, y: 150 }, { x: 250, y: 150 }, { x: 100, y: 150 }, { x: 300, y: 150 }, W, H)
    expect(v.s).toBeCloseTo(2)
    const p = screen(v, 200, 150)
    expect(p.x).toBeCloseTo(200)
    expect(p.y).toBeCloseTo(150)
  })
  it('never zooms out past the whole sheet nor in past the limit', () => {
    const out = pinchView(WHOLE_SHEET, { x: 100, y: 150 }, { x: 300, y: 150 }, { x: 190, y: 150 }, { x: 210, y: 150 }, W, H)
    expect(out).toEqual(WHOLE_SHEET)
    const deep = pinchView({ s: 5, x: -800, y: -600 }, { x: 190, y: 150 }, { x: 210, y: 150 }, { x: 0, y: 150 }, { x: 400, y: 150 }, W, H)
    expect(deep.s).toBe(ZOOM_MAX)
  })
  it('a drag moves a zoomed sheet but never shows an empty edge', () => {
    const v = { s: 2, x: -200, y: -150 }
    expect(panView(v, 50, -20, W, H)).toEqual({ s: 2, x: -150, y: -170 })
    expect(panView(v, 500, 500, W, H)).toEqual({ s: 2, x: 0, y: 0 })
    expect(panView(v, -500, -500, W, H)).toEqual({ s: 2, x: -400, y: -300 })
    // the whole sheet does not move
    expect(panView(WHOLE_SHEET, 40, 40, W, H)).toEqual(WHOLE_SHEET)
    expect(clampView({ s: 0.5, x: 10, y: 10 }, W, H)).toEqual(WHOLE_SHEET)
  })
  it('a double-tap zooms in about the tap, and a second one goes back to the whole sheet', () => {
    const v = doubleTapView(WHOLE_SHEET, 200, 150, W, H)
    expect(v.s).toBe(ZOOM_DOUBLE)
    const p = screen(v, 200, 150)
    expect(p.x).toBeCloseTo(200)
    expect(p.y).toBeCloseTo(150)
    expect(doubleTapView(v, 10, 10, W, H)).toEqual(WHOLE_SHEET)
  })
})

describe('the file link on touch screens', () => {
  it('names the kind of file', () => {
    expect(savedFileLabel('Fox-assembly-guide.pdf')).toBe('Save the PDF')
    expect(savedFileLabel('fox-printable-base.zip')).toBe('Save the zip')
    expect(savedFileLabel('fox.SVG')).toBe('Save the SVG')
    expect(savedFileLabel('fox.json')).toBe('Save the file')
  })
})
