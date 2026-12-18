import { test } from 'vitest'
import { writeFileSync } from 'node:fs'
import { nosePlan, triangularity } from '../src/model/noseShape'

test('plan', () => {
  const out: Record<string, unknown> = {}
  for (const s of [0, 0.2, 0.3, 0.6, 0.625, 0.725, 0.85, 1]) {
    const p = nosePlan(s)
    const full: [number, number][] = [...p.outline, ...p.outline.slice().reverse().map((q) => [-q[0], q[1]] as [number, number])]
    out[String(s)] = { tri: +triangularity(full).toFixed(3), outline: p.outline.map((q) => [+q[0].toFixed(4), +q[1].toFixed(4)]) }
  }
  writeFileSync(process.env.OUT ?? '/tmp/plan.json', JSON.stringify(out))
})
