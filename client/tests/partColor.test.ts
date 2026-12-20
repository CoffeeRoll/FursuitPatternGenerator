import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { LOCK_CORE, UNDER_SHELLS, UNDER_STRANDS, partColor } from '../src/render/partColor'

describe('part colour under fur', () => {
  it('keeps the rule from before the hair locks for every part under Realistic strands', () => {
    // as at 92745df: x0.4 under strands, x0.55 under shells, white under a map, else the colour itself
    expect(UNDER_STRANDS).toBe(0.4)
    expect(UNDER_SHELLS).toBe(0.55)
    expect(partColor('#ff8040', { strands: true })).toBe('rgb(102,51,26)')
    expect(partColor('#ff8040', { strands: true, furry: true })).toBe('rgb(102,51,26)')
    expect(partColor('#ff8040', { furry: true })).toBe('rgb(140,70,35)')
    expect(partColor(undefined, { strands: true })).toBe('rgb(54,54,54)')
    expect(partColor('#ff8040', { map: true })).toBe('#ffffff')
    expect(partColor('#ff8040', {})).toBe('#ff8040')
  })

  it('draws only the hair lock cores lighter', () => {
    expect(partColor('#ff8040', { strands: true, strandShade: LOCK_CORE })).toBe('rgb(179,90,45)')
    // the viewport passes a strand shade to one Part only: the lock tubes (pick kind hairLock)
    const src = readFileSync(resolve(__dirname, '../src/components/Viewport.tsx'), 'utf8')
    const uses = src.split('strandShade={')
    expect(uses.length).toBe(2)
    const after = uses[1].slice(0, 600)
    expect(after).toContain("kind: 'hairLock'")
  })
})
