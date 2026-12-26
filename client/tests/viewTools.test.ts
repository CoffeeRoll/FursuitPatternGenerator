import { describe, expect, it } from 'vitest'
import { touchHint, TOUCH_HINT_MAX } from '../src/viewTools'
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
