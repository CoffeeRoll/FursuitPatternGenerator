import { describe, expect, it } from 'vitest'
import { touchHint, TOUCH_HINT_MAX, DOUBLE_TAP_MS, DOUBLE_TAP_PX, handleRadius, isDoubleTap, tapSlop, TouchCount, realisticQualityFor, initialRealisticQuality, sliderTouchStart, sliderTouchMove, sliderTouchInput, SLIDER_SLOP, selectedTitle, seamsToggleWhy, phoneFraming, PHONE_DROP, PHONE_ZOOM } from '../src/viewTools'
import { seamCommand, useSeamDraft, type DraftCommand } from '../src/state/seamDraft'
import type { ViewTool } from '../src/state/store'

const TOOLS: ViewTool[] = ['orbit', 'paint', 'draw', 'move', 'dart']

describe('touchHint', () => {
  it('fits one short line and speaks of fingers, not a mouse', () => {
    for (const layer of ['fur', 'foam'] as const)
      for (const tool of TOOLS)
        for (const shell of [false, true]) {
          const h = touchHint(tool, layer, shell)
          expect(h.length, h).toBeGreaterThan(10)
          expect(h.length, h).toBeLessThanOrEqual(TOUCH_HINT_MAX)
          expect(h, h).not.toMatch(/click|mouse|hover/i)
          expect(h, h).toMatch(/tap|drag|pick/i)
        }
  })

  it('names the foam layer when the seam tools change the foam base', () => {
    expect(touchHint('draw', 'foam')).toMatch(/^Foam/)
    expect(touchHint('move', 'foam')).toMatch(/^Foam/)
    expect(touchHint('orbit', 'foam')).toMatch(/^Foam base/)
    expect(touchHint('draw', 'fur')).not.toMatch(/foam/i)
  })

  it('says a printed base has no seams to edit', () => {
    expect(touchHint('orbit', 'foam', true)).toMatch(/Printed base: no seams/)
  })
})

describe('touch input helpers', () => {
  it('gives a finger a wider tap slop and handle radius than a mouse', () => {
    expect(tapSlop('mouse')).toBe(5)
    expect(tapSlop('pen')).toBe(5)
    expect(tapSlop('touch')).toBe(10)
    expect(handleRadius('mouse')).toBe(12)
    expect(handleRadius('touch')).toBe(22)
  })

  it('tells a double-tap from two separate taps', () => {
    const a = { t: 1000, x: 100, y: 100 }
    expect(isDoubleTap(null, a)).toBe(false)
    expect(isDoubleTap(a, { t: 1300, x: 110, y: 115 })).toBe(true)
    expect(isDoubleTap(a, { t: 1000 + DOUBLE_TAP_MS + 1, x: 100, y: 100 })).toBe(false)
    expect(isDoubleTap(a, { t: 1200, x: 100 + DOUBLE_TAP_PX + 1, y: 100 })).toBe(false)
    expect(isDoubleTap(a, { t: 900, x: 100, y: 100 })).toBe(false)
  })

  it('counts fingers so a second one cancels the tap, and ignores mouse presses', () => {
    const f = new TouchCount()
    expect(f.down('mouse', 1)).toBe(true)
    expect(f.size).toBe(0)
    expect(f.down('touch', 2)).toBe(true)
    expect(f.down('touch', 3)).toBe(false)
    f.up('touch', 2)
    f.up('touch', 3)
    expect(f.size).toBe(0)
    expect(f.down('touch', 4)).toBe(true)
  })
})

describe('seam draft commands', () => {
  it('routes Finish / Undo point / Cancel to the editor that registered, and does nothing without one', () => {
    const got: DraftCommand[] = []
    useSeamDraft.setState({ draft: null, run: null })
    seamCommand('finish')
    expect(got).toEqual([])
    useSeamDraft.setState({ draft: { kind: 'seam', points: 2 }, run: (c) => got.push(c) })
    seamCommand('undo')
    seamCommand('finish')
    seamCommand('cancel')
    expect(got).toEqual(['undo', 'finish', 'cancel'])
    useSeamDraft.setState({ draft: null, run: null })
  })
})

describe('Realistic render default', () => {
  it('starts at Draft only on a phone-sized touch screen', () => {
    expect(realisticQualityFor(true, 390)).toBe('draft')
    expect(realisticQualityFor(true, 320)).toBe('draft')
    expect(realisticQualityFor(true, 768)).toBe('standard')
    expect(realisticQualityFor(false, 390)).toBe('standard')
    expect(realisticQualityFor(false, 1080)).toBe('standard')
  })
  it('is Standard without a window (tests, desktop default unchanged)', () => {
    expect(initialRealisticQuality()).toBe('standard')
  })
})

describe('a finger on a slider', () => {
  it('ignores the jump to where the finger lands, and follows once it moves sideways', () => {
    const t = sliderTouchStart(100, 200)
    expect(sliderTouchInput(t)).toBe('reject')
    expect(sliderTouchMove(t, 100 + SLIDER_SLOP, 200)).toBe(false)
    expect(t.live).toBe(false)
    // the checkpoint is taken once, at the move that starts the drag
    expect(sliderTouchMove(t, 100 + SLIDER_SLOP + 1, 201)).toBe(true)
    expect(sliderTouchMove(t, 130, 201)).toBe(false)
    expect(sliderTouchInput(t)).toBe('accept')
    expect(sliderTouchInput(t)).toBe('accept')
  })
  it('never follows a vertical swipe (the panel scrolls)', () => {
    const t = sliderTouchStart(100, 200)
    expect(sliderTouchInput(t)).toBe('reject')
    for (let y = 205; y <= 260; y += 5) expect(sliderTouchMove(t, 100 + (y - 200) / 4, y)).toBe(false)
    expect(t.live).toBe(false)
    expect(sliderTouchInput(t)).toBe('reject')
    expect(sliderTouchInput(t)).toBe('reject')
  })
  it('still works in a browser that drags the thumb without sending pointer moves', () => {
    const t = sliderTouchStart(100, 200)
    expect(sliderTouchInput(t)).toBe('reject')
    expect(sliderTouchInput(t)).toBe('start')
    expect(sliderTouchInput(t)).toBe('accept')
  })
})

describe('help a finger cannot hover for', () => {
  const opts = [
    { value: 'a', label: 'A', title: 'The first way' },
    { value: 'b', label: 'B' },
  ] as const
  it('gives the selected option\'s title, or null', () => {
    expect(selectedTitle(opts, 'a')).toBe('The first way')
    expect(selectedTitle(opts, 'b')).toBeNull()
  })
  it('says why Show › Seams is off', () => {
    expect(seamsToggleWhy(false, false)).toBeNull()
    expect(seamsToggleWhy(true, false)).toMatch(/hidden under the fur/)
    expect(seamsToggleWhy(true, true)).toBe('A printed base has no seams')
  })
})

describe('phone framing', () => {
  it('keeps the framing off phones', () => {
    const f = { drop: 20, zoom: 1.2 }
    expect(phoneFraming(f, false)).toBe(f)
  })
  it('frames the head smaller and lower on phones', () => {
    const f = phoneFraming({ drop: 20, zoom: 1.2 }, true)
    expect(f.drop).toBe(20 + PHONE_DROP)
    expect(PHONE_DROP).toBeLessThan(0)
    expect(f.zoom).toBeCloseTo(1.2 * PHONE_ZOOM, 2)
  })
})
